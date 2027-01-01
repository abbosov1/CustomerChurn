import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {infer,scoreRows,thresholdReference} from './webapp/churn-score.mjs'
const m=JSON.parse(readFileSync(new URL('./webapp/report.json',import.meta.url)))
// Fictional boundary fixture, independent of training and not performance data.
const base={Contract:'Month-to-month',InternetService:'DSL',TechSupport:'No',PaperlessBilling:'Yes',tenure:12,MonthlyCharges:65}
const valid=[
 base,{...base,tenure:' 12 ',MonthlyCharges:'65.00'},
 {...base,tenure:0,MonthlyCharges:18},
 {...base,tenure:72,MonthlyCharges:120,Contract:'Two year'},
 {...base,InternetService:'No',TechSupport:'No internet service',MonthlyCharges:23},
 {...base,InternetService:'Fiber optic',TechSupport:'Yes',Contract:'One year',MonthlyCharges:'88.50'}
]
const invalid=[
 {...base,tenure:'0x10'},{...base,MonthlyCharges:'0x40'},
 {...base,tenure:'1e1'},{...base,tenure:true},{...base,tenure:12.5},
 {...base,tenure:73},{...base,MonthlyCharges:''},{...base,MonthlyCharges:null},
 {...base,MonthlyCharges:'Infinity'},{...base,Contract:'Unknown'},
 {...base,TechSupport:'No internet service'},{...base,MonthlyCharges:120.1}
]
const legacyP=r=>1/(1+Math.exp(-(Object.keys(m.choices).reduce((v,k)=>v+m.terms[k][r[k]],m.offset)+m.beta[0]*r.tenure+m.beta[1]*r.MonthlyCharges)))
test('valid scores are identical to frozen browser formula',()=>{
 for(const r of valid)assert.equal(infer(m,r),legacyP(r))
})
test('strict values abstain; mixed batch retains valid rows, counts and rank',()=>{
 for(const r of invalid)assert.throws(()=>infer(m,r))
 const batch=scoreRows(m,[...valid,...invalid])
 assert.equal(batch.scored.length,6);assert.equal(batch.rejected.length,12)
 assert.deepEqual(batch.rejected.map(r=>r.row),Array.from({length:12},(_,i)=>i+7))
 assert(batch.rejected.every(r=>r.reason && !('p' in r)))
 assert(batch.scored.every((r,i,a)=>i===0||a[i-1].p>=r.p))
 assert.deepEqual(scoreRows(m,invalid).scored,[])
 assert.deepEqual(scoreRows(m,[]),{scored:[],rejected:[]})
})
test('server manifest contains imported scoring module',()=>{
 const meta=JSON.parse(readFileSync(new URL('./web-assets.json',import.meta.url)))
 assert(meta.files.includes('churn-score.mjs'))
})

test('optional threshold diagnostic is not an inference input',()=>{
 const historical={cutoff_pct:60,rows:4,tp:1,fp:1,fn:1,tn:1,flagged:2,precision:.5,recall:.5,f1:.5,flag_rate:.5}
 const oof={...historical,rows:6,tn:3,flag_rate:2/6}
 const thresholds={method:'train_oof_f1',folds:5,selected_pct:40,
   validation:{default:oof,reference:{...oof,cutoff_pct:40}},
   historical_test:{default:historical,reference:{...historical,cutoff_pct:40}}}
 const report={...m,metrics:{records:10,test:4},thresholds}
 assert.equal(thresholdReference({...report,thresholds:undefined}),null)
 assert.equal(thresholdReference(report).selected_pct,40)
 assert.equal(thresholdReference({...report,thresholds:{...thresholds,selected_pct:99}}),null)
 assert.equal(thresholdReference({...report,thresholds:{...thresholds,historical_test:{...thresholds.historical_test,reference:{...historical,cutoff_pct:40,fp:100}}}}),null)
 assert.equal(infer(report,base),infer({...report,thresholds:undefined},base))
 assert(readFileSync(new URL('./webapp/app.js',import.meta.url),'utf8').includes('id="limit" value="60"'))
})

test('shipped aggregate metadata is consistent with the historical sample size',()=>{
 const ref=thresholdReference(m)
 assert(ref)
 assert.equal(ref.selected_pct,33)
 assert.equal(ref.historical_test.default.flagged,191)
 assert.equal(ref.historical_test.reference.flagged,522)
 assert.equal(ref.validation.reference.rows,5634)
 assert.equal(m.calibration.reduce((n,r)=>n+r.count,0),m.metrics.test)
 assert(m.calibration.every(r=>r.count>0&&r.predicted>=r.lower&&r.predicted<=r.lower+.1&&r.observed>=0&&r.observed<=1))
})


// Use the same bundled Papa parser and browser helper as the actual upload.
const bundled={exports:{}}
Function('module','exports',readFileSync(new URL('./webapp/papaparse.min.js',import.meta.url),'utf8'))(bundled,bundled.exports)
const papa=bundled.exports
const toolsURI='data:text/javascript;base64,'+Buffer.from(readFileSync(new URL('./webapp/tools.js',import.meta.url),'utf8')).toString('base64')
const {readCSV,csv}=await import(toolsURI)
globalThis.Papa=papa
const csvFile=input=>({size:Buffer.byteLength(input),text:async()=>input})
const header='Contract,InternetService,TechSupport,PaperlessBilling,tenure,MonthlyCharges,Note'
const low='Two year,DSL,Yes,No,72,25,"fictional\nmultiline"'
const high='Month-to-month,Fiber optic,No,Yes,0,120,fictional'
const bad='Month-to-month,DSL,BAD,Yes,10,60,fictional'
const fixture=[header,low,',,,,,,',' ',high,bad,''].join('\r\n')
test('real CSV upload retains original logical record positions, including blank records',async()=>{
 const legacy=await readCSV(csvFile(fixture))
 const {rows,recordNumbers}=await readCSV(csvFile(fixture),10000,{sourceRecords:true})
 assert.deepEqual(rows,legacy)
 assert.deepEqual(recordNumbers,[1,4,5])
 assert.equal(rows[0].Note,'fictional\nmultiline')
 const before=scoreRows(m,legacy),after=scoreRows(m,rows,recordNumbers)
 assert.deepEqual(before.scored.map(r=>r.row),[2,1])
 assert.deepEqual(after.scored.map(r=>r.row),[4,1])
 assert.deepEqual(after.scored.map(r=>r.p),before.scored.map(r=>r.p))
 assert.equal(after.rejected[0].row,5)
 assert.equal(after.rejected[0].reason,before.rejected[0].reason)
 assert.equal(before.rejected[0].row,3)
 assert.equal(after.scored.filter(r=>r.p>=.6)[0].row,4)
 assert.throws(()=>scoreRows(m,rows,[1,1,2]))
 assert.throws(()=>scoreRows(m,rows,[1,4]))
 assert.throws(()=>scoreRows(m,rows,new Array(rows.length)))
})
test('source numbering handles common CSV variants without changing content or validation',async()=>{
 for(const sep of [',',';','\t']){
  const h=header.replaceAll(',',sep),a=low.replaceAll(',',sep),b=high.replaceAll(',',sep)
  for(const newline of ['\n','\r\n']){
   // Leading blank records before the header do not enter data numbering.
   const f=csvFile('\ufeff'+['',h,a,sep.repeat(6),b,''].join(newline))
   const out=await readCSV(f,10000,{sourceRecords:true})
   assert.deepEqual(out.recordNumbers,[1,3])
   assert.deepEqual(out.rows,await readCSV(f))
   assert.deepEqual(scoreRows(m,out.rows,out.recordNumbers).scored.map(x=>x.row),[3,1])
  }
 }
 for(const input of [header+'\n',header+'\n'+low+'\nwrong,count',header+',Contract\n'+low+',Two year']){
  await assert.rejects(readCSV(csvFile(input),10000,{sourceRecords:true}))
 }
 await assert.rejects(readCSV(csvFile(fixture),2,{sourceRecords:true}))
 const allValid=await readCSV(csvFile([header,low,high].join('\n')),10000,{sourceRecords:true})
 assert.deepEqual(allValid.recordNumbers,[1,2])
 assert.deepEqual(scoreRows(m,allValid.rows,allValid.recordNumbers),scoreRows(m,allValid.rows))
 const supplied=await readCSV(csvFile([header+',row',low+',99',',,,,,,,',high+',1'].join('\n')),10000,{sourceRecords:true})
 assert.deepEqual(supplied.recordNumbers,[1,3]);assert.deepEqual(scoreRows(m,supplied.rows,supplied.recordNumbers).scored.map(r=>r.row),[3,1])
})
test('actual app download handlers retain source numbers on both CSV exports',async()=>{
 const nodes=new Map(),make=()=>({value:'',innerHTML:'',textContent:'',options:[],checkValidity:()=>true,insertAdjacentHTML(){},querySelectorAll:()=>[]})
 const get=s=>{if(!nodes.has(s))nodes.set(s,make());return nodes.get(s)}
 const profile=get('#profile')
 profile.elements=Object.fromEntries(Object.keys(m.choices).map(k=>[k,make()]))
 Object.assign(profile,profile.elements)
 profile.InternetService.value=base.InternetService
 profile.TechSupport.value=base.TechSupport
 get('#limit').value='60';get('#calls').valueAsNumber=20
 let downloads=[],currentBlob,formProfile=base
 const previous={document:globalThis.document,fetch:globalThis.fetch,FormData:globalThis.FormData,create:URL.createObjectURL,revoke:URL.revokeObjectURL}
 try{
  globalThis.document={querySelector:get,createElement:()=>({click(){downloads.push({name:this.download,blob:currentBlob})}})}
  globalThis.fetch=async()=>({ok:true,json:async()=>m})
  globalThis.FormData=class{[Symbol.iterator](){return Object.entries(formProfile)[Symbol.iterator]()}}
  URL.createObjectURL=blob=>{currentBlob=blob;return 'blob:test'};URL.revokeObjectURL=()=>{}
  const scoreURI='data:text/javascript;base64,'+Buffer.from(readFileSync(new URL('./webapp/churn-score.mjs',import.meta.url),'utf8')).toString('base64')
  const app=readFileSync(new URL('./webapp/app.js',import.meta.url),'utf8').replace("'./tools.js'",JSON.stringify(toolsURI)).replace("'./churn-score.mjs'",JSON.stringify(scoreURI))
  const {riskLabel}=await import('data:text/javascript;base64,'+Buffer.from(app).toString('base64'))
  const upload=get('#file')
  await upload.onchange({target:{files:[csvFile(fixture)]},currentTarget:upload,preventDefault(){}})
  assert.match(get('#batch').innerHTML,/<td>4<\/td>/)
  assert.match(get('#batch').innerHTML,/<td>5<\/td>/)
  assert.equal(get('#save').hidden,false);assert.equal(get('#callList').disabled,false)
  get('#save').onclick();get('#callList').onclick()
  const [batch,reach]=await Promise.all(downloads.map(async d=>({name:d.name,rows:papa.parse(await d.blob.text(),{header:true,skipEmptyLines:true}).data})))
  assert.equal(batch.name,'churn.csv');assert.equal(reach.name,'outreach.csv')
  assert.deepEqual(batch.rows.map(r=>r.row),['4','1','5'])
  assert.equal(batch.rows[2].status,'abstained');assert.equal(batch.rows[2].p,'')
  assert.deepEqual(reach.rows.map(r=>r.row),['4'])
  assert.equal(reach.rows[0].priority,'1')
  const columns=['row','contract','p','highRisk','status','reason','threshold','outreach_selected','outreach_priority','outreach_capacity']
 const legacy=r=>Object.fromEntries(Object.entries(r).filter(([k])=>!k.startsWith('outreach_')))
 const fields=r=>[r.outreach_selected,r.outreach_priority,r.outreach_capacity]
 const parse=async blob=>papa.parse(await blob.text(),{header:true,skipEmptyLines:true}).data
 const legacyBytes=async(blob,expected)=>assert.equal(papa.unparse((await parse(blob)).map(legacy),{escapeFormulae:true}),papa.unparse(expected,{escapeFormulae:true}))
 assert.deepEqual(batch.rows.map(fields),[['true','1','20'],['false','','20'],['','','']])
 assert.equal(reach.rows[0].outreach_capacity,'20')
  assert.deepEqual(Object.keys(batch.rows[0]),columns)
  assert(batch.rows.every(r=>r.threshold==='0.6'))
  assert.equal(reach.rows[0].threshold,'0.6')
  assert.deepEqual(Object.keys(reach.rows[0]),['priority','row','contract','p','threshold','outreach_capacity'])

  // Changing the decision threshold must leave model scores intact, but the
  // threshold itself must travel with the resulting flags and abstentions.
  const middle='Month-to-month,DSL,No,Yes,12,65,fictional'
  await upload.onchange({target:{files:[csvFile([header,middle,bad].join('\n'))]},currentTarget:upload,preventDefault(){}})
  const capture=async value=>{
   get('#limit').value=value;get('#limit').oninput()
   get('#save').onclick()
   return papa.parse(await downloads.at(-1).blob.text(),{header:true,skipEmptyLines:true}).data
  }
  const at30=await capture('30'),at60=await capture('60')
  assert.deepEqual(Object.keys(at30[0]),columns)
  assert.deepEqual(Object.keys(at60[0]),columns)
  const scored={row:'1',contract:base.Contract,p:String(infer(m,base)),status:'scored',reason:''}
  assert.equal(infer(m,base),0.4421328365121647)
  assert.deepEqual(legacy(at30[0]),{...scored,highRisk:'true',threshold:'0.3'})
  assert.deepEqual(legacy(at60[0]),{...scored,highRisk:'false',threshold:'0.6'})
  const rejected={row:'2',contract:'',p:'',highRisk:'',status:'abstained',reason:scoreRows(m,[{...base,TechSupport:'BAD'}]).rejected[0].reason}
  assert.deepEqual(legacy(at30[1]),{...rejected,threshold:'0.3'})
  assert.deepEqual(legacy(at60[1]),{...rejected,threshold:'0.6'})

  // All-abstained exports include the same schema and policy snapshot.
  await upload.onchange({target:{files:[csvFile([header,bad].join('\n'))]},currentTarget:upload,preventDefault(){}})
  const abstained=await capture('95')
  assert.deepEqual(Object.keys(abstained[0]),columns)
  assert.deepEqual(abstained.map(legacy),[{...rejected,row:'1',threshold:'0.95'}])
  assert.deepEqual(abstained.map(fields),[['','','']])
  assert.equal(get('#callList').disabled,true)

  // All-valid byte-level control against the original strict parser/scoring path.
  const validText=[header,low,high].join('\r\n')
  const old=await readCSV(csvFile(validText),10000,{sourceRecords:true})
  const oldScored=scoreRows(m,old.rows,old.recordNumbers).scored
  await upload.onchange({target:{files:[csvFile(validText)]},currentTarget:upload,preventDefault(){}})
  get('#limit').value='60';get('#limit').oninput()
  get('#save').onclick();get('#callList').onclick()
  const oldBatch=oldScored.map(x=>({...x,highRisk:x.p>=.6,status:'scored',reason:'',threshold:.6}))
  const oldReach=oldScored.filter(x=>x.p>=.6).map((x,i)=>({priority:i+1,...x,threshold:.6}))
  for(const [blob,expected] of [[downloads.at(-2).blob,oldBatch],[downloads.at(-1).blob,oldReach]])
    await legacyBytes(blob,expected)

  // Actual app mixed-width upload: two valid scores, three abstentions, exact logical rows.
  await upload.onchange({target:{files:[csvFile(mixedWidths)]},currentTarget:upload,preventDefault(){}})
  get('#save').onclick();get('#callList').onclick()
  const mixedBatch=papa.parse(await downloads.at(-2).blob.text(),{header:true}).data
  const mixedReach=papa.parse(await downloads.at(-1).blob.text(),{header:true}).data
  assert.deepEqual(mixedBatch.map(r=>r.row),['4','1','3','5','6'])
  assert.deepEqual(mixedBatch.slice(0,2).map(r=>r.p),oldBatch.map(r=>String(r.p)))
  assert.deepEqual(mixedBatch.slice(2).map(r=>r.status),['abstained','abstained','abstained'])
  assert.deepEqual(mixedBatch.slice(2,4).map(r=>r.reason),['CSV ustunlari yetishmaydi','CSV ustunlari ortiqcha'])
  assert(mixedBatch.slice(2).every(r=>r.p===''&&r.highRisk===''&&fields(r).every(x=>x==='')))
  assert.deepEqual(mixedReach.map(r=>r.row),['4'])
  // Width failures before and after a quoted multiline record retain logical rows.
  await upload.onchange({target:{files:[csvFile([header,short,low,extra].join('\r\n'))]},currentTarget:upload,preventDefault(){}})
  get('#save').onclick()
  const around=papa.parse(await downloads.at(-1).blob.text(),{header:true}).data
  assert.deepEqual(around.map(r=>r.row),['2','1','3'])
  assert.deepEqual(around.map(r=>r.status),['scored','abstained','abstained'])
  assert.equal(around[0].p,String(infer(m,{...base,Contract:'Two year',TechSupport:'Yes',PaperlessBilling:'No',tenure:72,MonthlyCharges:25})))
  // All malformed widths are exportable abstentions, never outreach scores.
  await upload.onchange({target:{files:[csvFile([header,short,extra].join('\n'))]},currentTarget:upload,preventDefault(){}})
  get('#save').onclick()
  const widthsOnly=papa.parse(await downloads.at(-1).blob.text(),{header:true}).data
  assert.deepEqual(widthsOnly.map(r=>r.row),['1','2'])
  assert(widthsOnly.every(r=>r.status==='abstained'&&r.p===''&&r.highRisk===''))
  assert.equal(get('#callList').disabled,true)
  // A structurally broken file must not leave a downloadable stale result.
  await upload.onchange({target:{files:[csvFile(header+'\n'+high+'\n"unclosed')]},currentTarget:upload,preventDefault(){}})
  assert.equal(get('#save').hidden,true);assert.equal(get('#callList').disabled,true)

  // Rounded-display collision: same textual 60%, different raw decisions.
  const closeLow={...base,tenure:1,MonthlyCharges:100.27}
  const closeHigh={...closeLow,MonthlyCharges:100.28}
  assert.equal(infer(m,closeLow),0.5999939791129334)
  assert.equal(infer(m,closeHigh),0.6000126380577165)
  const {pct}=await import(toolsURI)
  for(const value of [infer(m,closeLow),infer(m,closeHigh)])for(const d of [1,2])assert.equal(pct(value,d),'60%')
  for(const d of [1,2]){
   assert.equal(riskLabel(.6,.6,d,'Yuqori','Past'),'Yuqori · 60% chegaraga teng')
   assert.equal(riskLabel(.4,.6,d,'Yuqori','Past'),'Past')
   assert.equal(riskLabel(.8,.6,d,'Yuqori','Past'),'Yuqori')
  }
  assert(readFileSync(new URL('./webapp/app.js',import.meta.url),'utf8').includes("field('Oylik to‘lov · USD','MonthlyCharges',65,18,120,.01)"))
  get('#limit').value='60'
  formProfile=closeLow;profile.oninput()
  assert.match(get('#result').innerHTML,/<strong class="big">60%<\/strong>Tanlangan chegaradan past · 60% chegaradan past/)
  formProfile=closeHigh;profile.oninput()
  assert.match(get('#result').innerHTML,/<strong class="big">60%<\/strong>Yuqori xavf · 60% chegaradan yuqori/)
  const nearText=[header,'Month-to-month,DSL,No,Yes,1,100.27,fixture','Month-to-month,DSL,No,Yes,1,100.28,fixture',low].join('\n')
  await upload.onchange({target:{files:[csvFile(nearText)]},currentTarget:upload,preventDefault(){}})
  const nearScores=scoreRows(m,[closeLow,closeHigh,{...base,Contract:'Two year',TechSupport:'Yes',PaperlessBilling:'No',tenure:72,MonthlyCharges:25}]).scored
  assert.deepEqual(nearScores.map(r=>r.row),[2,1,3])
  assert.match(get('#batch').innerHTML,/<td>2<\/td><td>Month-to-month<\/td><td>60%<\/td><td>Yuqori · 60% chegaradan yuqori<\/td>/)
  assert.match(get('#batch').innerHTML,/<td>1<\/td><td>Month-to-month<\/td><td>60%<\/td><td>Past · 60% chegaradan past<\/td>/)
  assert.match(get('#reach').textContent,/Tanlandi 1 \/ 1/)
  const nearExports=async(limit,capacity)=>{
   get('#calls').valueAsNumber=capacity;get('#calls').oninput()
   get('#limit').value=String(limit*100);get('#limit').oninput()
   const expectedBatch=nearScores.map(x=>({...x,highRisk:x.p>=limit,status:'scored',reason:'',threshold:limit}))
   const expectedReach=nearScores.filter(x=>x.p>=limit).slice(0,capacity).map((x,i)=>({priority:i+1,...x,threshold:limit}))
   get('#save').onclick()
   await legacyBytes(downloads.at(-1).blob,expectedBatch)
   const result=await parse(downloads.at(-1).blob)
   assert.deepEqual(result.map(fields),nearScores.map(x=>[String(expectedReach.some(r=>r.row===x.row)),String(expectedReach.find(r=>r.row===x.row)?.priority??''),String(capacity)]))
   assert.equal(get('#callList').disabled,!expectedReach.length)
   if(expectedReach.length){
    get('#callList').onclick()
    await legacyBytes(downloads.at(-1).blob,expectedReach)
    assert((await parse(downloads.at(-1).blob)).every(r=>r.outreach_capacity===String(capacity)))
   }
  }
  await nearExports(.6,1)
  await nearExports(.59,1);assert.match(get('#reach').textContent,/Tanlandi 1 \/ 2/);assert.doesNotMatch(get('#batch').innerHTML,/chegaradan yuqori|chegaradan past/)
  assert.match(get('#batch').innerHTML,/Limitga sig‘madi/)
  await nearExports(.59,2);assert.match(get('#reach').textContent,/Tanlandi 2 \/ 2/);assert.doesNotMatch(get('#batch').innerHTML,/Limitga sig‘madi/)
  for(const invalid of [NaN,0,1.5,10001]){
   get('#calls').valueAsNumber=invalid;get('#calls').oninput();get('#save').onclick()
   const rows=await parse(downloads.at(-1).blob)
   assert.deepEqual(rows.map(fields),[['','',''],['','',''],['','','']])
   assert.deepEqual(rows.map(r=>r.highRisk),['true','true','false'])
   assert.match(get('#batch').innerHTML,/Noma’lum/);assert.equal(get('#callList').disabled,true)
  }
  await nearExports(.61,2);assert.match(get('#reach').textContent,/Tanlandi 0 \/ 0/);assert.doesNotMatch(get('#batch').innerHTML,/chegaradan yuqori|chegaradan past/)
  await nearExports(.6,2);assert.match(get('#reach').textContent,/Tanlandi 1 \/ 1/)
  await upload.onchange({target:{files:[csvFile(header+'\n"unclosed')]},currentTarget:upload,preventDefault(){}})
  assert.equal(get('#save').hidden,true);assert.equal(get('#callList').disabled,true);assert.doesNotMatch(get('#batch').innerHTML,/chegaradan yuqori|chegaradan past/)

  // The unchanged real CSV writer still protects spreadsheet formulas.
  csv('escape-control.csv',[{...rejected,reason:'=1+1',threshold:.95}])
  const escaped=papa.parse(await downloads.at(-1).blob.text(),{header:true}).data
  assert.equal(escaped[0].reason,"'=1+1")
  assert.equal(escaped[0].threshold,'0.95')
 } finally {
  globalThis.document=previous.document;globalThis.fetch=previous.fetch;globalThis.FormData=previous.FormData
  URL.createObjectURL=previous.create;URL.revokeObjectURL=previous.revoke
 }
})

const recoverOptions={sourceRecords:true,recoverFieldCounts:true,requiredHeaders:[...Object.keys(m.choices),'tenure','MonthlyCharges']}
const short='Month-to-month,DSL,No,Yes,12'
const extra=high+',extra'
const mixedWidths=[header,low,',,,,,,',short,high,extra,bad].join('\r\n')
test('shape errors abstain only their verified logical records; strict default remains unchanged',async()=>{
 await assert.rejects(readCSV(csvFile(mixedWidths)))
 await assert.rejects(readCSV(csvFile(mixedWidths),10000,{sourceRecords:true}))
 const out=await readCSV(csvFile(mixedWidths),10000,recoverOptions)
 assert.deepEqual(out.recordNumbers,[1,3,4,5,6])
 assert.equal(out.rowErrors.length,out.rows.length)
 assert.deepEqual(out.rowErrors,[null,'CSV ustunlari yetishmaydi',null,'CSV ustunlari ortiqcha',null])
 const result=scoreRows(m,out.rows,out.recordNumbers,out.rowErrors)
 assert.deepEqual(result.scored.map(r=>[r.row,r.p]),[[4,infer(m,out.rows[2])],[1,infer(m,out.rows[0])]])
 assert.deepEqual(result.rejected.map(r=>[r.row,r.reason]),[[3,'CSV ustunlari yetishmaydi'],[5,'CSV ustunlari ortiqcha'],[6,scoreRows(m,[out.rows[4]]).rejected[0].reason]])
 assert(result.rejected.every(r=>!('p' in r)))
 for(const input of [header+'\n'+low+'\n"unclosed',header+',Contract\n'+high+',DSL',
   header.replace('MonthlyCharges','Other')+'\n'+high,
   header+',__parsed_extra\n'+high+',literal']){
   await assert.rejects(readCSV(csvFile(input),10000,recoverOptions))
 }
 await assert.rejects(readCSV(csvFile(mixedWidths),4,recoverOptions))
 for(const sep of [',',';','\t']){
  const input=[header,low,short,high,extra].map(x=>x.replaceAll(',',sep)).join('\n')
  const r=await readCSV(csvFile(input),10000,recoverOptions)
  assert.deepEqual(r.recordNumbers,[1,2,3,4])
  assert.deepEqual(r.rowErrors,[null,'CSV ustunlari yetishmaydi',null,'CSV ustunlari ortiqcha'])
 }
})
