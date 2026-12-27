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
export function scoreRows(m, rows) {
  const scored = [], rejected = []
  rows.forEach((row, i) => {
    try { scored.push({row:i+1,contract:row.Contract,p:infer(m,row)}) }
    catch (error) { rejected.push({row:i+1, reason:error.message}) }
  })
  scored.sort((a,b)=>b.p-a.p || a.row-b.row)
  return {scored,rejected}
}
