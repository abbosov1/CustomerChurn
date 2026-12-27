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
