# Loyiha yangiliklari

## 2026-12-28 · Alohida Iranian Churn tadqiqoti

Rasmiy UCI datasetida (3 150 qator) alohida LogisticRegression modeli sinovdan o‘tdi. Testda 631 qator va 99 ketgan mijoz; 10% sig‘im (63 mijoz) bo‘yicha model 55 tasini, doimiy bazaviy model 15 tasini tanladi. AP 0.7921, Brier 0.06565; ehtimol kalibrlashi mukammal emas. Bu IBM modeli yoki real saqlab qolish samaradorligini isbotlamaydi. Amaldagi model, trening, veb demo o‘zgarmadi.

Takrorlash uchun [alohida hisobot](IRANIAN_CHURN_EVALUATION.md) dagi SHA-256 nazoratli mahalliy arxiv va `python iranian_churn_evaluation.py --archive /path/to/iranian-churn.zip` buyrug‘idan foydalaning. `python -m unittest -v test_iranian_churn` guruhlar, sig‘im, teng ball tartibi va bazaviy metrikani sun’iy ma’lumotda sinaydi. Dataset/fayl avtomatik yuklanmaydi va repoga qo‘shilmadi.

## 2026-12-28 · CSV qaror chegarasini saqlash

`churn.csv` natijasiga `threshold` ustuni (0–1, masalan 0.6 = 60%) qo‘shildi. Baholanmagan qatorlarda ham chegara saqlanadi. 12 oylik, 65 USD bo‘lgan sinov profilida ehtimol 44.21%: 30% chegarada yuqori, 60% chegarada past xavf. Avval ikkala eksportda chegara ko‘rsatilmasdi; endi qaror qaysi chegarada olingani ma’lum.

Tekshirish: `node --test test_web_churn.mjs` haqiqiy yuklab olish yo‘li, aralash va to‘liq baholanmagan ro‘yxatlarni, avvalgi ustunlarni hamda formulalardan himoyani sinaydi. Model, o‘qitish ma’lumotlari, boshlang‘ich 60% va aloqa ro‘yxati o‘zgarmadi. Bu yangi ma’lumotda model sifatini isbotlamaydi.

## 2026-12-26 · Modelni brauzerga chiqarish va kalibrlash

Tajriba endi `runs/report.json` ichiga kategoriyalar, koeffitsiyentlar va testdagi ehtimol guruhlarini yozadi. `python experiment.py` dan so‘ng natijani tekshirib, kerak bo‘lsa `cp runs/report.json webapp/report.json` orqali mahalliy ilovaga o‘tkazing. “Sinovdagi kalibrlash” bo‘limi prognoz bilan haqiqiy ulushni solishtiradi. Muddat butun oy bo‘lishi kerak.

Tekshirish uchun `python -m unittest test_churn` buyrug‘ini bajaring. 200 ta sun’iy profilda eksport va scikit-learn natijasi 12 kasr xonasigacha mosligi tekshirildi. Amaldagi IBM Telco modeli almashtirilmadi. Avvalgi hisobotda yangi jadval yo‘q.

## 2026-12-22 · Amaliy sinov

CSV yuklang. Xavf chegarasi va qo‘ng‘iroq limitini belgilang. Ro‘yxatga nechta mijoz sig‘ganini ko‘ring va ustuvorlik bo‘yicha CSV yuklab oling.

Brauzerda 320, 390 va 1 300 px kengliklarda sinov o‘tdi. Model qayta o‘qitilmadi.
