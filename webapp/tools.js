export const $=s=>document.querySelector(s),esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])), n=(v,d=2)=>Number(v).toLocaleString('ru-RU',{maximumFractionDigits:d}),pct=(x,d=1)=>n(x*100,d)+'%',html=(id,str)=>$(id).innerHTML=str,stat=(label,v)=>`<div class="stat"><small>${esc(label)}</small><b>${esc(v)}</b></div>`,
 field=(label,key,v,min,max,step=1)=>`<label>${esc(label)}<input required type="number" name="${key}" value="${v}" min="${min}" max="${max}" step="${step}"></label>`,
 select=(label,key,values)=>`<label>${esc(label)}<select name="${key}">${values.map(x=>`<option>${esc(x)}</option>`).join('')}</select></label>`,
 bar=(label,value,suffix=pct(value))=>`<div class="between"><span>${esc(label)}</span><b>${esc(suffix)}</b></div><div class="meter"><i style="width:${100*Math.max(0,Math.min(1,value))}%"></i></div>`,
 table=(titles,rows)=>`<div class="scroll"><table><thead><tr>${titles.map(x=>`<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
export function notice(msg,error=false){let e=$('#notice');e.textContent=msg;e.className=error?'error':''}
export function action(fn){return async function(e){e?.preventDefault();const el=e?.currentTarget;if(el?.tagName==='BUTTON')el.disabled=true;notice('');try{await fn(e)}catch(x){console.warn(x);notice(x.message||String(x),true)}finally{if(el?.tagName==='BUTTON')el.disabled=false}}}
export async function load(f){let r=await fetch(f);if(!r.ok)throw Error(f+' ochilmadi');return r.json()}
export function save(name,text){let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500)}
export function csv(file,arr){save(file,'\ufeff'+Papa.unparse(arr,{escapeFormulae:true}))}
export async function readCSV(f,limit=10000,{sourceRecords=false,recoverFieldCounts=false,requiredHeaders=[]}={}){
 if(!f||f.size>8e6)throw Error('8 MB gacha CSV tanlang')
 const input=await f.text(),p=Papa.parse(input,{header:true,skipEmptyLines:'greedy',transformHeader:s=>s.trim(),delimitersToGuess:[',',';','\t']})
 const invalid=()=>Error('CSV ustunlari va qatorlarini tekshiring. Chegara '+limit+' qator.')
 const recover=recoverFieldCounts&&sourceRecords
 const fields=p.meta.fields||[],width=fields.length
 if(p.meta.renamedHeaders||!p.data.length||p.data.length>limit)throw invalid()
 if(recover&&(new Set(fields).size!==width||fields.some(k=>!k||k==='__parsed_extra'||k==='__proto__'||k==='constructor')||requiredHeaders.some(k=>!fields.includes(k))))throw invalid()
 const errorRows=new Map()
 for(const error of p.errors){
  if(!recover||error.type!=='FieldMismatch'||!['TooFewFields','TooManyFields'].includes(error.code)||!Number.isSafeInteger(error.row)||error.row<0||error.row>=p.data.length||errorRows.has(error.row))throw invalid()
  errorRows.set(error.row,error.code)
 }
 if(!sourceRecords)return p.data
 // Keep the existing validated, compacted data, but recover the source CSV
 // logical record number before empty records were removed. Quoted newlines
 // belong to one record. Use the already detected separator/newline.
 const recordNumbers=[],rowErrors=[]
 let seenHeader=false,record=0,failed=false
 Papa.parse(input,{header:false,skipEmptyLines:false,delimiter:p.meta.delimiter,newline:p.meta.linebreak,
  step(result,parser){
   if(result.errors.length){failed=true;parser.abort();return}
   const nonempty=result.data.join('').trim()!==''
   if(!seenHeader){
    if(nonempty&&recover&&(result.data.length!==width||!result.data.every((v,i)=>v.trim()===fields[i]))){failed=true;parser.abort();return}
    seenHeader=nonempty;return
   }
   record++
   if(nonempty){
    const index=recordNumbers.length,expected=p.data[index],count=result.data.length
    if(!recover){
     if(!expected||count!==width||!result.data.every((value,i)=>value===expected[fields[i]])){failed=true;parser.abort();return}
     recordNumbers.push(record);return
    }
    const code=count<width?'TooFewFields':count>width?'TooManyFields':null
    const matches=expected&&result.data.slice(0,width).every((value,i)=>value===expected[fields[i]])
      &&(count>=width||fields.slice(count).every(k=>expected[k]===undefined))
      &&(count<=width?!('__parsed_extra' in expected):Array.isArray(expected.__parsed_extra)&&expected.__parsed_extra.length===count-width&&result.data.slice(width).every((value,i)=>value===expected.__parsed_extra[i]))
    if(!matches||code!==(errorRows.get(index)||null)){
     failed=true;parser.abort();return
    }
    recordNumbers.push(record)
    rowErrors.push(code==='TooFewFields'?'CSV ustunlari yetishmaydi':code==='TooManyFields'?'CSV ustunlari ortiqcha':null)
   }
  }
 })
 if(failed||!seenHeader||recordNumbers.length!==p.data.length)throw invalid()
 return recover?{rows:p.data,recordNumbers,rowErrors}:{rows:p.data,recordNumbers}
}
export function score(m,x){
 let result=m.base;
 for(const tree of m.trees){let t=tree[0];while(t.length>1)t=tree[x[t[0]]<=t[1]?t[2]:t[3]];result+=t[0]}
 return result
}
export function plot(series,labels=[]){
 const a=series.flatMap(s=>s[1]),lo=Math.min(...a),hi=Math.max(...a),r=hi-lo||1,X=i=>55+624*i/Math.max(1,series[0][1].length-1),Y=v=>205-(v-lo)*182/r;
 return `<svg class="plot" viewBox="0 0 700 244" role="img" aria-label="${esc(series.map(x=>x[0]).join(', '))}">${[0,.25,.5,.75,1].map(t=>`<path d="M55 ${205-t*182}h624" stroke="#dfe7e6"/><text x="48" y="${210-t*182}" text-anchor="end" font-size="13" fill="#456">${n(lo+r*t,0)}</text>`).join('')}${series.map(([title,ys,c])=>`<polyline fill="none" stroke="${c}" stroke-width="3" points="${ys.map((y,i)=>[X(i),Y(y)].join(',')).join(' ')}"/><g fill="${c}">${ys.length>90?'':ys.map((y,i)=>`<circle cx="${X(i)}" cy="${Y(y)}" r="3"><title>${esc(title)} · ${i} · ${n(y)}</title></circle>`).join('')}</g>`).join('')}${labels.map((x,i)=>`<text x="${X(i)}" y="232" text-anchor="middle" fill="#456" font-size="14">${esc(x)}</text>`).join('')}</svg><div class="legend">${series.map(([title,v,c])=>`<span><i style="background:${c}"></i>${esc(title)}</span>`).join('')}</div>`
}
