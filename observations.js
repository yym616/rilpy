'use strict'
// Local, single-message observations. Never append examples to MR-1 history or infer medical status.
const Observations=(()=>{
 const fields={
  hrv:{name:'HRV',unit:'ms',source:'hrv',min:0,max:300},
  pulse:{name:'안정 심박수',unit:'회/분',source:'pulse',min:30,max:120},
  sleep:{name:'수면',unit:'시간',source:'sleep',min:0,max:24}
 }
 const label=/(hrv|심박변이도?|안정\s*(?:시\s*)?심박수?|수면(?:\s*시간)?)/gi
 const round=n=>Math.round(n*100)/100
 function median(values){
  const a=[...values].sort((a,b)=>a-b),i=Math.floor(a.length/2)
  return a.length%2?a[i]:(a[i-1]+a[i])/2
 }
 function summarize(kind,history,today){
  const spec=fields[kind]
  if(!spec||!Array.isArray(history))return null
  const values=history.slice(-28)
  const valid=n=>Number.isFinite(n)&&n>0&&n>=spec.min&&n<=spec.max
  if(!values.every(valid)||!valid(today))return null
  const summary={kind,days:values.length,today,center:null,difference:null,scaled:null}
  if(values.length<14)return Object.freeze(summary)
  const center=median(values),mad=median(values.map(n=>Math.abs(n-center)))
  summary.center=round(center)
  summary.difference=round(today-center)
  summary.scaled=mad===0?null:round(.6745*(today-center)/mad)
  return Object.freeze(summary)
 }
 function parse(raw){
  const s=raw.normalize('NFKC').toLowerCase().trim()
  const labels=[...s.matchAll(label)]
  if(!labels.length||!/\d\s*[,;、]\s*\d/.test(s))return null
  const key=labels[0][0]
  const kind=key.startsWith('수면')?'sleep':key.startsWith('안정')?'pulse':'hrv'
  const {name,unit,source}=fields[kind]
  const invalid={topic:'series',refs:[source],body:'기록을 섞지 않고 한 항목씩 비교해요.',detail:'같은 기기로 같은 조건에서 잰 가상 값만 적어 주세요. 예를 들면 “HRV 48, 50, 49 오늘 46”처럼요.'}
  if(labels.length!==1||/혈당|혈압|약물|임신|운동중|운동\s*후|장치변경|다른\s*기기|품질\s*낮|센서\s*오류|측정\s*실패|누락|결측/.test(s))return invalid
  const body=s.slice(labels[0].index+key.length).trim()
  const suffix={hrv:'(?:ms|밀리초)',pulse:'(?:bpm|회/분|회|번)',sleep:'(?:시간|h)'}[kind]
  const number='\\d{1,3}(?:\\.\\d{1,2})?'
  const pattern=new RegExp('^(?:기록|은|는|가|이|:|=|어제까지|평소|\\s)*('+number+'(?:\\s*[,;、]\\s*'+number+')+)\\s*'+suffix+'?\\s*[,;、]?\\s*오늘(?:은|는|값|이|:|=|\\s)*('+number+')\\s*'+suffix+'?(?:이야|예요|입니다|어때|비교해줘|[?.!\\s])*$')
  const m=body.match(pattern)
  if(!m)return invalid
  const values=m[1].split(/[,;、]/).map(Number)
  const summary=summarize(kind,values,Number(m[2]))
  if(!summary)return invalid
  const {days,today,center,difference}=summary
  if(center==null)return {topic:'series',refs:[source],summary,
   body:'오늘 '+name+' 값은 '+today+unit+'예요. 아직 평소 기준을 만드는 중이에요.',
   detail:'이전 기록이 '+days+'일 있어요. 이 시연은 14일이 쌓이면 비교해요.'}
  const direction=difference===0?'와 같아요.':'보다 '+Math.abs(difference)+unit+(difference>0?' 높아요.':' 낮아요.')
  const ending=kind==='sleep'?direction.replace('높아요','길어요').replace('낮아요','짧아요'):direction
  return {topic:'series',refs:[source],summary,
   body:'오늘 '+name+' 값은 '+today+unit+'로 최근 '+days+'일 중앙값 '+center+unit+ending,
   detail:'입력한 값만 비교했어요. 측정 조건이 달랐다면 같은 기준으로 보기 어려워요.'}
 }
 return Object.freeze({parse,summarize})
})()
if(typeof module!=='undefined')module.exports=Observations
