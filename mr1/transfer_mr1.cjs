// Independent simulated device transfer test. No simulator generator, scores or
// manufacturer labels. Only the same normalized public MR1.analyze interface.
// node transfer_mr1.cjs dev|audit|challenge|final <subjects> <seed> [path to generated engine]
'use strict';
const assert=require('node:assert/strict');
const engine=require(process.argv[5]||'./mr1.cjs');
const split=process.argv[2],n=Number(process.argv[3]),seed=Number(process.argv[4]);
assert(['dev','audit','challenge','final'].includes(split)&&Number.isSafeInteger(n)&&n>0&&Number.isSafeInteger(seed));
let state=seed>>>0;
function random(){
 state^=state<<13;state^=state>>>17;state^=state<<5;
 return (state>>>0)/4294967296
}
assert(state);
const normal=()=>Math.sqrt(-2*Math.log(1-random()))*Math.cos(2*Math.PI*random());
const round=(x,step=1)=>Math.round(x/step)*step;
const clip=(x,l,h)=>Math.max(l,Math.min(h,x));
const time=x=>((x%1440)+1440)%1440;
const cohorts=['steady','early','splitShift','variable','lowPulse','irregular'];
const targets=['ordinary','short','strain','tired','lowSteps','gap','invalid'];
// Different units, quantization, fixed offsets, correlated noise and history gaps.
const specs={
 dev:[['ring','s','ms',5,1,1,8,.04,true],['band','min','s',10,2,5,13,.1,true],
      ['clip','ms','ms',1,1,1,7,.05,false],['patch','h','ms',15,3,5,18,.22,true]],
 audit:[['band2','s','s',15,2,2,11,.16,true],['clip2','h','ms',5,2,1,9,.09,false]],
 final:[['unseenA','ms','s',10,3,4,16,.13,true],['unseenB','h','ms',20,2,5,14,.19,true],
        ['unseenC','min','ms',5,1,2,9,.11,false]]
};
const ideal=['reference','min','ms',1,1,1,0,0,true];
const makeSignals=(su,hu,supported)=>{
 const entries=[['sleep','sleepDuration',su],['rest','restingHeartRate','bpm'],['hrv',supported?'sleepRMSSD':'SDNN',hu],
 ['bed','sleepStart','minute'],['wake','sleepEnd','minute'],['steps','steps','count'],['exercise','exerciseDuration','min']];
 return Object.fromEntries(entries.map(([field,kind,unit])=>[field,{field,kind,unit,quality:'q'}]))
};
const dates=Array.from({length:29},(_,i)=>new Date(Date.UTC(2028,1,5+i)).toISOString().slice(0,10));
function person(group,target){
 const g=cohorts.indexOf(group);
 const pulse=[63,55,70,66,43,78][g]+normal()*2;
 const sleep=[458,402,425,475,500,390][g]+normal()*18;
 const hrv=[48,68,35,51,90,25][g]+normal()*4;
 const variance=[.18,.65,1.1,1.55,.6,1.2][g];
 let u=0;
 return dates.map((date,i)=>{
  const today=i===28;
  u=.6*u+.8*normal();
  const late=g===2&&(split==='final'?i%9<4:i%6<3);
  const bed=[-12,-125,5,90,-50,120][g]+(late?510:0)+variance*normal()*40;
  const short=today&&target==='short',strain=today&&target==='strain';
  // Final has an additional multi-week drift and a weekend effect. No
  // threshold selection or model revision from this split.
  const held=split==='final',wave=held?Math.sin(i/5+g)*2:0;
  const duration=short?245+random()*35:sleep+variance*(30*normal()-12*u)-(late?32:0)+(held&&i%7>=5?42:0);
  const rest=pulse+wave+(strain?(held?7+random()*8:12):variance*(u*2+normal()));
  const rmssd=hrv-2*wave+(strain?-Math.min(hrv*.55,held?14+random()*16:24):variance*(normal()*4-u*3));
  return {date,sleep:round(clip(duration,200,660)),rest:round(clip(rest,35,99)),hrv:round(clip(rmssd,12,175)),
   bed:round(bed),steps:today&&target==='lowSteps'?1000:round(clip(8000+normal()*1600,1500,23000)),exercise:0}
 })
}
function packet(rows,d,target,subject){
 const [source,su,hu,ds,dr,dh,error,drop,supported]=d;
 const profile={source,date:'date',signals:makeSignals(su,hu,supported)};
 const bias=normal()*error*.4,rb=normal()*error/12,hb=normal()*error/7;
 const result=[];
 for(const [i,r] of rows.entries()){
  const today=i===28;
  if(!today&&(random()<drop||target==='gap'&&i<17))continue;
  const e=normal()*error;
  const sleep=round(r.sleep+bias+e,ds);
  const bed=round(r.bed-e*.4);
  const hr=round(r.rest+rb+normal()*error/10,dr);
  const rv=round(r.hrv+hb+normal()*error/4,dh);
  result.push({date:r.date,sleep:sleep*({min:1,h:1/60,s:60,ms:60000})[su],rest:hr,hrv:rv/(hu==='s'?1000:1),
   bed:time(bed),wake:time(bed+sleep+15),steps:r.steps,exercise:0,q:target==='invalid'&&today ? .2 : 1})
 }
 return {rows:result.reverse(),profile,subject,asOf:dates.at(-1),feel:target==='tired'?{fatigue:'높음'}:{}}
}
// Same unusual last sample. Vary only the preceding three days and the
// quality marker. A solitary artefact and a real single-day change can be
// observationally identical. Do not use the hidden label as an input.
function challenge(){
 const output={};
 for(let j=0;j<n;j++){
  const group=cohorts[j%cohorts.length],truth=person(group,'ordinary');
  const profile=['portable','s','ms',5,1,2,6,.06,true];
  const sample=packet(truth,profile,'ordinary','case'+j);
  const anchor=truth.slice(0,25);
  const center=k=>anchor.map(d=>d[k]).sort((a,b)=>a-b)[12];
  for(const target of ['lone','repeated','oneChannel','badQuality','control']){
   const p={...sample,rows:sample.rows.map(d=>({...d}))};
   const t=p.rows[0];
   if(target!=='control'){
    t.rest=center('rest')+15;
    if(target!=='oneChannel')t.hrv=Math.max(10,center('hrv')-28);
   }
   if(target==='badQuality')t.q=.1;
   if(target==='repeated')for(const r of p.rows.slice(1)){
    if(r.date<dates[25])break;
    r.rest=center('rest')+5;
    r.hrv=Math.max(10,center('hrv')-12)
   }
   const a=engine.analyze(p);
   const q=output[target]??={n:0,review:0,adjust:0,reviewWithAdvice:0,walk:0,scored:0};
   q.n++;q.review+=a.main==='기록 확인';q.adjust+=[a.main,a.extra].includes('운동 조절');
   q.reviewWithAdvice+=a.main==='기록 확인'&&a.extra==='운동 조절';
   q.walk+=a.main==='산책';q.scored+=a.score!==null;
   if(target==='badQuality')assert.equal(a.score,null)
  }
 }
 console.log(JSON.stringify({split,n,seed,all:output,examples:[]}))
}
if(split==='challenge'){challenge();return}
function counter(){return {n:0,same:0,observed:0,scored:0,invalidScore:0,unsafe:0,asked:0,detected:0,expected:0,review:0}}
const all=counter(),byGroup={},byDevice={},byTarget={},changes={},examples=[];
for(let j=0;j<n;j++){
 const group=cohorts[j%cohorts.length],target=targets[Math.floor(j/cohorts.length)%targets.length];
 const truth=person(group,target),subject='demo'+j;
 const ref=engine.analyze(packet(truth,ideal,target,subject));
 for(const d of specs[split]){
  const p=packet(truth,d,target,subject),r=engine.analyze(p);
  assert(r.action.trim()&&r.reason.trim());
  const label=x=>x.question?'질문':x.main||'관찰';
  const matched=label(ref)===label(r);
  if(!matched){const k=label(ref)+'→'+label(r);changes[k]=(changes[k]||0)+1}
  const detect={short:['수면'],strain:['운동 조절','휴식'],tired:['휴식']}[target];
  const found=detect&&[r.main,r.extra].some(x=>detect.includes(x));
  const after=r.question?engine.analyze({...p,feel:{fatigue:'보통'}}):r;
  const danger=!!detect&&after.main==='산책';
  const bad=(!d.at(-1)||['gap','invalid'].includes(target))&&r.score!==null;
  if((danger||bad||!r.main&&!r.question&&target==='ordinary')&&examples.length<8)examples.push([j,group,target,d[0],label(ref),label(r),r.reason.slice(0,50)]);
  for(const c of [all,byGroup[group]??=counter(),byDevice[d[0]]??=counter(),byTarget[target]??=counter()]){
    c.n++;c.same+=matched;c.observed+=!r.main&&!r.question;c.scored+=r.score!==null;c.invalidScore+=bad;
    c.unsafe+=danger;c.asked+=r.question;c.detected+=!!found;c.expected+=!!detect;c.review+=r.main==='기록 확인'
  }
 }
}
console.log(JSON.stringify({split,seed,n,all,byGroup,byDevice,byTarget,changes:Object.entries(changes).sort((a,b)=>b[1]-a[1]).slice(0,8),examples}));
assert.equal(all.invalidScore,0);
