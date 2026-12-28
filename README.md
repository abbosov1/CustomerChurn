# Customer Churn

[Intervyu sahifasi](https://abbosov-ml-portfolio.static.hf.space/lab.html#churn) · [Web ilova](https://abbosov-customer-churn.static.hf.space/) · [Kod](churn.py)

IBM Telco. Stratifikatsiya qilingan 80/20 ajratish, train qismida OneHotEncoder, StandardScaler va LogisticRegression. Mijoz ID, jins va yosh ishlatilmaydi. Ssenariylarda faqat shartnoma muddati o‘zgaradi. Mijoz xatti-harakatiga sababiy ta’sirni isbotlamaydi.

## 2026-yil 22-dekabr

| Ko‘rsatkich | Qiymat |
|---|---:|
| records | 7043 |
| test | 1409 |
| roc_auc | 0.8334 |
| average_precision | 0.6155 |
| brier | 0.1406 |
| baseline_brier | 0.195 |

## Ishga tushirish

[Web demo](https://abbosov-customer-churn.static.hf.space/) · [Terminal qo‘llanmasi](WEB.md) · [Model va datasetlar](sources.json)

Score a profile or CSV, compare contract scenarios and segment customers by predicted churn risk.

```bash
./start-web.sh
```

## Python tajribasi

Linux va Python 3.12. Katta fayllar birinchi ishga tushishda yuklanadi. Natija `runs/report.json` ichiga yoziladi.

```bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python experiment.py
```

## Manbalar

- [data/telco.csv](https://raw.githubusercontent.com/IBM/telco-customer-churn-on-icp4d/master/data/Telco-Customer-Churn.csv)

## Modelni brauzerga chiqarish va kalibrlash

Tajriba endi `runs/report.json` ichiga kategoriyalar, koeffitsiyentlar va testdagi ehtimol guruhlarini yozadi. `python experiment.py` dan so‘ng natijani tekshirib, kerak bo‘lsa `cp runs/report.json webapp/report.json` orqali mahalliy ilovaga o‘tkazing. “Sinovdagi kalibrlash” bo‘limi prognoz bilan haqiqiy ulushni solishtiradi. Muddat butun oy bo‘lishi kerak.

200 ta sun’iy profilda eksport va scikit-learn natijasi 12 kasr xonasigacha mosligi tekshirildi. Amaldagi IBM Telco modeli almashtirilmadi. Avvalgi hisobotda yangi jadval yo‘q.

```bash
python -m unittest test_churn
```

## Alohida Iranian Churn tadqiqoti

[Oflayn tadqiqot hisoboti](IRANIAN_CHURN_EVALUATION.md) — boshqa tarixiy telekom datasetida alohida model va bazaviy usul, guruhlangan holdout, oldindan belgilangan 10% sig‘im. Amaldagi IBM modeli va veb demo o‘zgarmagan. Tajriba faqat foydalanuvchi bergan mahalliy rasmiy ZIP orqali ishga tushadi; avtomatik yuklash yo‘q.
