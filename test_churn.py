import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np
import pandas as pd

import churn


class ChurnExport(unittest.TestCase):
    def test_reliability_endpoints(self):
        rows = churn.reliability([0, 1, 0], np.array([0., 1., .99]))
        self.assertEqual([r["count"] for r in rows], [1, 2])
        self.assertEqual(rows[1]["observed"], .5)

    def test_browser_logit_matches_pipeline(self):
        rng = np.random.default_rng(14)
        frame = pd.DataFrame({
            "Contract": rng.choice(["Month-to-month", "One year", "Two year"], 200),
            "InternetService": rng.choice(["DSL", "Fiber optic", "No"], 200),
            "TechSupport": rng.choice(["Yes","No"], 200),
            "PaperlessBilling": rng.choice(["Yes","No"], 200),
            "tenure": rng.integers(0,73,200),
            "MonthlyCharges": rng.uniform(18,120,200),
            "Churn": rng.choice(["Yes","No"],200),
        })
        frame.loc[frame.InternetService=="No", "TechSupport"]="No internet service"
        with tempfile.TemporaryDirectory() as tmp, patch.object(churn,"DATA",Path(tmp)):
            frame.to_csv(Path(tmp)/"telco.csv",index=False)
            result=json.loads(json.dumps(churn.train(),allow_nan=False))
            self.assertEqual(sum(r["count"] for r in result["calibration"]),40)
            fitted=churn.joblib.load(Path(tmp)/"model.joblib")
            expected=fitted.predict_proba(frame[churn.CATS+churn.NUM])[:,1]
            for row, target in zip(frame.to_dict("records"),expected):
                logit=result["offset"] + sum(result["terms"][k][row[k]] for k in churn.CATS)
                logit+=sum(b*row[k] for b,k in zip(result["beta"],churn.NUM))
                self.assertAlmostEqual(1/(1+np.exp(-logit)),target,places=12)
            with self.assertRaises(ValueError):
                churn.score(dict(result["sample"],tenure=1.5))
            row = result["sample"]
            actual = churn.score(row)
            self.assertEqual(actual, churn.score(dict(row, tenure=str(row["tenure"]), MonthlyCharges=str(row["MonthlyCharges"]))))
            self.assertAlmostEqual(actual["probability"], fitted.predict_proba(pd.DataFrame([row]))[0,1], places=4)

    def test_boundary_validation(self):
        profile = {
            "Contract":"Month-to-month", "InternetService":"DSL",
            "TechSupport":"No", "PaperlessBilling":"Yes",
            "tenure":12, "MonthlyCharges":65.0,
        }
        self.assertEqual(churn.validate_profile(profile),
                         churn.validate_profile(dict(profile, tenure="12", MonthlyCharges="65.00")))
        for key, values in {
            "tenure": ["0x10", "1e1", "", None, True, np.bool_(True), 12.5, -1, 73, 10**500, float("nan")],
            "MonthlyCharges": ["0x40", "", None, False, "Infinity", 17.9, 120.1],
            "TechSupport": ["No internet service", "UNKNOWN", None],
            "Contract": ["Unknown", None],
        }.items():
            for value in values:
                with self.subTest(key=key, value=value):
                    with self.assertRaises(ValueError):
                        churn.score(dict(profile, **{key:value}))
        missing = dict(profile)
        del missing["MonthlyCharges"]
        with self.assertRaises(ValueError):
            churn.score(missing)
