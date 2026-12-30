'use strict';
const keys=['sleep','rest','hrv','steps','exercise','pulse','breath','temp','bed','wake'];
const core=keys.slice(0,3),names=['수면 시간','안정 심박수','심박변이도','걸음 수','운동 시간','운동 심박','야간 호흡수','피부 온도','취침','기상'];
const labels=Object.fromEntries(keys.map((k,i)=>[k,names[i]]));
const units={rest:'bpm',hrv:'ms',steps:'걸음',exercise:'분',pulse:'bpm',breath:'회/분',temp:'°C'};
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),num=x=>Number.isFinite(x),round=x=>Math.round(x*10)/10;
const median=a=>{let b=a.filter(num).sort((x,y)=>x-y),n=b.length;return n?(b[n>>1]+b[(n-1)>>1])/2:null};
const mad=(a,m=median(a))=>median(a.filter(num).map(x=>Math.abs(x-m)));
const pad=x=>String(x).padStart(2,'0');
function clock(x){x=(Math.round(x)+1440)%1440;return pad(Math.floor(x/60))+':'+pad(x%60)}
function fmt(k,x){
 if(!num(x))return '미측정';
 if(k==='sleep'){x=Math.round(x);return (Math.floor(x/60)?Math.floor(x/60)+'시간 ':'')+(x%60||!x?x%60+'분':'')}
 if(k==='bed'||k==='wake')return clock(x);
 return round(x).toLocaleString('ko-KR')+' '+units[k]
}

// Split the clock at the largest unobserved gap. Midnight is not a boundary
// for a schedule: 23:55 and 00:05 are ten minutes apart.
const isClock=k=>k==='bed'||k==='wake';
const minuteOfDay=x=>((x%1440)+1440)%1440;
const difference=(k,x,m)=>isClock(k)?minuteOfDay(x-m+720)-720:x-m;
function unwrapClock(row,week){
 const sorted=row.map(minuteOfDay).sort((a,b)=>a-b);
 let start=sorted[0],largest=start+1440-sorted.at(-1);
 for(let i=1;i<sorted.length;i++){
   const gap=sorted[i]-sorted[i-1];
   if(gap>largest){largest=gap;start=sorted[i]}
 }
 const unwrap=v=>start+minuteOfDay(v-start);
 const shift=median(row.map(unwrap))>=1080?1440:0;
 const convert=v=>unwrap(v)-shift;
 return [row.map(convert),week.map(convert)]
}
function stats(hist){
 let out={};
 for(const k of keys){
   let row=hist.slice(-28).map(d=>d[k]).filter(num),week=hist.slice(-7).map(d=>d[k]).filter(num);
   if(isClock(k)&&row.length)[row,week]=unwrapClock(row,week);
   let m=median(row),d=mad(row,m);
   out[k]={m,d,n:row.length,valid:row.length>=14&&d>0,week:median(week),wd:mad(week),wn:week.length}
 }
 return out
}

const margin={sleep:10,rest:1,hrv:3};
// 학습으로 바뀌는 규칙. 처음 값은 사람이 정했고 train_mr1.cjs가 시험을 통과한 값만 바꾼다.
// 5시간 이하 수면, 큰 심박 변화, 측정 오류 거르기는 안전 규칙이라 여기에 넣지 않는다.
const initialRules={version:'초기값',weights:{sleep:.5,hrv:.35,rest:.15},cut:{sleep:30,rest:.75,hrv:.75}};
const ruleLimits={weights:{sleep:[.05,.8],hrv:[.05,.8],rest:[.05,.8]},cut:{sleep:[15,90],rest:[.4,2],hrv:[.4,2]}};
let rules=initialRules;
function setRules(next){
 if(next==null)return rules=initialRules;
 for(const group of ['weights','cut'])for(const [k,[a,b]] of Object.entries(ruleLimits[group])){
   const v=next[group]?.[k];
   if(!num(v)||v<a||v>b)throw Error('규칙 값이 허용 범위를 벗어났습니다. '+group+'.'+k);
 }
 if(Math.abs(core.reduce((s,k)=>s+next.weights[k],0)-1)>1e-9)throw Error('점수 비중의 합은 1이어야 합니다.');
 if(typeof next.version!=='string'||!next.version)throw Error('규칙 버전이 없습니다.');
 return rules={version:next.version,weights:{...next.weights},cut:{...next.cut}}
}
// v0.7 internal trial. One row per calendar day, including gaps. Day 28 is Friday.
const tiers=['매우 낮음','낮음','보통','좋음','매우 좋음'];
const gradeOf=n=>n===null?'산출 보류':tiers[[50,70,85,95].filter(x=>n>=x).length];
// Common daily inputs: minutes, resting bpm, RMSSD ms. Quality is optional [0,1].
// Screening thresholds are simulation parameters, not diagnostic limits.
const vitals=['rest','hrv'], floors={rest:2,hrv:5};
const usable=(d,k)=>num(d[k])&&d[k]>0&&d[k]<={sleep:1440,rest:120,hrv:300}[k]&&
 (k!=='rest'||d.rest>=30)&&
 (d.quality?.[k]===undefined||(num(d.quality[k])&&d.quality[k]>=.5&&d.quality[k]<=1));
function screen(hist,raw){
 const problems={}, notes=[],unknown=[];
 const source=d=>d.sourceId??d.device??null;
 const review=(k,x)=>k==='rest'?x<40||x>100:x<10||x>200;
 function clean(d,now=false){
   const row={...d};
   function reject(k,msg){row[k]=null;if(now)problems[k]=msg}
   for(const k of core){
     if(d[k]==null)continue;
     if(!usable(d,k))reject(k,usable({...d,quality:{}},k)?'측정 품질 부족':'입력 범위 확인');
     else if(k==='hrv'&&d.hrvType!=null&&d.hrvType!=='RMSSD')reject(k,'RMSSD 형식 확인');
     else if(k==='rest'&&d.restType!=null&&d.restType!=='resting')reject(k,'안정 심박 여부 확인');
     else if(d.units?.[k]!==undefined&&d.units[k]!== (k==='sleep'?'min':units[k]))reject(k,'단위 확인');
     else if(vitals.includes(k)&&review(k,d[k])&&d.quality?.[k]===undefined)reject(k,'경계값 · 측정 품질 확인');
     else if(now&&d.quality?.[k]===undefined)unknown.push(k);
   }
   if(num(row.sleep)&&(row.sleep===1440||num(row.exercise)&&row.sleep+row.exercise>1440)){
     reject('sleep','하루 수면·운동 시간 확인');row.exercise=row.pulse=null
   }
   if(row.sleep==null)row.bed=row.wake=null;
   return row
 }
 const rows=hist.slice(-28).map(d=>source(d)===source(raw)?clean(d):{});
 const today=clean(raw,true);
 for(const k of vitals){
   const xs=rows.map(d=>d[k]).filter(num);
   if(xs.length<14)continue;
   const m=median(xs),scale=Math.max(floors[k],mad(xs,m)/.6745);
   const extreme=x=>num(x)&&Math.abs(x-m)>3.5*scale;
   for(const row of rows)if(extreme(row[k]))row[k]=null;
   if(extreme(today[k])){today[k]=null;problems[k]='평소 범위에서 크게 벗어남'}
   else if(num(today[k])&&review(k,today[k]))notes.push(k)
 }
 return {rows,today,problems,notes,unknown}
}
function baseline(hist,k,weekday=4){
 const rows=[],end=hist.length;
 const context=i=>{
   const ex=hist[i-1]?.exercise;
   if(!num(ex))return null;
   return (ex>0?'운동':'휴식')+((weekday+28+i-end)%7>=5?'·주말':'·평일')
 };
 for(let i=Math.max(0,end-28);i<end;i++)if(usable(hist[i],k))
   rows.push({x:hist[i][k],w:2**((i-end)/14),context:context(i)});
 if(rows.length<14)return null;
 const ctx=context(end),subset=ctx?rows.filter(v=>v.context===ctx):[];
 const used=subset.length>=7?subset:rows;
 const sum=used.reduce((s,v)=>s+v.w,0);
 const avg=fn=>used.reduce((s,v)=>s+fn(v.x)*v.w,0)/sum;
 const mean=avg(x=>x),sd=Math.sqrt(avg(x=>(x-mean)**2));
 return {mean,sd:Math.max(k==='rest'?2:5,sd),count:used.length,context:used===rows?'통합':ctx}
}
function composite(hist,t){return calculate(screen(hist,t))}
function calculate({rows:hist,today:t,notes,problems}){
 const nights=hist.slice(-28).filter(d=>usable(d,'sleep')).map(d=>d.sleep);
 const target=nights.length>=14?clamp(median(nights),420,540):null;
 const rest=baseline(hist,'rest',t.weekday),hrv=baseline(hist,'hrv',t.weekday);
 const missing=core.filter(k=>!usable(t,k)||!(k==='sleep'?target:k==='rest'?rest:hrv));
 // Continuous adjustment: no sleep credit at or below five hours or above seven.
 const reliefOf=x=>{const d=Math.max(0,420-x);return 5*clamp(Math.min(d,120-d)/60,0,1)},relief=reliefOf(t.sleep);
 const sleepPoints=x=>clamp(100-(25*Math.max(0,420-x)+10*Math.max(0,target-Math.max(420,x)))/60+reliefOf(x),0,100);
 const sleep=target&&usable(t,'sleep')?sleepPoints(t.sleep):null;
 const offset=(k,b)=>b&&usable(t,k)?(t[k]-b.mean)/b.sd:null;
 const zr=offset('rest',rest),zh=offset('hrv',hrv);
 // Shrink small variations in the score only. Raw z still drives coaching limits.
 const soften=z=>z*(1-(z>0?.25:.5)*Math.max(0,1-Math.abs(z)/2.5));
 const convert=(z,k)=>100/(1+Math.exp(-1.2*(clamp(z,-3,notes.includes(k)?0:2)+.5)));
 const points=(z,k)=>convert(soften(z),k);
 const score=missing.length?null:Math.round(rules.weights.sleep*sleep+rules.weights.hrv*points(zh,'hrv')+rules.weights.rest*points(-zr,'rest'));
 // Provisional coaching limits, independent of the score.
 const shortNight=usable(t,'sleep')&&t.sleep<=300;
 const caution=(num(zr)&&zr>=3+margin.rest/rest.sd)||(num(zh)&&zh<=-3-Math.min(.4,margin.hrv/hrv.sd));
 // Diagnostic only. Keep both the score and action independent of this comparison.
 let review=null;
 if(score!==null){
   const before=Math.round(rules.weights.sleep*Math.max(0,sleep-relief)+rules.weights.hrv*convert(zh,'hrv')+rules.weights.rest*convert(-zr,'rest'));
   if((before<70)!==(score<70)){
     const tests=[
       ['sleep','수면 부족',v=>v<=target-rules.cut.sleep],
       ['rest','안정 심박 상승',v=>(v-rest.mean)/rest.sd>=rules.cut.rest],
       ['hrv','HRV 하락',v=>(v-hrv.mean)/hrv.sd<=-rules.cut.hrv]
     ];
     const signals=[];
     for(const [key,label,test] of tests){
       if(!test(t[key]))continue;
       const prior=hist.slice(-3).map(d=>d[key]).filter(num);
       const repeats=prior.filter(test).length;
       const status=repeats>=2?'반복':prior.length<3?'기록 부족':repeats?'하루 더 관찰됨':'오늘만 관찰됨';
       signals.push({key,label,status,repeats,valid:prior.length})
     }
     const detail=signals.map(v=>v.label+' '+v.status).join(' · ')||'개별 신호 기준 미만';
     review={before,signals,message:'등급 경계 검토 · 보정 전 '+before+'점 → '+score+'점. 직전 3일과 비교한 결과는 다음과 같습니다. '+detail};
   }
 }
 // Lite is a separate experimental estimate. Never fill HRV, bypass a
 // quality rejection or feed a preview back into coaching or Full.
 let lite=null;
 if(missing.length===1&&missing[0]==='hrv'&&t.hrv==null&&
    !Object.keys(problems).length&&!notes.length&&num(zr)&&num(sleep)){
   const paired=hist.filter(d=>usable(d,'sleep')&&usable(d,'rest'));
   const week=hist.slice(-7).filter(d=>usable(d,'sleep')&&usable(d,'rest'));
   if(paired.length>=14&&week.length>=5){
     const usual=median(paired.map(d=>d.sleep));
     const spread=median(week.map(d=>Math.abs(d.sleep-usual)));
     const trend=(median(week.map(d=>d.rest))-rest.mean)/rest.sd;
     const regularity=clamp(100-100*spread/120,0,100);
     const estimate=Math.round(.5*sleep+.30*points(-zr,'rest')+.10*regularity+.10*points(-trend,'rest'));
     // v0.17: require two independent adverse signals relative to prior days.
     const scale=Math.max(30,mad(paired.map(d=>d.sleep),usual)/.6745);
     const deficit=(usual-t.sleep)/scale;
     const pulse=(t.rest-median(paired.map(d=>d.rest)))/rest.sd;
     const recent=week.filter(d=>d.sleep<=usual-scale&&d.rest>=rest.mean+.5*rest.sd).length;
     const burden=Math.min(deficit,pulse);
     const adjustment=burden>=.5?Math.min(5,Math.round(2*burden)+(recent>=2?1:0)):0;
     const adjusted=Math.max(0,estimate-adjustment);
     lite={score:adjusted,grade:gradeOf(adjusted),previousScore:estimate,previousGrade:gradeOf(estimate),adjustment:estimate-adjusted,recent,pairedDays:paired.length,weekDays:week.length,experimental:true}
   }
 }
 // 학습 입력. 오늘 값과 이전 기록만 쓰며 화면에는 보이지 않는다.
 // effect: 평소와 같은 날에 비해 신호마다 점수를 몇 점 올리거나 내렸는지. 이유를 설명할 때 쓴다.
 let basis=null;
 if(score!==null){
   const parts={sleep,hrv:points(zh,'hrv'),rest:points(-zr,'rest')},normal={sleep:sleepPoints(median(nights)),hrv:points(0,'hrv'),rest:points(0,'rest')};
   basis={parts,change:{sleep:target-t.sleep,rest:zr,hrv:-zh},usual:Math.round(core.reduce((s,k)=>s+rules.weights[k]*normal[k],0)),
     effect:Object.fromEntries(core.map(k=>[k,rules.weights[k]*(parts[k]-normal[k])]))}
 }
 return {basis,score,grade:gradeOf(score),missing,target,rest,hrv,zr,zh,shortNight,caution,review,lite}
}
// Interpret the screened morning record independently of the displayed score.
function inferState(checked,calc){
 const {rows,today:t}=checked;
 const {target,zr,zh,shortNight,caution}=calc;
 const tests=[
  ['sleep',num(target)&&num(t.sleep),x=>x<=target-rules.cut.sleep||x<=300],
  ['rest',num(zr),x=>(x-calc.rest.mean)/calc.rest.sd>=rules.cut.rest],
  ['hrv',num(zh),x=>(x-calc.hrv.mean)/calc.hrv.sd<=-rules.cut.hrv]
 ];
 const active=[],repeat=[],missing=[],history={};
 for(const [k,valid,test] of tests){
  if(!valid){missing.push(k);continue}
  const prior=rows.slice(-3).map(r=>r[k]).filter(num);
  const count=prior.filter(test).length;
  history[k]={valid:prior.length,count};
  if(test(t[k])){active.push(k);if(count>=2)repeat.push(k)}
 }
 const deficit=active.includes('sleep'),pulse=active.includes('rest'),low=active.includes('hrv');
 const opposing=(pulse&&zh>=.75)||(low&&zr<=-.75)||(deficit&&zr<=-.75&&zh>=.75);
 const state=(code,label)=>({code,label,active,repeat,missing,history});
 if(Object.keys(checked.problems).length||checked.notes.length)return state('check','측정값 확인 우선');
 if(missing.length)return state('partial','일부 신호만 확인 가능');
 if(opposing&&!shortNight&&!caution)return state('mixed','회복 신호가 엇갈림');
 if(deficit&&(pulse||low))return state('combined','짧은 수면과 심박 변화가 겹침');
 if(deficit)return state('sleep',repeat.includes('sleep')?'짧은 수면 반복':'수면 부족 중심');
 if(pulse&&low)return state('recovery','안정 심박 상승과 HRV 하락이 겹침');
 if(pulse||low)return state('single',pulse?'안정 심박 상승':'HRV 하락');
 return state('stable','뚜렷한 부담 신호 없음')
}
// Estimate morning signals from earlier days and the current sleep duration only.
// Validation uses chronological prefixes. Never train on the morning being scored.
function learnRecovery(hist,t,calc,rawHistory,includeTrialHRV=false){
 if(calc.score===null)return null;
 const valid=d=>core.every(k=>usable(d,k));
 const paired=hist.filter(valid);
 if(paired.length<14)return null;
 const avg=a=>a.reduce((s,v)=>s+v,0)/a.length;
 function predict(rows,sleep,k,b){
  const pairs=rows.filter(valid);
  const center=median(pairs.map(d=>d.sleep));
  const x=v=>clamp((v-center)/60,-2,2);
  const xs=pairs.map(d=>x(d.sleep)),mx=avg(xs);
  const y=d=>clamp(d[k]-b.mean,-2*b.sd,2*b.sd);
  const variance=xs.reduce((s,v)=>s+(v-mx)**2,0);
  const slope=variance<pairs.length/16?0:pairs.reduce((s,d,i)=>s+(xs[i]-mx)*y(d),0)/(variance+24);
  const recent=rows.slice(-3).filter(valid);
  const trend=recent.length>=2 ? .5*avg(recent.map(y)):0;
  const effect=slope*(x(sleep)-mx);
  return {values:[b.mean,b.mean+trend,b.mean+clamp(trend+effect,-b.sd,b.sd)],slope,trend,effect}
 }
 const result={count:paired.length};
 const folds=[];
 rawHistory=rawHistory.slice(-28);
 const source=d=>d.sourceId??d.device??null;
 for(let i=14;i<hist.length;i++){
  if(source(rawHistory[i])!==source(t))continue;
  const weekday=((t.weekday??4)+28+i-hist.length)%7;
  const prefix=screen(rawHistory.slice(0,i),rawHistory[i]);
  if(valid(prefix.today)&&prefix.rows.filter(valid).length>=14)
   folds.push({prior:prefix.rows,day:prefix.today,weekday})
 }
 for(const k of vitals){
  const errors=[0,0,0],deviations=[];let trials=0;
  for(const {prior,day,weekday} of folds){
   const b=baseline(prior,k,weekday);
   const pred=predict(prior,day.sleep,k,b);
   pred.values.forEach((v,j)=>errors[j]+=Math.abs(v-day[k]));
   deviations.push(Math.abs(day[k]-pred.values[0]));
   trials++
  }
  const b=calc[k],p=predict(hist,t.sleep,k,b);
  let best=0;
  // HRV stays at baseline in the product. The comparison script can audit the rejected trial.
  if((k==='rest'||includeTrialHRV)&&trials>=10&&errors[0]>1e-8){
   if(errors[1]<.9*errors[0])best=1;
   if(errors[2]<.9*errors[best])best=2
  }
  // Descriptive historical errors of the fixed reference. No current residual
  // or device readiness label enters the width. Not a confidence interval.
  const width=k==='rest'&&trials>=10?deviations.sort((a,b)=>a-b)[Math.ceil(.8*(trials+1))-1]:null;
  result[k]={method:['baseline','trend','sleep'][best],trials,baseline:b.mean,expected:p.values[best],slope:best===2?p.slope:0,
   ...(k==='rest'?{referenceErrorBpm:width>=.05?width:null}:{}),
   baselineMAE:trials?errors[0]/trials:null,selectedMAE:trials?errors[best]/trials:null}
 }
 const active=vitals.filter(k=>result[k].method!=='baseline');
 result.active=active;
 result.message=active.length?'최근 유효 기록 '+paired.length+'일로 추정한 값과 오늘 측정값을 비교했어요. '+active.map(k=>{
   const p=result[k],unit=k==='rest'?'bpm':'ms';
   return (k==='rest'?'안정 심박':'HRV')+' 예상 '+round(p.expected)+unit+', 측정 '+round(t[k])+unit+' ('+(p.method==='sleep'?'수면과 최근 흐름':'최근 흐름')+')'
 }).join(' / '):'';
 return result
}
function responseModel(events,state,action){
 const rows=events.filter(e=>e.state===state).slice(-28);
 const done=rows.filter(e=>e.action===action&&e.done===true&&typeof e.helpful==='boolean');
 const rate=(a,k)=>a.length>=5?(2+a.filter(e=>e[k]).length)/(4+a.length):null;
 return {count:rows.length,completed:done.length,fatigue:rate(rows.filter(e=>typeof e.tired==='boolean'),'tired'),help:rate(done,'helpful')}
}
function personalDay(hist,t,feedback=[],feel={},skip=false,outcomes=[]){
 const r=evaluate(hist,t,feedback,feel,skip);
 const learned=r.response=responseModel(outcomes,r.state.code,r.main);
 if(r.main&&r.main!=='기록 확인'&&!r.question&&!r.alert){
  if(learned.fatigue>.65&&!feel.fatigue&&!skip)r.reason+=' 비슷한 날 피로가 높았어요. 오늘 컨디션도 확인해 보세요.';
  if(learned.help!==null&&learned.help<.4)r.reason+=' 이전에 이 권고가 잘 맞지 않았어요. 실행하기 어려웠던 점을 확인해 보세요.';
  if(learned.help>.65)r.reason+=' 비슷한 날 이 권고가 도움이 됐다고 기록했어요.'
 }
 const checked=screen(hist,t);
 r.recoveryPattern=learnRecovery(checked.rows,checked.today,r.calc,hist);
 const p=r.recoveryPattern;
 if(p?.message&&r.main!=='기록 확인')r.reason+=' '+p.message;
 return r
}
function evaluate(hist,t,feedback=[],feel={},skip=false,legacy=false,robust=!legacy){
 const checked=screen(hist,t),cleaned=checked.rows;
 t=checked.today;
 const a=stats(cleaned),z={},trend={};
 for(const k of keys){
   const s=a[k];
   // Quantization can collapse MAD to zero. Require repeated variation
   // and keep the original statistics for display. Never inflate the score.
   const minimum=.6745*(k==='sleep'?15:floors[k]);
   if(robust&&core.includes(k)&&s.n>=14&&s.d<minimum&&
      cleaned.filter(d=>num(d[k])&&d[k]!==s.m).length>=3){
     s.rawMAD=s.d;s.d=minimum;s.valid=true
   }
   if(s.valid&&num(t[k])&&(!core.includes(k)||usable(t,k))){
    z[k]=.6745*difference(k,t[k],s.m)/s.d;
    if(s.wn>=5)trend[k]=.6745*difference(k,s.week,s.m)/s.d
   }
 }
 const calc=calculate(checked),{score,grade,missing,shortNight,caution}=calc;
 const state=inferState(checked,calc);
 const outlier=Object.keys(checked.problems);
 const clear=(k,d)=>d*z[k]>.75+.6745*margin[k]/a[k].d;
 const near=(k,d)=>num(z[k])&&d*z[k]>0&&Math.abs(d*z[k]-.75)<=.6745*margin[k]/a[k].d;
 // Only corroborate borderline nights. Never change the score or absolute limits.
 const borderline=near('sleep',-1);
 const repeatedSleep=borderline&&trend.sleep<-.5;
 const pulseSupport=borderline&&clear('rest',1)&&a.sleep.m-t.sleep>30;
 const short=clear('sleep',-1)||repeatedSleep||pulseSupport;
 const strain=clear('rest',1)&&clear('hrv',-1);
 const mixed=short&&clear('rest',-1)&&!clear('hrv',-1);
 const raised=z.rest>.75,lower=z.hrv<-.75;
 const uncertain=mixed||near('sleep',-1)||(!strain&&(raised||lower));
 // Do not treat an absent HRV channel as a normal reading. Use the available history.
 const enoughWeek=num(trend.sleep)&&num(trend.rest)&&(!num(z.hrv)||num(trend.hrv));
 const persistent=(raised&&trend.rest>.75)||(lower&&trend.hrv<-.75);
 const needsAnswer=mixed||!enoughWeek||persistent||clear('rest',1)||(raised&&clear('hrv',-1))||z.hrv<=-2;
 const sleepy=trend.sleep<-.75&&(short||near('sleep',-1));
 const repeated=trend.rest>.75&&trend.hrv<-.75&&z.rest>0&&z.hrv<0;
 const high=feel.fatigue==='높음'||feel.stress==='높음',answered=!!feel.fatigue;
 const load=t.exercise>0&&z.exercise>.75&&z.pulse>.75;
 const irregular=['bed','wake'].some(k=>{
   const s=a[k];
   if(s.wn<5||s.n<14)return false;
   if(s.wd>s.d+20)return true;
   // With four late and three early nights, weekly MAD can be small.
   // Require a stable prior schedule and two departures in each direction.
   if(legacy||s.n-s.wn<14||s.d>30)return false;
   const prior=cleaned.slice(0,-7).map(d=>d[k]).filter(num).map(v=>difference(k,v,s.m));
   const center=median(prior),spread=mad(prior,center);
   if(spread>30)return false;
   const bound=Math.max(60,3*spread);
   const week=cleaned.slice(-7).map(d=>d[k]).filter(num).map(v=>difference(k,v,s.m+center));
   return week.filter(v=>v>bound).length>=2&&week.filter(v=>v< -bound).length>=2
 });
 const check=['temp','breath'].filter(k=>Math.abs(z[k])>=2);
 const reasons=[],pool=new Map();
 const alert=check.includes('breath')?'야간 호흡수 변화가 커요. 측정 상태를 다시 확인해 주세요.':'';
 function add(name,signals){pool.set(name,[...new Set([...(pool.get(name)||[]),...signals])])}
 let route='기록 비교',question=false;
 if(outlier.length||checked.notes.length){
   route='측정값 확인';add('기록 확인',[]);
   reasons.push([...outlier,...checked.notes].map(k=>labels[k]+' · '+(checked.problems[k]||'경계값 확인')).join(' / '))
 }else{
   if(check.includes('temp')){add('기록 확인',check);reasons.push('피부 온도 변화가 커요.')}
   if(repeatedSleep&&!sleepy)reasons.push('최근 7일의 수면 시간도 평소보다 짧아요.');
   if((short||near('sleep',-1))&&t.sleep<a.sleep.m)reasons.push('수면이 평소보다 '+Math.round(a.sleep.m-t.sleep)+'분 짧아요.');
   if(mixed&&!clear('hrv',1))reasons.push('안정 심박수는 평소보다 낮아요.');
   if(mixed&&clear('hrv',1))reasons.push('반면 안정 심박수는 낮고 심박변이도는 높아요.');
   else if(strain)reasons.push('안정 심박수가 오르고 심박변이도는 낮아졌어요.');
   else if(z.rest>.75||z.hrv<-.75)reasons.push(z.rest>.75&&z.hrv<-.75?'안정 심박수는 조금 높고 심박변이도는 낮아요.':z.rest>.75?'안정 심박수가 평소보다 높아요.':'심박변이도가 평소보다 낮아요.');
   if(short&&!mixed)add('수면',['sleep']);
   if(strain)add('운동 조절',['rest','hrv']);
   else if(clear('rest',1)&&short)add('운동 조절',['rest']);
   if(load)add('운동 조절',['exercise','pulse']);
   if(irregular)add('생활 리듬',['bed','wake'].filter(k=>num(z[k])));
   if(uncertain){
     route='최근 7일 확인';
     if(sleepy){add('수면',['sleep']);reasons.push('최근 7일에도 짧은 수면이 이어졌어요.')}
     if(repeated){add('운동 조절',['rest','hrv']);reasons.push('최근 7일에도 같은 심박 변화가 보였어요.')}
   }
   if(shortNight||caution){
     route='강도 제한';pool.delete('생활 리듬');
     if(shortNight){add('수면',['sleep'].filter(k=>num(z[k])));reasons.push('수면 시간이 5시간 이하예요.')}
     if(caution&&!pool.has('수면')&&!pool.has('운동 조절')){
       const affected=[...(calc.zr>=3?['rest']:[]),...(calc.zh<=-3?['hrv']:[])];
       add('운동 조절',affected.filter(k=>num(z[k])));
       if(!strain)reasons.push(affected.map(k=>labels[k]).join('·')+' 변화가 커요.')
     }
   }
   if(high){add('휴식',[]);route='체감 반영';reasons.unshift(feel.fatigue==='높음'?'피로감이 높다고 답했어요.':'긴장감이 높다고 답했어요.')}
   const comparable=num(z.sleep)&&num(z.rest);
   if(!pool.size&&uncertain&&needsAnswer&&comparable){
     if(answered){route='체감 반영';add('유지',[]);reasons.push('피로감이 높지 않다고 답했어요.')}
     else if(!skip){question=true;route='체감 확인'}
     else route='관찰만 표시'
   }
   if(!pool.size&&comparable&&(!uncertain||!needsAnswer)){
     // Only increase activity if the common sleep and resting pulse signals allow it.
     const lowSteps=z.steps<-.75;
     // A single improved night cannot clear the recent trend. Missing HRV cannot
     // rule out strain when the two shared measurements both moved adversely.
     const recentDeficit=legacy?trend.sleep<-.5&&z.sleep<0:trend.sleep<-.5||trend.rest>.75;
     const partialStrain=!legacy&&!num(z.hrv)&&z.sleep<0&&z.rest>0;
     if(!uncertain&&!near('rest',1)&&!recentDeficit&&!partialStrain&&lowSteps&&t.exercise===0)add('산책',['steps']);
     else {
       add('유지',core.filter(k=>num(z[k])));
       if(lowSteps&&t.exercise>0)reasons.push('걸음 수는 적지만 운동을 '+t.exercise+'분 기록했어요.');
       if(uncertain&&Math.abs(trend.rest)<.75&&Math.abs(trend.sleep)<.75)
         reasons.push('최근 7일의 수면과 안정 심박수는 평소 범위예요.');
     }
   }
 }
 // A respiratory alert must never lead to an activity increase or a blank result.
 if(alert&&(!pool.size||pool.has('산책'))){
   pool.clear();add('기록 확인',['breath']);question=false;route='측정값 확인'
 }
 // Confirm fatigue before increasing activity, including on HRV-capable devices.
 if(pool.has('산책')&&feel.fatigue!=='보통'){
   pool.clear();
   if(skip){add('유지',[]);route='산책 보류'}
   else {question=true;route='산책 전 체감 확인'}
 }
 if(alert&&pool.has('기록 확인')&&!reasons.length)reasons.push('확인 전에는 추가 활동을 권하지 않아요.');
 if(!legacy&&pool.has('유지')&&!alert&&!answered&&!skip&&!high&&
    state.repeat.includes('sleep')&&state.code!=='mixed'&&
    t.sleep<=360&&(state.code==='combined'||state.code==='sleep'&&score<70)){
   pool.delete('유지');add('수면',['sleep']);route='반복 수면 부족';
   reasons.push('오늘 수면은 개인 목표보다 '+Math.round(calc.target-t.sleep)+'분 짧아요. 직전 3일 중 '+state.history.sleep.count+'일도 목표보다 '+rules.cut.sleep+'분 이상 짧았어요.')
 }
 if(!legacy&&!alert&&!pool.has('기록 확인')){
   if(state.code==='combined'&&!strain){
     const factors=[state.active.includes('rest')?'안정 심박 상승':'',state.active.includes('hrv')?'HRV 하락':''].filter(Boolean);
     reasons.push('개인 목표보다 짧은 수면과 '+factors.join('·')+'이 함께 나타났어요.')
   }else if(state.code==='recovery'&&!strain){
     reasons.push('수면 시간보다 안정 심박 상승과 HRV 하락이 눈에 띄어요.')
   }else if(state.code==='mixed'&&!answered&&!high&&!skip){
     reasons.push('지표마다 변화 방향이 달라 오늘 느끼는 피로도 함께 살펴보세요.')
   }
 }
 const rank=([name,signals])=>{
   let size=0,persist=0,q=1;
   for(const k of signals){
     size=Math.max(size,Math.min(1,Math.abs(z[k])/3));
     persist=Math.max(persist,cleaned.slice(-3).filter(d=>num(d[k])&&difference(k,d[k],a[k].m)*z[k]>0).length/3);
     q=Math.min(q,a[k].n/28)
   }
   let events=feedback.filter(f=>f.action===name&&num(f.rating));
   const pref=events.length<2?.5:events.reduce((s,f)=>s+f.rating,0)/events.length;
   return [name,30*size+20*persist+20*q+20*(name==='휴식'&&high)+10*pref,q,persist]
 };
 const ranked=[...pool].map(rank).sort((a,b)=>b[1]-a[1]||b[2]-a[2]||b[3]-a[3]);
 let main=ranked[0]?.[0]||null;
 if(pool.has('수면')&&pool.has('운동 조절')&&!caution)main='수면';
 if(pool.has('기록 확인'))main='기록 확인';
 if(high&&!pool.has('기록 확인'))main='휴식';
 // Review a suspect measurement without hiding an independent response or
 // a valid short night. Never infer an action from a rejected measurement.
 let pairedDays=0;
 if(!legacy&&main==='기록 확인'&&vitals.some(k=>checked.problems[k]==='평소 범위에서 크게 벗어남')&&
    !Object.values(checked.problems).some(x=>x!=='평소 범위에서 크게 벗어남')&&
    !(calc.zr<=-1||calc.zh>=1)){
   // Count independent, simultaneous changes, not isolated readings.
   // Compare only with records preceding that three-day window.
   const ref=cleaned.slice(0,-3);
   const b=baseline(ref,'rest'),v=baseline(ref,'hrv');
   if(b&&v)pairedDays=cleaned.slice(-3).filter(d=>usable(d,'rest')&&usable(d,'hrv')&&
     d.rest>=b.mean+b.sd&&d.hrv<=v.mean-v.sd).length
 }
 const reviewAdvice=!legacy&&main==='기록 확인'?(high?'휴식':shortNight?'수면':pairedDays>=2?'운동 조절':null):null;
 const extra=reviewAdvice??(main==='수면'&&pool.has('운동 조절')?'운동 조절':main==='운동 조절'&&pool.has('수면')?'수면':null);
 if(reviewAdvice==='휴식'&&route==='측정값 확인')reasons.push(feel.fatigue==='높음'?'피로감이 높다고 답했어요.':'긴장감이 높다고 답했어요.');
 if(reviewAdvice==='수면'&&!reasons.includes('수면 시간이 5시간 이하예요.'))reasons.push('수면 시간이 5시간 이하예요.');
 if(reviewAdvice==='운동 조절')reasons.push('오늘 값은 제외했어요. 직전 3일 중 '+pairedDays+'일에 안정 심박 상승과 심박변이도 하락이 함께 나타났어요.');
 const walks=feedback.filter(f=>f.action==='산책'&&f.done&&f.time);
 const time=walks.length>=2&&walks.at(-1).time===walks.at(-2).time?walks.at(-1).time:'오늘';
 if(!legacy&&!main&&!question&&!skip){
   for(const k of ['sleep','rest']){
     if(!num(t[k]))reasons.push(labels[k]+' 오늘 기록이 없어요.');
     else if(a[k].n<14)reasons.push(labels[k]+' 비교 기록이 '+a[k].n+'일이에요. 14일부터 비교해요.');
     else if(!a[k].valid)reasons.push(labels[k]+' 기록의 변동 폭이 작아 변화 정도를 판단하기 어려워요.');
   }
 }
 if(load&&!outlier.length&&[main,extra].includes('운동 조절'))reasons.push('운동 시간과 운동 중 평균 심박수가 모두 늘었어요.');
 if(main==='생활 리듬')reasons.push('최근 일주일간 수면 시각이 더 불규칙해졌어요.');
 if(main==='산책')reasons.push('평소보다 '+(a.steps.m-t.steps).toLocaleString('ko-KR')+'걸음 덜 걸었어요.');
 if(!reasons.length&&main==='유지')reasons.push(z.sleep>=.75?'수면 시간이 평소보다 '+Math.round(t.sleep-a.sleep.m)+'분 길어요.':core.every(k=>num(z[k])&&Math.abs(z[k])<.75)?'수면과 회복 지표가 평소와 비슷해요.':'수면 시간과 안정 심박수를 함께 살펴봤어요.');
 if(!reasons.length&&num(z.steps)&&z.steps!==0)reasons.push('걸음 수는 평소보다 '+Math.abs(t.steps-a.steps.m).toLocaleString('ko-KR')+'걸음 '+(z.steps<0?'적어요.':'많아요.'));
 if(!reasons.length)reasons.push(num(z.steps)?'걸음 수가 평소와 같아요.':'사용 가능한 기록이 충분하지 않아요.');
 let action=({'기록 확인':'측정 조건을 다시 확인해 보세요.','수면':'오늘은 조금 일찍 잠자리에 들어보세요.','휴식':'잠시 쉬어 갈 시간을 마련해 보세요.','생활 리듬':'기상 시간을 일정하게 맞춰 보세요.','운동 조절':'오늘은 운동 강도를 낮춰 보세요.','산책':time+' 가볍게 걸어볼까요?','유지':'평소 생활 리듬을 이어가세요.'})[main]||'오늘은 변화만 살펴볼게요.';
 if(main==='유지'&&uncertain&&!answered)action='오늘은 평소 리듬을 유지하며 변화를 지켜보세요.';
 if(reviewAdvice)action=reviewAdvice==='휴식'?'측정 조건을 다시 확인하고 잠시 쉬어 가세요.':
  reviewAdvice==='운동 조절'?'측정 조건을 다시 확인하고 오늘 운동은 가볍게 해보세요.':'측정 조건을 다시 확인하고 충분히 잘 시간을 확보하세요.';
 else if(extra)action=main==='수면'?'일찍 잠자리에 들고 운동은 가볍게 해보세요.':'운동 강도를 낮추고 조금 일찍 주무세요.';
 if(feedback.filter(f=>f.match===false).length>=2&&main==='운동 조절'&&!extra)action='오늘은 운동 강도를 낮춰 보는 건 어떨까요?';
 if(shortNight&&main==='수면'&&!extra)action='오늘은 무리하지 말고 충분히 잘 시간을 확보하세요.';
 if(question)action='오늘 평소보다 피곤하신가요?';
 const why=missing.map(k=>labels[k]+(checked.problems[k]?' 재확인':!num(t[k])?' 미측정':!usable(t,k)?' 재확인':' 기준 부족')).join(' · ');
 return {state,unknown:checked.unknown,calc,score,grade,main,extra,question,action,alert,reason:[alert,...reasons].filter(Boolean).join(' '),why,a,z,trend,route,irregular,ranked}
}
// Device contract: one local calendar day per row, one user and source per batch.
const MR1=(()=>{
 const spec={
  sleep:['sleepDuration',{min:1,s:1/60,h:60,ms:1/60000}],
  rest:['restingHeartRate',{bpm:1}],hrv:['sleepRMSSD',{ms:1,s:1000}],
  steps:['steps',{count:1}],exercise:['exerciseDuration',{min:1,h:60,s:1/60}],
  pulse:['exerciseMeanHR',{bpm:1}],breath:['sleepRespiration',{rpm:1}],
  temp:['skinTemperature',{C:1}],bed:['sleepStart',{minute:1}],wake:['sleepEnd',{minute:1}]
 };
 function check(ok,msg){if(!ok)throw Error(msg)}
 const id=x=>typeof x==='string'&&x.trim().length>0;
 function day(s){
   check(typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s),'날짜는 YYYY-MM-DD로 입력하세요.');
   const ms=Date.parse(s+'T00:00:00Z');
   check(num(ms)&&new Date(ms).toISOString().slice(0,10)===s,'존재하지 않는 날짜입니다.');
   return ms/86400000
 }
 function compile(profile){
   check(id(profile?.source)&&id(profile.date)&&profile.signals&&typeof profile.signals==='object','source, date, signals 설정을 확인하세요.');
   const fields=[],excluded=[],seen=new Set([profile.date]);
   for(const [k,s] of Object.entries(profile.signals)){
     if(!keys.includes(k)){excluded.push('지원하지 않는 신호');continue}
     check(id(s?.field)&&!seen.has(s.field),'필드 이름이 없거나 중복됩니다. '+labels[k]);
     seen.add(s.field);
     const [kind,options]=spec[k];
     if(kind!==s.kind||!Object.hasOwn(options,s.unit)){excluded.push(labels[k]+' 측정 방식 또는 단위 불일치');continue}
     fields.push({k,field:s.field,scale:options[s.unit],quality:s.quality})
   }
   return {fields,excluded}
 }
 function analyze({profile,rows,subject,asOf,feel={},feedback=[],skip=false,outcomes=[]}){
   check(typeof skip==='boolean','건너뛰기 값은 true 또는 false여야 합니다.');
   const {fields,excluded}=compile(profile),end=day(asOf);
   check(id(subject)&&Array.isArray(rows)&&rows.length,'사용자 구분값과 일별 기록이 필요합니다.');
   const sourceId=JSON.stringify([subject,profile.source]);
   const days=Array.from({length:29},(_,i)=>({sourceId,weekday:((end-28+i+3)%7+7)%7,quality:{}}));
   const seen=new Set(),warnings=[];
   for(const r of rows){
     check(r&&typeof r==='object'&&(!Object.hasOwn(r,'subject')||r.subject===subject)&&(!Object.hasOwn(r,'source')||r.source===profile.source),'다른 사용자 또는 기기의 기록이 섞여 있습니다.');
     const date=r[profile.date],i=day(date)-end+28;
     if(i<0||i>28)continue;
     check(!seen.has(i),'중복 날짜 '+date);seen.add(i);
     const d=days[i];
     for(const {k,field,scale,quality} of fields){
       const x=r[field];if(x==null||x==='')continue;
       check(num(x)&&num(x*scale),date+' '+labels[k]+' 값을 숫자로 확인하세요.');
       if(quality!=null){
         const q=r[quality];
         if(!num(q)||q<.5||q>1){
           if(core.includes(k))d.quality[k]=0;
           else {warnings.push(date+' '+labels[k]+' 품질 미달');continue}
         }else d.quality[k]=q
       }
       const v=x*scale;
       if(!core.includes(k)&&((k!=='temp'&&k!=='bed'&&v<0)||(k==='exercise'&&v>1440)||(k==='steps'&&!Number.isSafeInteger(v))||(['breath','pulse'].includes(k)&&v<=0))){
         warnings.push(date+' '+labels[k]+' 범위 확인');continue
       }
       d[k]=v
     }
     if(d.exercise===0) d.pulse=null;
   }
   check(seen.has(28),'분석일 기록이 없습니다. asOf 날짜를 확인하세요.');
   const today=days.pop(),hist=days,checked=screen(hist,today);
   // 화면에서 이미 나눴더라도 여기서 한 번 더 가른다. 사용자, 기기, 날짜가 비었거나 다르면 쓰지 않고, 분석일과 그 뒤의 기록도 쓰지 않는다.
   const when=s=>{try{return day(s)}catch{return null}};
   const own=e=>!!e&&typeof e==='object'&&e.subject===subject&&e.source===profile.source&&when(e.date)!==null&&when(e.date)<end;
   const rated=(Array.isArray(feedback)?feedback:[]).filter(e=>own(e)&&(e.recordedOn==null||when(e.recordedOn)!==null&&when(e.recordedOn)<end));
   const past=new Map();
   for(const e of Array.isArray(outcomes)?outcomes:[]){
    if(!own(e))continue;
    const known=when(e.recordedOn);
    if(end-when(e.date)<=28&&known!==null&&known<end&&e.recordedOn>=e.date)past.set(e.date,e)
   }
   const r=personalDay(hist,today,rated,feel,skip,[...past.values()]);
   const signals=keys.map(k=>({key:k,name:labels[k],value:checked.today[k]??null,
     count:checked.rows.filter(d=>num(d[k])).length,
     state:!fields.some(f=>f.k===k)?'미지원':checked.problems[k]||(!num(checked.today[k])?'미측정':checked.rows.filter(d=>num(d[k])).length<14?'기준 부족':'사용 가능')}));
   const partial=signals.filter(s=>s.state==='사용 가능').map(s=>({name:s.name,today:s.value,median:r.a[s.key].m}));
   let action=r.action,reason=r.reason;
   if(!r.main&&!r.question&&!Object.keys(checked.problems).length){
     action=partial.length?'확인된 항목의 변화만 표시합니다.':'분석할 측정값과 이전 기록을 확인하세요.';
     if(!partial.length)reason='오늘 값과 같은 항목의 과거 기록이 필요합니다.'
   }
   return {date:asOf,rules:rules.version,basis:r.calc.basis,state:r.state,recoveryPattern:r.recoveryPattern,score:r.score,grade:r.grade,main:r.main,extra:r.extra,alert:r.alert,review:r.calc.review,action,reason,question:r.question,why:r.why,
    response:r.response,lite:r.calc.lite,signals,partial,excluded,warnings,qualityUnknown:r.unknown.map(k=>labels[k])}
 }
 return {analyze,compile,setRules,initialRules,ruleLimits}
})();

module.exports=MR1;