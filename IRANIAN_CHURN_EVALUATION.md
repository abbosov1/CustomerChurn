# Iranian Churn — separate offline evaluation / Alohida oflayn tajriba

**2026-12-28.** This is a newly fitted research model on a different dataset, not a validation or replacement of the deployed IBM Telco model. / Bu boshqa datasetdagi yangi tadqiqot modeli; amaldagi IBM Telco modelining sinovi yoki o‘rnini bosuvchi model emas.

## Source, timing and reproducibility / Manba va takrorlash

Iranian Churn [Dataset]. (2020). UCI Machine Learning Repository. [DOI 10.24432/C5JW3Z](https://doi.org/10.24432/C5JW3Z), [dataset page](https://archive.ics.uci.edu/dataset/563/iranian+churn+dataset), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). UCI describes customer features aggregated in months 1–9, then churn measured at the end of month 12 (a three-month planning gap). The official [ZIP](https://archive.ics.uci.edu/static/public/563/iranian+churn+dataset.zip) contains one CSV, no personal ID/name/phone field: 3,150 rows, 495 churn events, no missing entries. No archive, raw rows, row ordinals, fitted model or scores per customer are saved or committed.

Rasmiy ma’lumotda dastlabki 9 oy xususiyatlari va 12-oy oxiridagi ketish holati keltirilgan (3 oylik rejalashtirish oralig‘i). Bu eski, boshqa telekom kompaniyasidan olingan dataset; yangi kompaniya natijasini kafolatlamaydi.

| Verified SHA-256 / Nazorat yig‘indisi | Value |
|---|---|
| official ZIP (41,943 bytes) | `696c3a1812267980751f30d19193a1b430ac4ad76172bb089e664c96813ead66` |
| contained CSV (131,728 bytes) | `90d5fb6bd1630cd4de4b4d28fcf8b4cb92a8f6ab7484605b0799d47386f7dbe1` |

Explicit opt-in, no automatic data download: obtain the official archive separately outside this repository and supply its local path. The script checks both SHA-256 digests before reading the data. It outputs aggregate JSON only. The verification used Python 3.12.16 and the exact separate dependency pins below, on CPU.

```bash
python3.12 -m venv "$HOME/.venv-iranian-churn"
source "$HOME/.venv-iranian-churn/bin/activate"
python -m pip install -r requirements-iranian-evaluation.txt
python iranian_churn_evaluation.py --archive /path/to/iranian-churn.zip
python -m unittest -v test_iranian_churn
```

## Protocol / Tajriba tartibi

Nine predeclared inputs: call failures, complaints, subscription length, charge amount, seconds of use, frequency of use, frequency of SMS, distinct called-number **count**, tariff plan. Age, Age Group, Status and Customer Value excluded; no ID present in the archive. Status and Customer Value are ambiguous proxies; no inference uses them. No raw phone numbers.

There are 300 exactly duplicate rows beyond the first and 2,785 distinct retained feature profiles (365 repeated rows beyond the first, 168 repeated groups, maximum 16 rows in a group, 18 groups with conflicting churn labels). UCI describes rows as customers but identifiers are absent, so customer uniqueness cannot be proven. Keep identical retained feature profiles together; no train/validation/test group overlap. The predeclared stratified **group** split uses StratifiedGroupKFold(5, shuffle=True, random_state=27), fold 0 test, fold 1 validation, folds 2–4 train. This is an approximately 60/20/20 holdout, **not temporal validation**. No optimization on either holdout.

| Partition | Rows | Churn | Profile groups |
|---|---:|---:|---:|
| Train | 1,890 | 298 | 1,674 |
| Validation | 629 | 98 | 549 |
| Test | 631 | 99 | 562 |

SHA-256 of sorted zero-based original row ordinals joined by commas (digests only; the individual ordinals are not published):

- Train: `5b2859a32a9047763ade81928ad0f4226d5c2aafe2d68f9dac9ffd1f8f49337b`
- Validation: `78e555860e7efe751f9248d4989c6c64f681418f14aa01c35dec0ca9cd9d5ae5`
- Test: `aa6121048753a69aa6f945b120173847a88f2070bdb314be62b61901881c9acd`

Baseline is constant train prevalence 0.157672. Comparison: StandardScaler and L2 LogisticRegression(C=1, solver=lbfgs, max_iter=2000) fit only on train; 21 iterations. Decision capacity fixed beforehand at floor(10% of the evaluation partition); rank descending probability with ties by ascending SHA-256 of `27:<zero-based original ordinal>`. No test-set threshold selection.

## Aggregate results / Natijalar

| Partition · Model | AP ↑ | Brier ↓ | ROC AUC ↑ | Precision@K ↑ | Recall@K ↑ | True churn @K |
|---|---:|---:|---:|---:|---:|---:|
| Validation · constant | 0.155803 | 0.131532 | 0.500000 | 16.13% | 10.20% | 10 / 62 |
| Validation · logistic | 0.716399 | 0.075442 | 0.920097 | 67.74% | 42.86% | 42 / 62 |
| Held-out test · constant | 0.156894 | 0.132279 | 0.500000 | 23.81% | 15.15% | 15 / 63 |
| Held-out test · logistic | 0.792052 | 0.065653 | 0.927613 | 87.30% | 55.56% | 55 / 63 |

**Biznes talqini:** 631 ta test qatoridan kompaniya faqat 63 tasini ko‘rib chiqishi mumkin deb oldik. Model tanlagan 63 mijozdan 55 tasi tarixiy yorliq bo‘yicha ketgan; barcha 99 ta ketgan mijozning 55 tasi topilgan. Bazaviy modelning deterministik teng ball tartibida 15 tasi topilgan. Bu mijozlar bilan aloqa qilish ularni saqlab qoladi degani emas. Tasodifiy teng ball tanlash natijasi har bir tartibda o‘zgarishi mumkin.

**Probability limitation / Ehtimol cheklovi:** test churn prevalence 15.69%; logistic mean predicted risk 17.87%. Fixed 10-bin weighted calibration gap (ECE) was 0.02849 for logistic vs 0.00078 for the constant baseline; the latter only predicts an overall rate, not individual ranking. In the 20–30% predicted band (44 rows), mean prediction was 25.13% while observed churn was 13.64%. Brier and ranking improve on these historical holdouts, but model probabilities are imperfect, especially in small bins. There was no post-hoc calibration or decision-policy optimization.

Separate Iranian predictor schema and historical population; no direct accuracy comparison with IBM, no claimed improvement to the public demo, no causal claim, no actual company deployment or cost effectiveness. Before production, use representative time-based company validation, costs/capacity, fairness review and a controlled retention-intervention study. / Ishlatishdan avval real kompaniya ma’lumotida vaqt bo‘yicha sinov, xarajatlar, resurslar, adolatli baholash va ta’sir tajribasi kerak.
