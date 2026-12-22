"""Churn benchmark with a user-editable profile and model-based sensitivity analysis."""

from pathlib import Path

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


def train():
    df = pd.read_csv(DATA / "telco.csv")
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
        choices={k: sorted(X[k].unique()) for k in CATS},
        sample=X.iloc[0].to_dict(),
    )


def score(profile):
    model = joblib.load(DATA / "model.joblib")
    row = {k: profile[k] for k in CATS + NUM}
    if (
        not 0 <= float(row["tenure"]) <= 72
        or not 18 <= float(row["MonthlyCharges"]) <= 120
    ):
        raise ValueError("Muddat yoki to‘lov kuzatilgan oraliqdan tashqarida")
    if (row["InternetService"] == "No") != (
        row["TechSupport"] == "No internet service"
    ):
        raise ValueError("Internet va texnik yordam tanlovlarini tekshiring")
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
