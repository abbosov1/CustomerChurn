import {$,html,table,action,bar,load,readCSV,stat,notice,n,csv,pct,field,select} from './tools.js'
import {infer as predict,scoreRows,thresholdReference} from './churn-score.mjs'
const m=await load('report.json'),labels={Contract:'Shartnoma',InternetService:'Internet turi',TechSupport:'Texnik yordam',PaperlessBilling:'Elektron hisob'},cats=Object.keys(m.choices)
html('#work',`<div class="split"><form class="panel stack" id="profile"><div class="between"><h2>Mijoz profili</h2><button class="light sm" type="reset">Tiklash</button></div><div class="fields">${cats.map(k=>select(labels[k],k,m.choices[k])).join('')}${field('Muddat · oy','tenure',12,0,72)}${field('Oylik to‘lov · USD','MonthlyCharges',65,18,120,.01)}</div><button>Baholash →</button><small>Maydonlarni o‘zgartirganda natija avtomatik yangilanadi.</small></form>
<section class="panel stack" id="result"></section></div>
<div class="panel stack"><div class="between"><h2>CSV qatorlari bo‘yicha tahlil</h2><button id="sample" class="light sm">CSV namunasini yuklash</button></div><small>Namuna jadvaldagi oltita ustundan foydalaning. Ism yoki telefon raqami kerak emas. Har bir yozuv alohida baholanadi; noyob mijozlar soni aniqlanmaydi. Noto‘g‘ri yoki yetishmayotgan qiymatli qatorlar baholanmaydi va alohida ko‘rsatiladi. Qator raqami — CSV sarlavhasidan keyingi asl yozuv tartibi (bo‘sh yozuvlar ham sanaladi, qo‘shtirnoq ichidagi yangi qator bitta yozuv).</small>
<label>CSV · 10 000 qatorgacha<input type="file" id="file" accept=".csv"></label><label>Tanlangan yuqori xavf chegarasi · <output id="cut"></output><input type="range" id="limit" value="60" min="30" max="95"></label><small>60% — boshlang‘ich sozlama. Chegara biznes xarajatlari yoki aloqa natijasini hisoblamaydi.</small><div id="batch"></div><button id="save" hidden>Natijani CSV saqlash</button></div>`)
if(m.calibration?.length){
 const rows=m.calibration.map(r=>[pct(r.lower)+'–'+pct(r.lower+.1),r.count,pct(r.predicted,2),pct(r.observed,2)])
 $('#work').insertAdjacentHTML('beforeend',`<details><summary>Sinovdagi kalibrlash · ${m.metrics.test} mijoz</summary>
  ${table(['Oraliq','Mijozlar','O‘rtacha prognoz','Haqiqiy ulush'],rows)}
  <small>Jadval test to‘plamiga tegishli. Mijozlar kam bo‘lgan guruhlarda ulush o‘zgaruvchan.</small></details>`)
}
const reference=thresholdReference(m)
if(reference){
 const row=(label,r)=>[label,r.cutoff_pct+'%',r.flagged+' / '+r.rows,pct(r.precision),pct(r.recall),pct(r.f1),r.fp,r.fn]
 const rows=[row('Boshlang‘ich',reference.historical_test.default),row('F1 etalon',reference.historical_test.reference)]
 $('#work').insertAdjacentHTML('beforeend',`<details><summary>Chegara taqqoslash · tarixiy sinov</summary>
 ${table(['Variant','Chegara','Yuqori deb belgilangan','Precision','Recall','F1','Noto‘g‘ri ogohlantirish','O‘tkazib yuborilgan'],rows)}
 <small>F1 etalon ${reference.selected_pct}% faqat o‘qitish qismidagi 5 ta stratifikatsiya qilingan fold orqali tanlandi. Jadvalda avvalgi ajratilgan sinov natijalari ko‘rsatilgan. Precision — belgilanganlar ichida haqiqiy ketganlar ulushi; Recall — haqiqiy ketganlarning qanchasi belgilangan. F1 ularning muvozanatini o‘lchaydi. Bu biznes uchun tavsiya yoki yangi ma’lumotdagi kafolat emas. Boshlang‘ich 60% o‘zgarmagan; aloqa sig‘imi va xarajatlariga qarab chegarani mustaqil tanlang.</small></details>`)
}
const f=$('#profile')
for(const k of cats)f.elements[k].querySelectorAll('option').forEach(o=>o.defaultSelected=o.value===m.sample[k])
let data=[], rejected=[], uploadId=0
const infer=r=>predict(m,r)
// A rounded score may look equal to the cutoff without being equal. The
// decision still uses the raw fraction; annotate only a display collision.
export function riskLabel(p,limit,digits,high,low){
 const label=p>=limit?high:low
 if(pct(p,digits)!==pct(limit,digits))return label
 const side=p<limit?'chegaradan past':p===limit?'chegaraga teng':'chegaradan yuqori'
 return `${label} · ${pct(limit)} ${side}`
}
function render(){
 const a=f.InternetService.value==='No'
 if(a)f.TechSupport.value='No internet service'
 else if(f.TechSupport.value==='No internet service')f.TechSupport.value='No'
 for(const o of f.TechSupport.options)o.disabled=a!==(o.value==='No internet service')
 if(!f.checkValidity()){html('#result','Qiymatlarni tekshiring.');return}
 try {
 const r=Object.fromEntries(new FormData(f)),p=infer(r),limit=+$('#limit').value/100
 html('#result',`<div class="stat"><small>Xizmatdan ketish ehtimoli</small><strong class="big">${pct(p,2)}</strong>${riskLabel(p,limit,2,'Yuqori xavf','Tanlangan chegaradan past')}</div><h2>Shartnoma ssenariylari</h2><div>${m.choices.Contract.map(v=>bar(v,infer({...r,Contract:v}))).join('')}</div><small>Boshqa parametrlar o‘zgarmaydi. Bu IBM Telco ma’lumotlariga asoslangan taxmin; individual natija kafolatlanmaydi.</small>`)
 } catch(e) { $('#result').textContent=e.message }
}
const sample=[m.sample,{...m.sample,tenure:62,Contract:'Two year',TechSupport:'Yes',MonthlyCharges:47},{...m.sample,InternetService:'Fiber optic',MonthlyCharges:97}]

$('#batch').insertAdjacentHTML('beforebegin',`<section id="outreach" class="stack" hidden><h2>Aloqa rejasi</h2><label>Ro‘yxat uchun qatorlar limiti<input type="number" required id="calls" min="1" max="10000" step="1" value="20"></label><p id="reach" role="status"></p><button class="compact" id="callList">Ro‘yxat · CSV</button><small>Ro‘yxat yuqori balli qatorlardan boshlanadi. Bir mijoz takrorlangan qatorlar bilan bir nechta joyni egallashi mumkin: bu noyob mijozlar yoki qo‘ng‘iroqlar soni emas. Aloqa natija berishini alohida tajribada tekshiring.</small></section>`)
$('#calls').oninput=batch

function selection(limit){
 const cap=$('#calls'),capacity=cap.valueAsNumber
 const valid=data.length>0&&cap.checkValidity()&&Number.isInteger(capacity)&&capacity>=1&&capacity<=10000
 const risk=data.filter(x=>x.p>=limit),top=valid?risk.slice(0,capacity):[]
 return {risk,top,valid,capacity:valid?capacity:null,priorities:new Map(top.map((r,i)=>[r.row,i+1]))}
}

function batch(){
 const limit=+$('#limit').value/100
 $('#cut').textContent=pct(limit);$('#save').hidden=!(data.length+rejected.length)

 $('#outreach').hidden=!data.length

 const total=data.length+rejected.length
 const coverage=total?'<p>Qatorlar · Baholandi: '+data.length+' / '+total+' · Baholanmagan: '+rejected.length+' · Qamrov: '+pct(data.length/total)+'</p>':''
 const failures=rejected.length?'<details open><summary>Baholanmagan qatorlar (birinchi 100)</summary>'+table(['Qator','Sabab'],rejected.slice(0,100).map(r=>[r.row,r.reason]))+'</details>':''
 if(!data.length){$('#callList').disabled=true;$('#callList').onclick=null;html('#batch',coverage+failures);return}
 const {risk,top,valid,capacity,priorities}=selection(limit)
 $('#reach').textContent=valid?`Tanlandi ${top.length} / ${risk.length} qator · Yuqori xavfli qatorlar qamrovi ${risk.length?pct(top.length/risk.length):'—'} · Tanlangan qatorlarning o‘rtacha xavfi ${top.length?pct(top.reduce((a,x)=>a+x.p,0)/top.length):'—'}`:'1 dan 10 000 gacha butun son kiriting.'
 $('#callList').disabled=!top.length
 $('#callList').onclick=()=>csv('outreach.csv',top.map((row,i)=>({priority:i+1,...row,threshold:limit,outreach_capacity:capacity})))

 html('#batch',coverage+`<div class="grid3">${stat('Baholangan qatorlar',data.length)+stat('Yuqori xavfli qatorlar',risk.length)+stat('Baholangan qatorlar · o‘rtacha ehtimol',pct(data.reduce((a,x)=>a+x.p,0)/data.length))}</div><br>`+m.choices.Contract.map(k=>{let v=data.filter(r=>r.contract===k);return v.length?bar(k+' · '+v.length+' qator',v.reduce((a,x)=>a+x.p,0)/v.length):''}).join('')+'<small>churn.csv: highRisk — xavf chegarasi; outreach_selected — aloqa rejasiga tanlangan; outreach_priority — tartib; outreach_capacity — qatorlar limiti. churn.csv va outreach.csv: row — yozuv tartibi, mijoz ID emas. Baholanmagan qatorlarda yoki limit noto‘g‘ri bo‘lsa tanlov noma’lum.</small>'+table(['Qator','Shartnoma','Ehtimol','Holat','Aloqa rejasi'],data.slice(0,100).map(r=>[r.row,r.contract,pct(r.p),riskLabel(r.p,limit,1,'Yuqori','Past'),!valid?'Noma’lum':priorities.has(r.row)?'Tanlandi · '+priorities.get(r.row):r.p>=limit?'Limitga sig‘madi':'Tanlanmadi']))+failures)
}
f.oninput=render;f.onsubmit=action(render);f.onreset=()=>setTimeout(render)
$('#limit').oninput=()=>{batch();render()}
$('#sample').onclick=()=>csv('telco.csv',sample)
$('#file').onchange=action(async e=>{
 const id=++uploadId
 data=[];rejected=[];batch()
 try {
  const {rows,recordNumbers,rowErrors}=await readCSV(e.target.files[0],10000,{sourceRecords:true,recoverFieldCounts:true,requiredHeaders:[...cats,'tenure','MonthlyCharges']})
  if(id!==uploadId)return
  const result=scoreRows(m,rows,recordNumbers,rowErrors)
  data=result.scored;rejected=result.rejected
  batch();notice('Qatorlar tahlili yakunlandi. Baholandi: '+data.length+'; baholanmagan: '+rejected.length+'.',!!rejected.length)
 } catch(error) {
  if(id===uploadId)notice(error.message,true)
 }
})
$('#save').onclick=()=>{
 const threshold=+$('#limit').value/100
 const {valid,capacity,priorities}=selection(threshold)
 csv('churn.csv',[
  ...data.map(x=>({...x,highRisk:x.p>=threshold,status:'scored',reason:'',threshold,outreach_selected:valid?priorities.has(x.row):null,outreach_priority:valid?priorities.get(x.row)??null:null,outreach_capacity:capacity})),
  ...rejected.map(x=>({row:x.row,contract:'',p:'',highRisk:'',status:'abstained',reason:x.reason,threshold,outreach_selected:null,outreach_priority:null,outreach_capacity:null}))
 ])
}
batch();render()
