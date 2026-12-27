"""Churn benchmark with a user-editable profile and model-based sensitivity analysis."""

from pathlib import Path
import re

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score
from sklearn.model_selection import StratifiedKFold, cross_val_predict, train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

DATA = Path(__file__).parent / "data"
CATS = ["Contract", "InternetService", "TechSupport", "PaperlessBilling"]
NUM = ["tenure", "MonthlyCharges"]


def export_parameters(model):
    """Collapse fitted standardization into raw feature coefficients."""
    pre, classifier = model.steps[0][1], model.steps[1][1]
    categories = pre.named_transformers_["cat"].categories_
    scaler = pre.named_transformers_["num"]
    weights = classifier.coef_[0]
    beta = weights[-len(NUM):] / scaler.scale_
    terms, offset = {}, 0
    for name, labels in zip(CATS, categories):
        terms[name] = dict(zip(labels, weights[offset:offset + len(labels)].tolist()))
        offset += len(labels)
    return dict(
        terms=terms,
        beta=beta.tolist(),
        offset=float(classifier.intercept_[0] - beta @ scaler.mean_),
        choices={key: list(values) for key, values in zip(CATS, categories)},
    )


def reliability(labels, probabilities):
    """Fixed probability bands on held-out rows only, including p == 1."""
    y = np.asarray(labels)
    bands = np.minimum((probabilities * 10).astype(int), 9)
    rows = []
    for i in range(10):
        keep = bands == i
        if keep.any():
            rows.append(dict(
                lower=i / 10, count=int(keep.sum()),
                predicted=float(probabilities[keep].mean()),
                observed=float(y[keep].mean()),
            ))
    return rows


# The reference grid matches the browser's existing 30–95% slider.
CUTOFFS = tuple(range(30, 96))
DEFAULT_CUTOFF = 60
OOF_FOLDS = 5
OOF_SEED = 41


def threshold_metrics(labels, probabilities, cutoff_pct):
    """Binary classification statistics at the exact displayed cutoff."""
    y, p = np.asarray(labels), np.asarray(probabilities)
    if (y.ndim != 1 or p.shape != y.shape or len(y) == 0
            or not np.isin(y, [0, 1]).all() or not np.isfinite(p).all()
            or np.any((p < 0) | (p > 1)) or cutoff_pct not in CUTOFFS):
        raise ValueError("Invalid threshold evaluation data")
    actual, flagged = y == 1, p >= cutoff_pct / 100
    tp = int(np.sum(actual & flagged))
    fp = int(np.sum(~actual & flagged))
    fn = int(np.sum(actual & ~flagged))
    tn = int(np.sum(~actual & ~flagged))
    return dict(
        cutoff_pct=int(cutoff_pct), rows=len(y), tp=tp, fp=fp, fn=fn, tn=tn,
        precision=tp / (tp + fp) if tp + fp else 0.0,
        recall=tp / (tp + fn) if tp + fn else 0.0,
        f1=2 * tp / (2 * tp + fp + fn) if 2 * tp + fp + fn else 0.0,
        flagged=tp + fp,
        flag_rate=(tp + fp) / len(y),
    )


def choose_cutoff(labels, probabilities):
    """Select using only out-of-fold training predictions; prefer fewer flags on ties."""
    return max(
        (threshold_metrics(labels, probabilities, cutoff) for cutoff in CUTOFFS),
        key=lambda result: (result["f1"], result["cutoff_pct"]),
    )["cutoff_pct"]


def threshold_report(model, train_features, train_labels, test_labels, test_probabilities):
    """Reference selection on training OOF; retrospective test comparison only."""
    if np.min(np.bincount(np.asarray(train_labels, dtype=int), minlength=2)) < OOF_FOLDS:
        # A custom tiny dataset cannot support five stratified folds reliably.
        return None
    cv = StratifiedKFold(n_splits=OOF_FOLDS, shuffle=True, random_state=OOF_SEED)
    oof = cross_val_predict(model, train_features, train_labels, cv=cv,
                            method="predict_proba", n_jobs=1)[:, 1]
    selected = choose_cutoff(train_labels, oof)
    def comparison(y, p):
        return {
            "default": threshold_metrics(y, p, DEFAULT_CUTOFF),
            "reference": threshold_metrics(y, p, selected),
        }
    return dict(
        method="train_oof_f1", folds=OOF_FOLDS, seed=OOF_SEED,
        grid_pct=[CUTOFFS[0], CUTOFFS[-1], 1], selected_pct=selected,
        validation=comparison(train_labels, oof),
        historical_test=comparison(test_labels, test_probabilities),
    )


def train():
    df = pd.read_csv(DATA / "telco.csv")
    if not df.Churn.isin(["Yes", "No"]).all():
        raise ValueError("Churn must be Yes or No")
    X = df[CATS + NUM]
    y = (df.Churn == "Yes").astype(int)
    a, b, c, d = train_test_split(X, y, test_size=0.2, stratify=y, random_state=23)
    pre = ColumnTransformer(
        [
            ("cat", OneHotEncoder(handle_unknown="error"), CATS),
            ("num", StandardScaler(), NUM),
        ]
    )
    model = make_pipeline(pre, LogisticRegression(max_iter=500)).fit(a, c)
    pred = model.predict_proba(b)[:, 1]
    joblib.dump(model, DATA / "model.joblib")
    return dict(
        metrics={
            "records": len(y),
            "test": len(d),
            "roc_auc": round(float(roc_auc_score(d, pred)), 4),
            "average_precision": round(float(average_precision_score(d, pred)), 4),
            "brier": round(float(brier_score_loss(d, pred)), 4),
            "baseline_brier": round(
                float(brier_score_loss(d, np.repeat(c.mean(), len(d)))), 4
            ),
        },
        **export_parameters(model),
        calibration=reliability(d, pred),
        thresholds=threshold_report(model, a, c, d, pred),
        sample=X.iloc[0].to_dict(),
    )


_DECIMAL = re.compile(r"[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)")
_ALLOWED = {
    "Contract": ("Month-to-month", "One year", "Two year"),
    "InternetService": ("DSL", "Fiber optic", "No"),
    "TechSupport": ("Yes", "No", "No internet service"),
    "PaperlessBilling": ("Yes", "No"),
}


def _decimal(value, name):
    if isinstance(value, str) and _DECIMAL.fullmatch(value.strip()):
        value = float(value)
    if (
        isinstance(value, (bool, np.bool_))
        or not isinstance(value, (int, float, np.integer, np.floating))
    ):
        raise ValueError(f"{name}: oddiy o‘nlik son kiriting")
    try:
        value = float(value)
    except (OverflowError, ValueError):
        raise ValueError(f"{name}: oddiy o‘nlik son kiriting") from None
    if not np.isfinite(value):
        raise ValueError(f"{name}: oddiy o‘nlik son kiriting")
    return value


def validate_profile(profile):
    """Normalize explicit decimal input, rejecting unsupported/missing values."""
    row = {}
    for key in CATS:
        value = profile.get(key)
        if not isinstance(value, str) or value not in _ALLOWED[key]:
            raise ValueError(f"{key} ustunidagi qiymatni tekshiring")
        row[key] = value
    for key in NUM:
        row[key] = _decimal(profile.get(key), key)
    if (
        not row["tenure"].is_integer()
        or not 0 <= row["tenure"] <= 72
        or not 18 <= row["MonthlyCharges"] <= 120
    ):
        raise ValueError("Muddat yoki to‘lov kuzatilgan oraliqdan tashqarida")
    if (row["InternetService"] == "No") != (
        row["TechSupport"] == "No internet service"
    ):
        raise ValueError("Internet va texnik yordam tanlovlarini tekshiring")
    return row


def score(profile):
    row = validate_profile(profile)
    model = joblib.load(DATA / "model.joblib")
    frame = pd.DataFrame(
        [row]
        + [dict(row, Contract=v) for v in ["Month-to-month", "One year", "Two year"]]
    )
    p = model.predict_proba(frame)[:, 1]
    enc = model[0]
    weights = model[1].coef_[0] * np.asarray(enc.transform(frame))[0]
    return dict(
        probability=round(float(p[0]), 4),
        scenarios={k: round(float(v), 4) for k, v in zip(frame.Contract[1:], p[1:])},
        factors={
            k.split("__")[-1]: round(float(v), 3)
            for k, v in sorted(
                zip(enc.get_feature_names_out(), weights), key=lambda t: -abs(t[1])
            )[:5]
        },
    )
