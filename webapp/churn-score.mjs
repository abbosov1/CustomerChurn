// Strict inference at the browser boundary. Missing or malformed profiles abstain.
function decimal(value, name) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim())) {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  throw Error(name + ' · oddiy o‘nlik son kiriting')
}
export function infer(m, r) {
  for (const k of Object.keys(m.choices))
    if (!m.choices[k].includes(r[k])) throw Error(k + ' ustunidagi qiymatni tekshiring')
  if ((r.InternetService === 'No') !== (r.TechSupport === 'No internet service'))
    throw Error('Internet va texnik yordam bir-biriga mos emas')
  const tenure = decimal(r.tenure, 'tenure'), charges = decimal(r.MonthlyCharges, 'MonthlyCharges')
  if (!Number.isInteger(tenure) || tenure < 0 || tenure > 72 || charges < 18 || charges > 120)
    throw Error('Muddat 0–72 oy, oylik to‘lov 18–120 USD bo‘lishi kerak')
  const t = Object.keys(m.choices).reduce((v,k)=>v+m.terms[k][r[k]],m.offset)
    + m.beta[0]*tenure + m.beta[1]*charges
  if (!Number.isFinite(t)) throw Error('Model qiymatlari yaroqsiz')
  return 1/(1+Math.exp(-t))
}
export function scoreRows(m, rows, recordNumbers=rows.map((_,i)=>i+1), rowErrors=rows.map(()=>null)) {
  if (!Array.isArray(recordNumbers) || recordNumbers.length!==rows.length || !rows.every((_,i)=>Number.isSafeInteger(recordNumbers[i])&&recordNumbers[i]>0&&(!i||recordNumbers[i]>recordNumbers[i-1])))
    throw Error('CSV qator raqamlari mos kelmaydi')
  if (!Array.isArray(rowErrors)||rowErrors.length!==rows.length||!rows.every((_,i)=>rowErrors[i]===null||['CSV ustunlari yetishmaydi','CSV ustunlari ortiqcha'].includes(rowErrors[i])))throw Error('CSV qator xatolari mos kelmaydi')
  const scored = [], rejected = []
  rows.forEach((row, i) => {
    const sourceRow=recordNumbers[i]
    if(rowErrors[i]){rejected.push({row:sourceRow,reason:rowErrors[i]});return}
    try { scored.push({row:sourceRow,contract:row.Contract,p:infer(m,row)}) }
    catch (error) { rejected.push({row:sourceRow, reason:error.message}) }
  })
  scored.sort((a,b)=>b.p-a.p || a.row-b.row)
  return {scored,rejected}
}

// Optional diagnostic; never changes inference or the default operational slider.
export function thresholdReference(m) {
  const t=m.thresholds, selected=t?.selected_pct, testRows=m.metrics?.test, records=m.metrics?.records
  if (t?.method!=='train_oof_f1' || t.folds!==5 || !Number.isInteger(selected) || selected<30 || selected>95 ||
      !Number.isSafeInteger(testRows) || !Number.isSafeInteger(records) || testRows<=0 || records<=testRows) return null
  function valid(r,cutoff,rows) {
    if (!r || r.cutoff_pct!==cutoff || r.rows!==rows) return false
    const counts=[r.tp,r.fp,r.fn,r.tn]
    if (!counts.every(v=>Number.isSafeInteger(v)&&v>=0) || counts.reduce((a,b)=>a+b,0)!==rows || r.flagged!==r.tp+r.fp) return false
    const ratios=[r.flagged?r.tp/r.flagged:0,r.tp+r.fn?r.tp/(r.tp+r.fn):0,
      2*r.tp+r.fp+r.fn?2*r.tp/(2*r.tp+r.fp+r.fn):0,r.flagged/rows]
    return [r.precision,r.recall,r.f1,r.flag_rate].every((p,i)=>Number.isFinite(p)&&Math.abs(p-ratios[i])<1e-10)
  }
  for(const [partition,rows] of [[t.validation,records-testRows],[t.historical_test,testRows]])
    if (!valid(partition?.default,60,rows) || !valid(partition?.reference,selected,rows)) return null
  return t
}
