# Loyiha yangiliklari

## 2026-12-26 · Modelni brauzerga chiqarish va kalibrlash

Tajriba endi `runs/report.json` ichiga kategoriyalar, koeffitsiyentlar va testdagi ehtimol guruhlarini yozadi. `python experiment.py` dan so‘ng natijani tekshirib, kerak bo‘lsa `cp runs/report.json webapp/report.json` orqali mahalliy ilovaga o‘tkazing. “Sinovdagi kalibrlash” bo‘limi prognoz bilan haqiqiy ulushni solishtiradi. Muddat butun oy bo‘lishi kerak.

Tekshirish uchun `python -m unittest test_churn` buyrug‘ini bajaring. 200 ta sun’iy profilda eksport va scikit-learn natijasi 12 kasr xonasigacha mosligi tekshirildi. Amaldagi IBM Telco modeli almashtirilmadi. Avvalgi hisobotda yangi jadval yo‘q.

## 2026-12-22 · Amaliy sinov

CSV yuklang. Xavf chegarasi va qo‘ng‘iroq limitini belgilang. Ro‘yxatga nechta mijoz sig‘ganini ko‘ring va ustuvorlik bo‘yicha CSV yuklab oling.

Brauzerda 320, 390 va 1 300 px kengliklarda sinov o‘tdi. Model qayta o‘qitilmadi.
