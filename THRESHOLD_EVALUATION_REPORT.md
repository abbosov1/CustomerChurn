# Out-of-fold threshold reference and historical calibration (2026-12-27)

## Problem
The previous 60% browser slider default had no documented empirical threshold-selection procedure. On the same historical held-out set, it flagged 191 of 1,409 customers and missed 242 of the 374 observed churn events. A high classification threshold trades recall for precision; it is not a guarantee of churn or a business recommendation.

## Method and provenance
The original IBM Telco dataset from `sources.json` (SHA-256 `16320c9c1ec72448db59aa0a26a0b95401046bef5d02fd3aeb906448e3055e91`) was checksum-verified. The exact code at `4d984cfa3247ce8c4c8ab3cc703d6ef90347b9f3` was executed locally using scikit-learn 1.8.0; all model feature terms, coefficients and intercept reproduced the existing shipped browser model exactly (max absolute difference 0.0; category lists equal). Original stratified 80/20 split, six features, preprocessors, fitted logistic regression and browser probabilities are unchanged. ROC AUC 0.8334, AP 0.6155 and Brier 0.1406 (prevalence baseline 0.195) reproduce the same historical benchmark, not new independent performance.

Within the 5,634 training rows, five fixed shuffled stratified folds (seed 41) each fit the complete preprocessing/classifier pipeline on four folds and predict the fifth. The reference cutoff maximizes F1 over integer thresholds 30–95% inclusive, breaking exact ties toward the higher cutoff. Selection uses only these out-of-fold training predictions, not the test labels or probabilities. The selected 33% is evaluated retrospectively on the original 1,409 historical test rows (previously used in published benchmark, not an untouched external test). The fixed 60% is the control. No threshold optimization based on test results.

## Aggregate results
| Partition | Cutoff | TP | FP | FN | TN | Precision | Recall | F1 | Flagged |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Training OOF (5,634) | 60% | 586 | 247 | 909 | 3,892 | .7035 | .3920 | .5034 | 833 (14.8%) |
| Training OOF (5,634) | 33% | 1,112 | 927 | 383 | 3,212 | .5454 | .7438 | .6293 | 2,039 (36.2%) |
| Historical test (1,409) | 60% | 132 | 59 | 242 | 976 | .6911 | .3529 | .4673 | 191 (13.6%) |
| Historical test (1,409) | 33% | 279 | 243 | 95 | 792 | .5345 | .7460 | .6228 | 522 (37.0%) |

The lower reference flags 331 more rows and finds 147 more historical churn events, at the expense of 184 more false positives and lower precision. That is about 2.7× the flagged volume, not 2.7× successful interventions. Operational thresholds need representative new validation data, capacity, cost, and a separate outcome experiment. This is not a treatment-effect model, retention recommendation, fairness audit or calibrated guarantee. The default slider remains 60%; the optional historical comparison only documents the tradeoff.

The eight nonempty historical probability bands total 1,409 rows; the absolute calibration gap weighted by band size is approximately 0.01435 (fixed ten 10-percentage-point bands; no rows at ≥80%). For example the 40–50% band had 126 rows, mean model score 45.64%, observed churn 41.27%. This describes this dataset and binning, not proof of calibration on a new population. Brier remains unchanged; no post-hoc calibration or model retraining is claimed. The existing browser calibration table now receives verified aggregate bins, and the optional threshold table shows precision/recall/F1, counts, and the explicit tradeoff. No raw records, customer identifiers, or new sample profiles are included.

## Reproduce
```bash
python -m pip install -r requirements.txt
OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 python experiment.py
python -m unittest -v test_churn test_web
node --test test_web_churn.mjs
./start-web.sh
```
The experiment writes aggregate diagnostic fields to `runs/report.json`. The shipped report retains all previous coefficient and sample values; only `calibration` and `thresholds` aggregates were added after exact parity verification. The displayed diagnostic is optional when older reports lack metadata; probabilities and default decision threshold are unchanged.

## Threshold classification versus the selected outreach capacity (2027-01-01 audit)

The [browser scoring/order implementation](https://github.com/abbosov1/CustomerChurn/blob/24d35b437b1ee315405b3306fd46fa76da80d147/webapp/churn-score.mjs) sorts scored rows by descending probability, then ascending source-row order on ties. The [outreach selection](https://github.com/abbosov1/CustomerChurn/blob/24d35b437b1ee315405b3306fd46fa76da80d147/webapp/app.js) filters by the chosen cutoff and takes at most the requested capacity (initial setting 20). The earlier historical 33% versus 60% comparison measures all threshold-eligible rows, not a fixed-20 outreach list.

The pinned [aggregate IBM Telco report](https://github.com/abbosov1/CustomerChurn/blob/24d35b437b1ee315405b3306fd46fa76da80d147/webapp/report.json) contains eight nonempty probability bands accounting for all 1,409 historical test rows, with 374 observed churn events. The highest nonempty band is [0.70, 0.80): 77 rows, of which 58 churned and 19 did not (observed fraction 58/77 = 75.32%; mean model probability 72.10%). There are no rows with p >= 0.80 in that historical sample. Both 33% and 60% cutoffs include all 77 rows; for these same scored rows with a common tie order, a capacity-truncated top-20 list is identical at either cutoff. This does not generalize to populations with different score distributions or fewer eligible rows.

The aggregate band supplies neither individual ranked scores nor corresponding ranked labels. If the same 77 rows were ordered and only the first 20 taken, the number of historical churn events could be anywhere from max(0, 20 - 19) = 1 to min(20, 58) = 20. The resulting possible precision range is 5%–100%, and the possible recall range is 1/374 to 20/374 (0.27%–5.35%). These are combinatorial bounds, not measured precision@20 or recall@20, an estimated interval, a new holdout result, or a retention benefit. Changes in the published all-eligible threshold metrics do not establish improvement at fixed capacity 20. The separate Iranian experiment used different data, features and capacity and cannot supply IBM top-20 evidence.

For a prospective outreach policy, obtain a lawful and representative future-time sample with clearly timed features, a matured churn outcome, and customer/profile groups separated wherever possible. Predeclare the capacity, tie order and outreach eligibility, select model and decision policy on separate training/validation only, then evaluate fixed-capacity precision/recall, coverage, workload, and uncertainty on an independent holdout. An independent controlled retention-intervention and cost evaluation is necessary to establish the business impact of contact, not just churn-risk ranking. No new data, inference, tuning, code, reports in JSON, model weights, cutoff or public demo changes were made in this documentation audit.
