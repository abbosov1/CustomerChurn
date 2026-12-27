"""Churn benchmark with a user-editable profile and model-based sensitivity analysis."""

from pathlib import Path
import re

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score
from sklearn.model_selection import train_test_split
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
