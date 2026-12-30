// MR-1 분석 결과를 쉬운 말로 바꾼다. 가상 기록이든 나중에 연결할 센서 기록이든 analyze() 결과를 그대로 넣는다.
// 순서: 결론 → 평소와 다른 점 → 오늘 할 일. 숫자는 계산에 쓴 값만 쓰고 새로 만들지 않는다.
const time=m=>{m=Math.round(m);const h=Math.floor(m/60),r=m%60;return [h?h+'시간':'',r||!h?r+'분':''].filter(Boolean).join(' ')}
const same={sleep:15,rest:2,hrv:5}
const word={sleep:'잠',rest:'안정 심박수',hrv:'심박변이도'}
const value={sleep:time,rest:x=>'1분에 '+Math.round(x)+'번',hrv:x=>Math.round(x)+'ms'}

function read(r){
 const out={}
 for(const k of Object.keys(word)){
  const s=r.signals.find(x=>x.key===k),p=r.partial.find(x=>x.name===s?.name)
  if(!p)continue
  const diff=k==='sleep'?p.today-p.median:Math.round(p.today)-Math.round(p.median)
  out[k]={today:p.today,usual:p.median,diff,way:Math.abs(diff)<same[k]?0:Math.sign(diff)}
 }
 return out
}
const gap=(k,v)=>k==='sleep'?'평소보다 '+time(Math.abs(v.diff))+(v.way<0?' 짧아요':' 길어요'):'평소보다 '+Math.abs(v.diff)+(k==='rest'?'번 ':'ms ')+(v.way<0?(k==='rest'?'적어요':'낮아요'):k==='rest'?'많아요':'높아요')
function fact(k,v){
 const now=k==='sleep'?'어젯밤 '+time(v.today)+' 잤어요.':word[k]+'는 '+value[k](v.today)+'이에요.'
 return now.replace(/번이에요/,'번이에요').replace(/ms이에요/,'ms예요')+' '+(v.way?gap(k,v):'평소와 비슷해요')+'.'
}
// 짧은 답에서는 심박 숫자 대신 뜻을 말한다. 숫자는 이유와 항목별 답에서 보여 준다.
function brief(k,v){
 if(k==='sleep')return fact(k,v)
 if(k==='rest')return '쉴 때 심장이 평소보다 1분에 '+Math.abs(v.diff)+'번 '+(v.way>0?'더':'덜')+' 뛰었어요.'
 return '심박변이도는 평소보다 '+(v.way<0?'낮아요. 몸이 덜 쉬었을 때 이렇게 나올 수 있어요.':'높아요.')
}
// 직전 3일 중 2일 이상 같은 변화가 있었을 때만 말한다
const repeated=r=>r.state.repeat.includes('sleep')?'최근 3일도 대부분 잠이 모자랐어요.':r.state.repeat.length?'최근 3일도 대부분 심박 기록이 비슷했어요.':''
// 점수를 가장 많이 움직인 신호부터 말한다. 부담이 되는 변화가 있으면 그것을 먼저 고른다.
function order(r,v){
 const e=r.basis?.effect||{},bad=k=>k==='rest'?v[k].way>0:v[k].way<0
 return Object.keys(v).filter(k=>v[k].way).sort((a,b)=>bad(b)-bad(a)||(e[a]??0)-(e[b]??0))
}
// 달리기와 운동 답은 쉬기, 가볍게, 평소대로, 보류 네 가지뿐이다. 더 세게 하라는 답은 없다.
function level(r,v){
 const todo=[r.main,r.extra]
 if(todo.includes('휴식')||r.signals.some(s=>s.key==='sleep'&&s.value&&s.value<=300))return 'rest'
 if(r.question)return 'ask'
 if(r.main==='기록 확인'||r.alert)return r.extra?'light':'unknown'
 if(todo.includes('운동 조절')||todo.includes('수면')||r.state.repeat.length)return 'light'
 return r.score===null&&!r.lite||!r.main?'unknown':'usual'
}
const head={combined:'오늘은 몸이 덜 쉰 날이에요.',sleep:'오늘은 잠이 모자란 날이에요.',recovery:'잠은 잤지만 몸이 덜 쉰 날이에요.',single:'오늘은 평소와 조금 다른 점이 있어요.',mixed:'오늘은 기록이 서로 다르게 나왔어요.',stable:'오늘은 평소와 비슷한 날이에요.',check:'오늘 측정값은 다시 확인해야 해요.',partial:'오늘은 기록 일부만 볼 수 있어요.'}
const lack={'미측정':'오늘 기록이 없어요.','미지원':'이 기기로는 잴 수 없어요.','기준 부족':'아직 기록이 모자라요. 14일부터 비교할 수 있어요.','측정 품질 부족':'제대로 측정되지 않았어요.'}
const missing=r=>r.signals.filter(s=>word[s.key]&&s.state!=='사용 가능').map(s=>word[s.key]+(s.key==='sleep'?'은 ':'는 ')+(lack[s.state]||'값을 다시 확인해야 해요.'))
const meaning={
 rest:'안정 심박수는 쉬고 있을 때 심장이 1분 동안 뛰는 횟수예요.',
 hrv:'심박변이도는 심장이 뛰는 간격이 얼마나 달라지는지 보는 값이에요.'
}
function explain(r){
 const v=read(r),top=order(r,v),lv=level(r,v),facts=top.length?[...top.slice(0,2).map(k=>brief(k,v[k])),repeated(r)].filter(Boolean):v.sleep?[fact('sleep',v.sleep)]:[]
 const said=r.reason.includes('피로감이 높다고')||r.reason.includes('긴장감이 높다고')
 const score=r.score!==null?'컨디션은 100점 만점에 '+r.score+'점이에요.':r.lite?'심박변이도 없이 계산한 간이 점수는 '+r.lite.score+'점이에요.':''
 const gaps=r.score===null?missing(r):[]
 const todo=r.question?'기록만으로는 정하기 어려워요. 오늘 평소보다 피곤하신가요?':r.action
 const lines=(...a)=>a.flat().filter(Boolean).join('\n')
 const today=lines([said?'피곤하다고 하셨으니 오늘은 쉬는 게 먼저예요.':head[r.state.code],score].filter(Boolean).join(' '),facts,gaps,todo)
 const act=(run)=>{
  const first={
   rest:'오늘은 '+(run?'달리기를':'운동을')+' 쉬는 게 좋겠어요.',
   light:'오늘은 '+(run?'가볍게만 달려요.':'가볍게만 움직여요.'),
   usual:run?'평소 달리던 만큼만 달려요. 더 늘리지는 마세요.':'평소 하던 만큼만 운동해요. 더 늘리지는 마세요.',
   unknown:run?'기록이 모자라서 달려도 될지 정하기 어려워요.':'기록이 모자라서 운동해도 될지 정하기 어려워요.',
   ask:''}[lv]
  const last={light:'도중에 불편하면 바로 멈추세요.',usual:'도중에 불편하면 바로 멈추세요.',unknown:'몸이 무겁거나 피곤하면 오늘은 쉬어 가세요.',rest:'몸이 나아지면 다시 시작해요.',ask:todo}[lv]
  return lines(first,said?'피곤하다고 하셨어요.':'',facts.slice(0,said?1:3),gaps,last)
 }
 let why
 if(!r.basis)why=lines('점수를 낼 기록이 모자라요.',gaps.length?gaps:'측정값을 다시 확인해 주세요.')
 else{
  const e=r.basis.effect,d=r.score-r.basis.usual,k=Object.keys(e).sort((a,b)=>d<0?e[a]-e[b]:e[b]-e[a])[0]
  const main=Math.abs(d)<3?'오늘 점수는 평소와 비슷해요.':'평소와 같은 날은 '+r.basis.usual+'점이에요. 오늘은 '+word[k]+(k==='sleep'?'이':'가')+' 점수를 가장 많이 '+(d<0?'낮췄어요.':'높였어요.')
  why=lines(main,Object.keys(v).map(k=>'· '+word[k]+' '+value[k](v[k].today)+' (평소 '+value[k](v[k].usual)+')'),v.rest||v.hrv?'심박 기록은 몸이 얼마나 쉬었는지 볼 때 함께 봐요.':'')
 }
 const one=k=>{
  if(!v[k])return lines(meaning[k],missing(r).find(x=>x.startsWith(word[k]))||'오늘 기록이 없어요.')
  const bad=k==='rest'?v[k].way>0:v[k].way<0
  return lines(meaning[k],fact(k,v[k]).replace(word[k]+'는 ','오늘은 '),bad?'몸이 아직 덜 쉰 날에 이렇게 나올 수 있어요. 하루 값만으로 판단하지는 않아요.':'')
 }
 const sleep=v.sleep?lines(v.sleep.way<0?'평소만큼은 못 잤어요.':v.sleep.way>0?'평소보다 더 잤어요.':'평소만큼 잤어요.',fact('sleep',v.sleep),v.sleep.way<0&&[r.main,r.extra].includes('수면')?r.action:''):lines(missing(r).find(x=>x.startsWith('잠'))||'오늘 기록이 없어요.')
 return {level:lv,today,why,run:act(true),move:act(false),sleep,rest:one('rest'),hrv:one('hrv')}
}
module.exports={explain,time}
