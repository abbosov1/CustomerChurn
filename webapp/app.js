import {$,html,table,action,bar,load,readCSV,stat,notice,n,csv,pct,field,select} from './tools.js'
const m=await load('report.json'),labels={Contract:'Shartnoma',InternetService:'Internet turi',TechSupport:'Texnik yordam',PaperlessBilling:'Elektron hisob'},cats=Object.keys(m.choices),nums=['tenure','MonthlyCharges']
html('#work',`<div class="split"><form class="panel stack" id="profile"><div class="between"><h2>Mijoz profili</h2><button class="light sm" type="reset">Tiklash</button></div><div class="fields">${cats.map(k=>select(labels[k],k,m.choices[k])).join('')}${field('Muddat · oy','tenure',12,0,72)}${field('Oylik to‘lov · USD','MonthlyCharges',65,18,120,.01)}</div><button>Baholash →</button><small>Maydonlarni o‘zgartirganda natija avtomatik yangilanadi.</small></form>
<section class="panel stack" id="result"></section></div>
<div class="panel stack"><div class="between"><h2>Mijozlar bo‘yicha tahlil</h2><button id="sample" class="light sm">CSV namunasini yuklash</button></div><small>Namuna jadvaldagi oltita ustundan foydalaning. Ism yoki telefon raqami kerak emas.</small>
<label>CSV · 10 000 qatorgacha<input type="file" id="file" accept=".csv"></label><label>Yuqori xavf chegarasi · <output id="cut"></output><input type="range" id="limit" value="60" min="30" max="95"></label><div id="batch"></div><button id="save" hidden>Natijani CSV saqlash</button></div>`)
if(m.calibration?.length){
 const rows=m.calibration.map(r=>[pct(r.lower)+'–'+pct(r.lower+.1),r.count,pct(r.predicted,2),pct(r.observed,2)])
 $('#work').insertAdjacentHTML('beforeend',`<details><summary>Sinovdagi kalibrlash · ${m.metrics.test} mijoz</summary>
  ${table(['Oraliq','Mijozlar','O‘rtacha prognoz','Haqiqiy ulush'],rows)}
  <small>Jadval test to‘plamiga tegishli. Mijozlar kam bo‘lgan guruhlarda ulush o‘zgaruvchan.</small></details>`)
}
const f=$('#profile')
for(const k of cats)f.elements[k].querySelectorAll('option').forEach(o=>o.defaultSelected=o.value===m.sample[k])
let data=[]
function infer(r){
 for(const k of cats)if(!m.choices[k].includes(r[k]))throw Error(k+' ustunidagi qiymatni tekshiring')
 if((r.InternetService==='No')!==(r.TechSupport==='No internet service'))throw Error('Internet va texnik yordam bir-biriga mos emas')
 if(nums.some(k=>!String(r[k]??'').trim()||!Number.isFinite(+r[k]))||!Number.isInteger(+r.tenure)||+r.tenure<0||+r.tenure>72||+r.MonthlyCharges<18||+r.MonthlyCharges>120)throw Error('Muddat 0–72 oy, oylik to‘lov 18–120 USD bo‘lishi kerak')
 const t=cats.reduce((v,k)=>v+m.terms[k][r[k]],m.offset)+m.beta[0]*r.tenure+m.beta[1]*r.MonthlyCharges
 return 1/(1+Math.exp(-t))
}
function render(){
 const a=f.InternetService.value==='No'
 if(a)f.TechSupport.value='No internet service'
 else if(f.TechSupport.value==='No internet service')f.TechSupport.value='No'
 for(const o of f.TechSupport.options)o.disabled=a!==(o.value==='No internet service')
 if(!f.checkValidity()){html('#result','Qiymatlarni tekshiring.');return}
 const r=Object.fromEntries(new FormData(f)),p=infer(r)
 html('#result',`<div class="stat"><small>Xizmatdan ketish ehtimoli</small><strong class="big">${pct(p,2)}</strong>${p>=+$('#limit').value/100?'Yuqori xavf':'Tanlangan chegaradan past'}</div><h2>Shartnoma ssenariylari</h2><div>${m.choices.Contract.map(v=>bar(v,infer({...r,Contract:v}))).join('')}</div><small>Boshqa parametrlar o‘zgarmaydi.</small>`)
}
const sample=[m.sample,{...m.sample,tenure:62,Contract:'Two year',TechSupport:'Yes',MonthlyCharges:47},{...m.sample,InternetService:'Fiber optic',MonthlyCharges:97}]

$('#batch').insertAdjacentHTML('beforebegin',`<section id="outreach" class="stack" hidden><h2>Aloqa rejasi</h2><label>Qo‘ng‘iroqlar limiti<input type="number" required id="calls" min="1" max="10000" step="1" value="20"></label><p id="reach" role="status"></p><button class="compact" id="callList">Ro‘yxat · CSV</button><small>Ro‘yxat yuqori balli mijozlardan boshlanadi. Aloqa natija berishini alohida tajribada tekshiring.</small></section>`)
$('#calls').oninput=batch

function batch(){
 const limit=+$('#limit').value/100
 $('#cut').textContent=pct(limit);$('#save').hidden=!data.length

 $('#outreach').hidden=!data.length

 if(!data.length){html('#batch','');return}
 const risk=data.filter(x=>x.p>=limit)

 const cap=$('#calls'),valid=cap.checkValidity(),top=valid?risk.slice(0,cap.valueAsNumber):[]
 $('#reach').textContent=valid?`Tanlandi ${top.length} / ${risk.length} · Qamrov ${risk.length?pct(top.length/risk.length):'—'} · Ro‘yxatdagi o‘rtacha xavf ${top.length?pct(top.reduce((a,x)=>a+x.p,0)/top.length):'—'}`:'1 dan 10 000 gacha butun son kiriting.'
 $('#callList').disabled=!top.length
 $('#callList').onclick=()=>csv('outreach.csv',top.map((row,i)=>({priority:i+1,...row,threshold:limit})))

 html('#batch',`<div class="grid3">${stat('Mijozlar',data.length)+stat('Yuqori xavf',risk.length)+stat('O‘rtacha ehtimol',pct(data.reduce((a,x)=>a+x.p,0)/data.length))}</div><br>`+m.choices.Contract.map(k=>{let v=data.filter(r=>r.contract===k);return v.length?bar(k+' · '+v.length+' mijoz',v.reduce((a,x)=>a+x.p,0)/v.length):''}).join('')+table(['Qator','Shartnoma','Ehtimol','Holat'],data.slice(0,100).map(r=>[r.row,r.contract,pct(r.p),r.p>=limit?'Yuqori':'Past'])))
}
f.oninput=render;f.onsubmit=action(render);f.onreset=()=>setTimeout(render)
$('#limit').oninput=()=>{batch();render()}
$('#sample').onclick=()=>csv('telco.csv',sample)
$('#file').onchange=action(async e=>{
 data=[];batch();let rows=await readCSV(e.target.files[0])
 data=rows.map((r,i)=>{try{return {row:i+1,contract:r.Contract,p:infer(r)}}catch(x){throw Error((i+1)+'-qator · '+x.message)}}).sort((a,b)=>b.p-a.p)
 batch();notice('Tahlil yakunlandi.')
})
$('#save').onclick=()=>csv('churn.csv',data.map(x=>({...x,highRisk:x.p>=+$('#limit').value/100})))
batch();render()
