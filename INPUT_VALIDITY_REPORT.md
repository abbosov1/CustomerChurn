# Input validity and batch coverage (2026-12-27)

## Reproduction

On main `549cc008f709b02bc0a324e795c79b2e4d0c44cb`, the browser accepted CSV numeric strings `tenure=0x10`, `MonthlyCharges=0x40`, and `tenure=1e1` by JavaScript coercion, despite the documented units. A knowledgeable user can correct malformed profiles, but the browser previously discarded an entire upload when any row failed validation. In Python, boolean tenure could pass the numeric gate. The previous CSV code did not distinguish invalid records from low-risk customers or report valid-row coverage.

The new browser scorer and Python `validate_profile` require finite plain-decimal values and known categories, retain whole-month and charge bounds, and reject inconsistent InternetService/TechSupport. Valid batch rows are ranked; rejected rows retain row number and a generic reason, never a fabricated score. The displayed denominator is the whole parsed batch and averages/outreach include valid profiles only. The CSV export includes scored/abstained status. Structurally malformed CSVs still fail as a file; overlapping uploads cannot overwrite the newer result. An abstention is neither high nor low risk.

## Frozen boundary checks (not predictive accuracy)

The fictional fixture in `test_web_churn.mjs` has 6 valid and 12 malformed profiles. Under the previous per-row formula/validation 4 malformed inputs received a score (hex, exponent, boolean); the mixed batch would lose all valid rows upon hitting the first rejected row. After the change, all 6 valid rows are retained; 12/12 malformed profiles abstain; all 6 valid probabilities match the old browser formula exactly. This is a hand-designed boundary regression test, not a real independent dataset or a calibration improvement. Browser and Python checks also include empty, unknown, non-finite, fractional, and inconsistent values.

## Existing model evidence and limitations

On 2026-12-27 `python experiment.py` reproduced the repository's original IBM Telco benchmark, using the source URL and SHA-256 in `sources.json` (SHA-256 `16320c9c1ec72448db59aa0a26a0b95401046bef5d02fd3aeb906448e3055e91`). 7,043 rows; 1,409 held-out rows; ROC AUC 0.8334, average precision 0.6155, Brier 0.1406 versus prevalence baseline 0.195. The model, features, split, training code, and shipped coefficients are unchanged in this patch; this is repeatability on the same benchmark, not an independent validation or newly calibrated model. No customer records are included.

The 60% default is a user-adjustable operational cutoff, not a validation-optimized decision threshold. The displayed probability is a model estimate, not an individual guarantee. Input bounds reject obvious unsupported values, not all out-of-domain profiles. Assess calibration, decision thresholds, and representative independent cohorts before operational use; the original test set must not be used to tune cutoffs. Contract scenarios remain correlations, not treatment effects.

## Executed smoke checks

Candidate code on 2026-12-27: 5/5 Python tests (`test_churn test_web`) and 3/3 Node tests passed, including the HTTP root and imported module responses. With the fitted model from the checksum-verified local IBM experiment, scoring the shipped demo profile using numeric inputs and ordinary decimal strings both returned 0.4645. This is a local entry-point smoke test, not a report of newly improved AUC. The interactive browser upload was not independently verified.

## Reproduce
```bash
python -m pip install -r requirements.txt
python -m unittest -v test_churn test_web
node --test test_web_churn.mjs
python experiment.py
./start-web.sh
```
