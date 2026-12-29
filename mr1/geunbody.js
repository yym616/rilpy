'use strict';
// This module is intentionally independent of the wearable score and model output.
const Geunbody=(()=>{
 const base='https://www.nhsinform.scot/illnesses-and-conditions/muscle-bone-and-joints/neck-and-back-problems-and-conditions/';
 const sources={exercise:base+'exercises-for-neck-problems',screen:base+'mechanical-neck-pain/'};
 const moves={
  tilt:{name:'목 옆 기울이기',cue:'어깨 쪽으로 귀를 천천히 기울이세요',description:'정면을 보고 한쪽 귀를 어깨 쪽으로 편한 만큼만 기울여요.'},
  turn:{name:'고개 좌우 돌리기',cue:'천천히 고개를 돌리세요',description:'정면에서 시작해 고개를 한쪽으로 편한 만큼만 천천히 돌려요.'}
 };
 const checks=[
 ['urgent','심한 두통, 새로 생기거나 심해진 팔·다리 저림이나 힘 빠짐, 손이 둔해짐, 걷거나 균형 잡기 어려움, 배뇨·배변 변화가 있나요?'],
 ['injury','최근 사고나 낙상, 목에 받은 충격이 있나요?'],
 ['ill','어지럼, 시야 변화, 발열이나 몸살, 팔로 뻗치는 통증 또는 심하거나 악화되는 통증이 있나요?'],
 ['history','목 질환 진단을 받았거나 최근 목 수술을 했거나 운동 제한을 안내받았나요?'],
 ['mild','지금은 가벼운 목 뻐근함만 있고 편하게 앉아 움직일 수 있나요?']
 ];
 const urgent='운동을 시작하지 마세요. 지금 바로 의료진의 긴급 평가를 받으세요. 갑작스럽거나 심한 증상, 큰 외상, 마비가 있으면 119에 연락하세요.';
 const hold='이번 운동은 보류하세요. 증상과 운동 가능 여부를 의료진에게 먼저 확인하세요. 새로 생기거나 악화된 저림·근력 저하, 심한 두통, 균형 이상이나 외상이 있다면 즉시 진료받으세요.';
 const stop='통증이 커지거나 어지럼, 저림, 새 증상이 생기면 즉시 중단하세요.';
 function assess({question='',answers={},choice}={}){
  const q=typeof question==='string'?question.normalize('NFKC').replace(/\s/g,''):'';
  const a=answers&&typeof answers==='object'?answers:{};
  // Text can veto a session; it cannot clear a screening item.
  if(a.urgent==='yes'||a.injury==='yes'||/두통|마비|저리|저림|저려|저린|힘이?빠|힘이?없|감각이?없|휘청|균형|보행|못걷|배뇨|배변|대소변|교통사고|다쳤|다친|낙상|넘어|부딪|충돌|추락|흉통|숨이?차/.test(q))
   return {status:'urgent',message:a.urgent==='yes'||a.injury==='yes'?urgent:'문장에 주의할 표현이 있어 운동을 보류합니다. 증상이 실제로 있다면 다음 안내를 따르세요. '+urgent};
  if(a.ill==='yes'||a.history==='yes'||a.mild==='no'||/수술|디스크|어지|어질|현기|시야|발열|열이나|몸살|찌릿|뻗치|통증|아파|아프|심한|심해|너무|악화|움직일수없/.test(q))
   return {status:'hold',message:hold};
  if(!/목/.test(q)||/손목|발목|목구멍|목감기|목소리|목이칼칼|목이부|목에뭐|목을삼|인후|허리|무릎|어깨|목표|목록/.test(q)||!/뻐근|뻣뻣|결려|결림|스트레칭|풀어|풀기/.test(q))
   return {status:'outside',message:'이 시험은 가벼운 목 뻐근함만 다룹니다. 다른 부위나 원인 진단은 지원하지 않아요.'};
  if(checks.some(([key])=>a[key]==='unsure'))return {status:'hold',message:hold};
  const pending=checks.filter(([key])=>a[key]!== (key==='mild'?'yes':'no'));
  if(pending.length)return {status:'screen',message:'목 운동을 안내하기 전에 지금 상태를 확인할게요.',pending};
  const id=choice==='turn'||(choice!=='tilt'&&/좌우|돌리|돌려|회전/.test(q))?'turn':'tilt';
  const m=moves[id];
  return {status:'ready',id,name:m.name,message:m.description+' 2초 뒤 정면으로 돌아와요. 좌우 한 쌍씩 2회입니다.',holdSeconds:2,pairs:2,stop,source:sources.exercise};
 }
 // Trusted UI owns question, answers, timing and consent. Model selects a topic only.
 const tool={name:'mr1_neck_info',description:'현재 문진 상태에서 허용된 목 코칭 안내 한 개를 조회합니다. 실행 권한은 없습니다.',
 parameters:{type:'object',properties:{topic:{type:'string',enum:['guide','why','stop']}},required:['topic'],additionalProperties:false}};
 function query(session,args){
  if(!args||Object.keys(args).length!==1||!Object.hasOwn(args,'topic')||!tool.parameters.properties.topic.enum.includes(args.topic))throw Error('허용되지 않은 요청');
  const r=assess(session);
  if(args.topic==='stop')return {status:'stop',message:stop+' '+urgent,source:sources.screen};
  if(r.status!=='ready')return {status:r.status,message:r.message,question:r.pending?.[0]?.[1],source:sources.screen};
  return {...r,message:args.topic==='why'?'가벼운 목 뻐근함에 대해 문진을 마쳤고 NHS의 목 운동 예시에 포함된 동작입니다. 원인을 진단하거나 최적 동작을 판정한 결과는 아닙니다.':r.message};
 }
 function sequence(session){
  const r=assess(session);
  if(r.status!=='ready')return [];
  const list=[{label:'정면을 보고 편하게 앉으세요',seconds:5,voice:'편하게 앉으세요. 불편하면 바로 멈추세요.'}];
  for(let i=1;i<=r.pairs;i++)for(const side of ['왼쪽','오른쪽']){
   const title=i+' / '+r.pairs+'회 · '+side;
   const cue=side+'으로 '+moves[r.id].cue;
   list.push({title,label:cue,seconds:5,voice:cue},{title,label:'편한 범위에서 유지',seconds:r.holdSeconds,voice:'둘',count:true},{title,label:'천천히 정면으로 돌아오세요',seconds:5,voice:'천천히 정면으로 돌아오세요'});
  }
  return list;
 }
 return {assess,checks,moves,sources,sequence,tool,query,stop,urgent};
})();
if(typeof module!=='undefined')module.exports=Geunbody;
