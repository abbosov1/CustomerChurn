import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {infer,scoreRows} from './webapp/churn-score.mjs'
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
