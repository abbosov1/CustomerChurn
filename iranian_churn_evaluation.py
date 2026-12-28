"""Opt-in, offline Iranian Churn benchmark; never changes the IBM model.

Input is the official UCI archive supplied by the caller, not downloaded here.
Only aggregate metrics and non-reversible split digests are printed.
"""
import argparse
import hashlib
import io
import json
from pathlib import Path
import platform
import zipfile

import joblib
import numpy as np
import pandas as pd
import scipy
import sklearn
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score
from sklearn.model_selection import StratifiedGroupKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
import threadpoolctl

SOURCE = "https://doi.org/10.24432/C5JW3Z"
ARCHIVE_URL = "https://archive.ics.uci.edu/static/public/563/iranian+churn+dataset.zip"
ARCHIVE_SHA256 = "696c3a1812267980751f30d19193a1b430ac4ad76172bb089e664c96813ead66"
CSV_SHA256 = "90d5fb6bd1630cd4de4b4d28fcf8b4cb92a8f6ab7484605b0799d47386f7dbe1"
LICENSE = "CC BY 4.0"
FEATURES = [
    "Call Failure", "Complains", "Subscription Length", "Charge Amount",
    "Seconds of Use", "Frequency of use", "Frequency of SMS",
    "Distinct Called Numbers", "Tariff Plan",
]
EXCLUDED = ["Age", "Age Group", "Status", "Customer Value"]
SEED = 27


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def parse_verified_archive(data):
    """Reject archive mismatches before reading rows; no extraction to disk."""
    if sha256(data) != ARCHIVE_SHA256:
        raise ValueError("Official UCI archive SHA-256 mismatch.")
    with zipfile.ZipFile(io.BytesIO(data)) as ar:
        if ar.namelist() != ["Customer Churn.csv"]:
            raise ValueError("Unexpected archive entries.")
        raw = ar.read("Customer Churn.csv")
    if sha256(raw) != CSV_SHA256:
        raise ValueError("Official UCI CSV SHA-256 mismatch.")
    df = pd.read_csv(io.BytesIO(raw))
    df.columns = [" ".join(c.split()) for c in df.columns]
    if set(df.columns) != set(FEATURES + EXCLUDED + ["Churn"]) or len(df.columns) != 14:
        raise ValueError("Unexpected official CSV schema.")
    if len(df) != 3150 or df.isna().any().any() or set(df.Churn) != {0, 1}:
        raise ValueError("Unexpected official CSV shape, missing values or labels.")
    X = df[FEATURES].to_numpy(dtype=float)
    y = df.Churn.to_numpy(dtype=int)
    if (not np.isfinite(X).all() or (X < 0).any() or set(X[:, 1]) != {0, 1}
            or set(X[:, -1]) != {1, 2}):
        raise ValueError("Unexpected feature domain.")
    return X, y, int(df.duplicated().sum())


def split_profiles(X, y):
    """Keep identical retained profiles in one partition, even with conflicting labels."""
    _, groups, counts = np.unique(X, axis=0, return_inverse=True, return_counts=True)
    folds = [
        test for _, test in StratifiedGroupKFold(
            n_splits=5, shuffle=True, random_state=SEED
        ).split(X, y, groups)
    ]
    parts = {
        "train": np.sort(np.concatenate(folds[2:])),
        "validation": np.sort(folds[1]),
        "test": np.sort(folds[0]),
    }
    if not np.array_equal(np.sort(np.concatenate(list(parts.values()))), np.arange(len(y))):
        raise ValueError("Invalid partition coverage.")
    for a, b in [("train", "validation"), ("train", "test"), ("validation", "test")]:
        if set(groups[parts[a]]) & set(groups[parts[b]]):
            raise ValueError("Identical profiles cross partitions.")
    return parts, groups, counts


def top_k(indices, y, p):
    """Fixed capacity: floor(10%); ties broken by seed+original row ordinal hash."""
    n = len(indices)
    k = n // 10
    if k < 1 or int(y.sum()) == 0:
        raise ValueError("Evaluation partition has insufficient examples.")
    keys = [sha256(f"{SEED}:{i}".encode()) for i in indices]
    rank = sorted(range(n), key=lambda i: (-p[i], keys[i]))
    hits = int(y[rank[:k]].sum())
    return {
        "capacity_K": k,
        "topK_true_churn": hits,
        "precision_at_K": hits / k,
        "recall_at_K": hits / int(y.sum()),
        "lift_vs_population": (hits / k) / y.mean(),
    }


def summarize(indices, y, p):
    """Compute aggregate evaluation; p is aligned to indices, not the full dataset."""
    yt = y[indices]
    p = np.asarray(p, dtype=float)
    n = len(indices)
    if len(p) != n or not np.isfinite(p).all() or (p < 0).any() or (p > 1).any():
        raise ValueError("Invalid probabilities.")
    bins = []
    for i in range(10):
        mask = (p >= i / 10) & ((p < (i + 1) / 10) if i < 9 else (p <= 1))
        count = int(mask.sum())
        if count:
            bins.append({
                "lower": i / 10, "n": count,
                "mean_score": float(p[mask].mean()), "observed": float(yt[mask].mean()),
            })
    return {
        "n": n, "churn": int(yt.sum()), "mean_score": float(p.mean()),
        "AP": float(average_precision_score(yt, p)),
        "Brier": float(brier_score_loss(yt, p)),
        "ROC_AUC": float(roc_auc_score(yt, p)),
        "ECE_fixed_10_bins": sum(b["n"] * abs(b["mean_score"] - b["observed"]) for b in bins) / n,
        "calibration_bins": bins,
        **top_k(indices, yt, p),
    }


def evaluate(X, y, full_duplicates):
    parts, groups, counts = split_profiles(X, y)
    train = parts["train"]
    p0 = float(y[train].mean())
    model = make_pipeline(
        StandardScaler(),
        LogisticRegression(C=1, solver="lbfgs", max_iter=2000, random_state=SEED),
    )
    # Train only, no fitted preprocessing or tuning on either held-out partition.
    model.fit(X[train], y[train])
    if model[-1].n_iter_[0] >= 2000:
        raise ValueError("Logistic regression did not converge.")
    results = {}
    for label in ("validation", "test"):
        indices = parts[label]
        results[label] = {
            "prevalence_baseline": summarize(indices, y, np.full(len(indices), p0)),
            "logistic": summarize(indices, y, model.predict_proba(X[indices])[:, 1]),
        }
    return {
        "source": SOURCE, "license": LICENSE,
        "archive_sha256": ARCHIVE_SHA256, "csv_sha256": CSV_SHA256,
        "versions": {
            "python": platform.python_version(), "scikit_learn": sklearn.__version__,
            "numpy": np.__version__, "pandas": pd.__version__, "scipy": scipy.__version__,
            "joblib": joblib.__version__, "threadpoolctl": threadpoolctl.__version__,
        },
        "rows": len(y), "churn": int(y.sum()), "features": FEATURES, "excluded": EXCLUDED,
        "full_duplicate_rows_beyond_first": full_duplicates,
        "unique_retained_profiles": len(counts),
        "duplicate_retained_rows_beyond_first": int(len(y) - len(counts)),
        "repeated_groups": int((counts > 1).sum()), "largest_group": int(counts.max()),
        "conflicting_label_groups": int(sum(
            len(np.unique(y[groups == g])) > 1 for g in range(len(counts))
        )),
        "split_method": "StratifiedGroupKFold(5,shuffle=True,random_state=27); test fold0, validation fold1, train2–4",
        "split": {
            name: {
                "n": len(indices), "churn": int(y[indices].sum()),
                "groups": len(np.unique(groups[indices])),
                "partition_sha256": sha256(",".join(map(str, indices)).encode()),
            } for name, indices in parts.items()
        },
        "train_prevalence": p0, "converged_iterations": int(model[-1].n_iter_[0]),
        "results": results,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", required=True, type=Path, help="Local official UCI ZIP; no downloads.")
    args = parser.parse_args()
    with args.archive.open("rb") as f:
        data = f.read(1_000_001)
    X, y, full_duplicates = parse_verified_archive(data)
    # Single-threaded CPU math for reproducible comparison.
    with threadpoolctl.threadpool_limits(limits=1):
        result = evaluate(X, y, full_duplicates)
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
