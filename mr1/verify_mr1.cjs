// Run with node verify_mr1.cjs. No third-party packages or network.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const source=fs.readFileSync(path.join(__dirname,'MR1_simulation.html'),'utf8').split('<script id="model">')[1].split('</script>')[0];
const {keys,core,devices,profiles,assignments,seeds,session,scenario,evaluate,rng,stats,startingMode,compareCoaching,gradeOf,composite}=Function(source+'\nreturn {keys,core,devices,profiles,assignments,seeds,session,scenario,evaluate,rng,stats,startingMode,compareCoaching,gradeOf,composite}')();
const engineSource=["'use strict';",source.slice(source.indexOf('const keys='),source.indexOf('function rng(')),source.slice(source.indexOf('// Split the clock'),source.indexOf('function example(')),source.slice(source.indexOf('const margin='),source.indexOf('// Only documented')), 'module.exports=MR1;'].join('\n');
const enginePath=path.join(__dirname,'mr1.cjs');
if(process.argv.includes('--build'))fs.writeFileSync(enginePath,engineSource);
assert.equal(fs.readFileSync(enginePath,'utf8').replaceAll('\r\n','\n'),engineSource.replaceAll('\r\n','\n'));
const engine=require('./mr1.cjs');
const personalDay=Function(source+';return personalDay')();
const history14=Array.from({length:28},(_,i)=>({rest:60+(i%2?2:-2),hrv:50,sleep:420+(i%2?-90:90)}));
const morning={rest:60,hrv:50,sleep:360};
const learn=(h,t=morning)=>personalDay(h,t).recoveryPattern;
const trained=learn(history14);
assert.equal(trained.rest.method,'sleep');
assert(trained.rest.referenceErrorBpm>0);
assert.equal(learn(history14.slice(0,23)).rest.referenceErrorBpm,null);
assert.equal(learn(history14.map(d=>({...d,rest:60}))).rest.referenceErrorBpm,null);
assert(trained.rest.selectedMAE<trained.rest.baselineMAE*.9);
assert.equal(trained.hrv.method,'baseline');
assert.deepEqual(learn(history14,{...morning,rest:63,hrv:48}).rest,trained.rest);
assert(learn(history14,{...morning,sleep:510}).rest.expected<trained.rest.expected);
assert.equal(learn(history14.slice(0,23)).rest.method,'baseline');
assert.equal(learn(history14,{...morning,hrv:null}),null);
assert.equal(learn(history14.map(d=>({...d,sourceId:'other'}))),null);
assert.equal(learn(history14.map((d,i)=>({...d,sleep:420,rest:55+Math.floor(i/4)}))).rest.method,'trend');
console.log('v0.14 recovery pattern, source isolation, history and target independence passed');
const payload={subject:'U',asOf:'2026-12-28',profile:{source:'band-A',date:'date',signals:{
 sleep:{field:'seconds',kind:'sleepDuration',unit:'s'},rest:{field:'hr',kind:'restingHeartRate',unit:'bpm'},
 hrv:{field:'v',kind:'sleepRMSSD',unit:'s'},steps:{field:'count',kind:'steps',unit:'count'}
}},rows:Array.from({length:28},(_,i)=>({date:'2026-12-'+String(i+1).padStart(2,'0'),seconds:28800,hr:60,v:.05,count:4100}))};
const run=change=>{const a=structuredClone(payload);change(a);return engine.analyze(a)};
assert.equal(engine.analyze(payload).score,82);
{
 const a=engine.analyze(payload);
 const events=payload.rows.slice(0,5).map(({date})=>({subject:payload.subject,source:payload.profile.source,date,recordedOn:date,state:a.state.code,action:a.main,done:true,tired:true,helpful:false}));
 const test=outcomes=>engine.analyze({...payload,outcomes}).response;
 assert.equal(test(events).fatigue,7/9);
 assert.equal(test(events.slice(1)).fatigue,null);
 assert.equal(test(events.concat(events)).count,5);
 for(const patch of [{source:'other'},{subject:'other'},{recordedOn:payload.asOf},{state:'other'}])assert.equal(test(events.map(e=>({...e,...patch}))).count,0);
 assert.equal(test(events.map(e=>({...e,done:false}))).help,null)
}
// 다른 사람, 다른 기기, 분석일과 그 뒤, 주인 없는 평점과 실행 결과는 넣어도 결과가 완전히 같아야 한다
{
 const target=process.env.MR1_ENGINE?require(process.env.MR1_ENGINE):engine,json=x=>JSON.stringify(x);
 const own={subject:payload.subject,source:payload.profile.source},names=['휴식','산책','수면','운동 조절','유지','기록 확인'];
 const strangers={'다른 사용자':{subject:'V'},'다른 기기':{source:'band-B'},'분석일 당일':{date:payload.asOf},'분석일 뒤':{date:'2026-12-29'},'사용자 없음':{subject:undefined},'기기 없음':{source:null},'날짜 없음':{date:''},'없는 날짜':{date:'2026-02-31'},'당일에 적은 지난 평점':{recordedOn:payload.asOf}};
 let runs=0,changed=0,used=0;const kinds=new Set();
 for(const minutes of [280,330,400,440,480,540])for(const hr of [54,58,60,64,68,74])for(const v of [.03,.04,.05,.06,null])for(const count of [1500,4100])for(const feel of [{},{fatigue:'높음'}]){
  const input=structuredClone(payload);input.feel=feel;input.rows.forEach((d,i)=>{d.hr+=[0,1,-1,2,0,-2,1][i%7];d.v+=[0,.002,-.002][i%3];d.count+=i%7*150});
  Object.assign(input.rows.at(-1),{seconds:minutes*60,hr,v,count});
  const before=json(target.analyze(input)),state=target.analyze(input).state.code;
  const feedback=['2026-12-20','2026-12-21','2026-12-22'].flatMap(date=>names.map(action=>({...own,date,action,rating:1,done:true,time:'저녁',match:false})));
  const outcomes=payload.rows.slice(0,8).flatMap(({date})=>names.map(action=>({...own,date,recordedOn:date,state,action,done:true,tired:true,helpful:false})));
  for(const [name,patch] of Object.entries(strangers)){
   runs++;const mix=a=>a.map(e=>({...e,...patch}));
   let after;try{after=json(target.analyze({...input,feedback:mix(feedback),outcomes:mix(outcomes)}))}catch(e){after='오류 '+e.message}
   if(after!==before){changed++;kinds.add(name)}
  }
  if(json(target.analyze({...input,feedback}))!==before)used++;
 }
 console.log('남의 평점과 결과를 넣은 시험 '+runs+'번 중 달라진 경우 '+changed+'번'+(changed?' ('+[...kinds].join(', ')+')':'')+', 본인 평점이 반영된 경우 '+used+'번');
 assert.equal(changed,0);assert(used>0,'본인의 지난 평점은 계속 쓴다');
 for(let i=0,first=json(engine.analyze(payload));i<100;i++)assert.equal(json(engine.analyze(payload)),first);
 assert.equal(json(engine.analyze({...payload,feedback:null,outcomes:[null,{}]})),json(engine.analyze(payload)));
}
assert.equal(engine.analyze(payload).lite,null);
const liteExample=run(a=>delete a.profile.signals.hrv);
assert.equal(liteExample.score,null);
assert.equal(liteExample.lite.experimental,true);
assert.equal(liteExample.lite.pairedDays,27);
assert.equal(liteExample.lite.weekDays,7);
assert.equal(liteExample.lite.adjustment,0);
const test17=(minutes,hr)=>run(a=>{delete a.profile.signals.hrv;Object.assign(a.rows.at(-1),{seconds:minutes*60,hr})}).lite;
assert.equal(test17(400,60).adjustment,0);
assert.equal(test17(480,65).adjustment,0);
const combined17=test17(400,65);
assert.equal(combined17.adjustment,5);
assert.equal(combined17.score,combined17.previousScore-5);
assert.deepEqual(run(a=>a.profile.signals.hrv.kind='SDNN').lite,liteExample.lite);
assert.deepEqual(run(a=>delete a.rows.at(-1).v).lite,liteExample.lite);
assert.equal(run(a=>a.rows.at(-1).v=1).lite,null);
assert.equal(run(a=>a.profile.signals.hrv.quality='q').lite,null);
for(const change of [a=>delete a.profile.signals.rest,a=>a.profile.signals.rest.kind='heartRate',
 a=>delete a.rows.at(-1).seconds,a=>a.rows.splice(0,14),a=>a.rows.splice(-4,3),
 a=>a.profile.signals.rest.quality='q',a=>a.rows.at(-1).hr=118]){
 assert.equal(run(a=>{delete a.profile.signals.hrv;change(a)}).lite,null)
}
assert.equal(run(a=>{delete a.profile.signals.hrv;a.rows.splice(-3,2)}).lite.weekDays,5);
assert.equal(run(a=>{delete a.profile.signals.hrv;a.rows.splice(0,13)}).lite.pairedDays,14);
console.log('v0.16 Lite exclusion, minimum history, quality and Full isolation passed');
assert.equal(engine.analyze(payload).recoveryPattern.rest.method,'baseline');
assert.equal(run(a=>{a.profile.source='ring-B';a.profile.signals.sleep={field:'minutes',kind:'sleepDuration',unit:'min'};a.rows.forEach(d=>d.minutes=480);a.rows.reverse()}).score,82);
for(const f of [a=>delete a.profile.signals.hrv,a=>a.profile.signals.hrv.kind='SDNN',a=>a.profile.signals.rest.kind='heartRate',a=>a.profile.signals.sleep.unit='unknown',a=>a.rows.at(-1).hr=6,a=>a.rows.at(-1).v=1,a=>a.rows.splice(0,14),a=>a.profile.signals.rest.quality='q'])assert.equal(run(f).score,null);
for(const f of [a=>a.rows.push(a.rows[0]),a=>a.rows[0].subject='V',a=>a.rows[1].source='B',a=>a.rows.pop(),a=>a.rows[0].hr='60bpm'])assert.throws(()=>run(f));
assert.equal(run(a=>{a.profile.signals={steps:a.profile.signals.steps}}).partial[0].today,4100);
assert.equal(run(a=>a.rows.splice(1,1)).signals[0].count,26);
assert.equal(run(a=>a.rows[3].hr=6).signals[1].count,26);
assert.equal(run(a=>a.profile.signals={}).score,null);
console.log('Hardware contracts and standalone engine passed');
function crossDevices(noise=false,seed=654321){
 const rand=rng(seed),jitter=rng(seed+211);
 let afterOpposite=0,asked=0;
 const stats={}; 
 for(let person=0;person<10;person++)for(let i=0;i<20;i++){
  const p=session(person,Math.floor(rand()*4294967296),1),t=scenario(p,'random',rand);
  const a=evaluate(p.hist,t,[]);
  const day=seed===654321?[i%2?10:-10,i%4<2?1:-1,i%8<4?3:-3]:[10,1,3].map(v=>jitter()<.5?-v:v);
  for(const [di,d] of devices.slice(0,10).entries()){
   if(di===1)continue;
   if(!['sleep','rest'].every(k=>d.fields.includes(k)))continue;
   const project=row=>Object.fromEntries([...keys.map(k=>[k,d.fields.includes(k)?row[k]:null]),['device',d.name]]);
   const h=p.hist.map(project),x=project(t);
   if(noise){
    for(const row of [...h,x]){row.sleep+=8;row.rest+=2;if(Number.isFinite(row.hrv))row.hrv+=4}
    x.sleep+=day[0];x.rest+=day[1];
    if(Number.isFinite(x.hrv))x.hrv+=day[2]
   }
   const b=evaluate(h,x,[]);
   if(a.question||b.question){
    asked++;
    for(const fatigue of ['높음','보통','']){
     const left=a.question?evaluate(p.hist,t,[],{fatigue},!fatigue):a;
     const right=b.question?evaluate(h,x,[],{fatigue},!fatigue):b;
     assert(!left.question&&!right.question);
     if([left,right].some(r=>r.main==='산책')&&[left,right].some(r=>['휴식','운동 조절','수면'].includes(r.main)))afterOpposite++;
    }
   }
   const m=stats[di]??={n:0,same:0,opposite:0,blank:0};
   m.n++;if(!a.main&&!a.question||!b.main&&!b.question)m.blank++;
   else if(a.main===b.main&&a.question===b.question)m.same++;
   if([a,b].some(v=>v.main==='산책')&&[a,b].some(v=>['휴식','운동 조절','수면'].includes(v.main)))m.opposite++;
  }
 }
 console.log('cross',seed,{asked,afterOpposite});
 assert.equal(afterOpposite,0);
 console.log(noise?'cross device offset + noise':'same day',stats);return stats
}
for(const noise of [false,true]){
 const results=Object.values(crossDevices(noise));
 assert.equal(results.length,4);
 for(const m of results){assert.equal(m.blank,0);assert.equal(m.opposite,0);assert.equal(m.n,200)}
 const matches=results.reduce((s,m)=>s+m.same,0);
 console.log('core match',noise,matches);
 assert(matches>=(noise?707:783))
}
for(const [seed,min] of [[102938,705],[938452,660]]){
 const cases=Object.values(crossDevices(true,seed));
 assert(cases.every(m=>m.n===200&&!m.blank&&!m.opposite));
 assert(cases.reduce((sum,m)=>sum+m.same,0)>=min)
}
assert.equal(profiles.length,10);
if(process.argv.includes('--holdout'))for(const [start,minimum] of [[5317001,3347],[811201,3427]]){
 let total=0;
 for(let seed=start;seed<start+5;seed++){
   const group=Object.values(crossDevices(true,seed));
   assert(group.every(m=>m.n===200&&!m.blank));
   total+=group.reduce((s,m)=>s+m.same,0)
 }
 console.log('holdout',total,'/ 4000');
 assert(total>=minimum)
}
const original=devices.slice(0,10);
assert.deepEqual(original.filter(d=>core.every(k=>d.fields.includes(k))).map(d=>d.brand),['Fitbit','Google']);
assert.deepEqual(original.map(d=>d.fields.length),[9,9,7,9,4,5,0,1,3,7]);
for(const d of original)assert(d.links.every(([l,u])=>u.startsWith('https:')));
const specSource=fs.readFileSync(path.join(__dirname,'transfer_mr1.cjs'),'utf8').split('const specs=')[1].split('const ideal=')[0];
assert.deepEqual(devices.filter(d=>d.spec).map(d=>d.spec),Object.values(Function('return '+specSource)()).flat());
assert.deepEqual(devices.filter(d=>d.candidate).map(d=>d.name),['후보 밴드 A','후보 밴드 B']);
assert.equal(devices.length,21);
let added=0,eligible=0;
for(const [j,d] of devices.entries()){
 if(j<10)continue;
 let scores=0,gaps=0;
 for(let i=0;i<profiles.length;i++){
  const p=session(i,seeds[i],j);
  assert.deepEqual(p.hist,session(i,seeds[i],j).hist);
  gaps+=p.hist.filter(v=>v.sleep===null).length;
  for(const mode of ['normal','low','guard','mix','missing','random']){
   const t=scenario(p,mode,rng(p.seed+800)),r=personalDay(p.hist,t,p.feedback);
   for(const row of [...p.hist,t])for(const k of keys)if(!d.fields.includes(k))assert.equal(row[k],null);
   if(d.candidate||!d.spec.at(-1)||mode==='missing')assert.equal(r.score,null);
   if(r.score!==null)scores++;
   assert(r.action&&r.reason&&!/NaN|undefined/.test(r.reason));
   added++
  }
 }
 if(d.spec)assert(gaps>0);
 if(scores)eligible++;
}
assert.equal(eligible,6);
console.log('Additional profiles passed',added,eligible);
assert.equal(new Set(assignments).size,10);
const act=r=>JSON.stringify([r.main,r.extra,r.question]);
let tested=0,scored=0;const counts={};
for(let i=0;i<profiles.length;i++){
 const s=session(i,seeds[i],assignments[i]);
 const r=evaluate(s.hist,scenario(s,startingMode(i,devices[s.di]),rng(s.seed+800)),s.feedback);
 console.log(profiles[i][0],devices[s.di].name,r.score,r.main,r.route);
 const rand=rng(i+250);
 for(let j=0;j<original.length;j++){
  const p=session(i,seeds[i],j),d=devices[j];
  assert.equal(p.hist.length,27);
  const frozen=JSON.stringify(p.hist);
  for(const mode of ['normal','mix','low','missing',...Array(30).fill('random')]){
    const t=scenario(p,mode,rand);
    for(const day of [...p.hist,t]){
       assert.equal(day.device,d.name);
       for(const k of keys)if(!d.fields.includes(k))assert.equal(day[k],null);
       if(d.fields.includes('sleep'))assert.equal(day.wake-day.bed-day.gap,day.sleep);
    }
    const result=evaluate(p.hist,t,p.feedback),high=evaluate(p.hist,t,p.feedback,{fatigue:'높음'});
    if(result.score===null&&core.every(k=>Number.isFinite(t[k])))console.log('review',i,j,t.rest,t.hrv,result.reason);
    assert.equal(result.score,high.score);
    if(result.question){
      assert.equal(high.main,'휴식');
      assert.equal(evaluate(p.hist,t,p.feedback,{},true).question,false)
    }
    if(core.some(k=>t[k]===null))assert.equal(result.score,null);
    if(result.score!==null){assert(result.score>=0&&result.score<=100);scored++;counts[result.grade]=(counts[result.grade]||0)+1}
    for(let x of result.ranked)assert(x.slice(1).every(Number.isFinite));
    assert(!/NaN|undefined|null/.test(result.reason));
    assert.equal(act(evaluate(p.hist,t,p.feedback)),act(result));
    tested++
  }
  assert.equal(JSON.stringify(p.hist),frozen)
 }
}
console.log({tested,scored,counts,held:tested-scored});
const p=session(0,seeds[0],1),q=session(1,seeds[1],3);
for(let mode of ['normal','mix','low','missing']){
 const t=scenario(p,mode),r=evaluate(p.hist,t,p.feedback);
 console.log(mode,t.sleep,t.rest,t.hrv,r.score,r.grade,r.action,r.reason);
 if(mode==='normal')assert.equal(r.score,83);
 if(mode==='mix'){assert(r.question);assert.equal(evaluate(p.hist,t,p.feedback,{fatigue:'보통'}).main,'유지')}
 if(mode==='missing')assert.equal(r.score,null);
 if(mode==='low')assert.equal(r.score,57);
}
const nurse=evaluate(q.hist,scenario(q,'mix'),q.feedback);
console.log(nurse.reason,nurse.action,nurse.score);assert(!nurse.question&&nurse.route==='최근 7일 확인'&&nurse.main==='수면');
for(const key of core)assert.equal(evaluate(p.hist,{...scenario(p,'normal'),[key]:null}).score,null);
assert.equal(evaluate(p.hist.slice(0,12),scenario(p,'normal')).score,null);
assert.equal(evaluate(p.hist,{...scenario(p,'normal'),sleep:0}).score,null);
assert.notEqual(evaluate(Array(27).fill(p.hist[0]),p.hist[0]).score,null);
// Independent 4-week baseline for the boundary comparisons.
const base={sleep:420,rest:60,hrv:50,steps:7000,exercise:30,pulse:130,bed:0,wake:440,breath:15,temp:33};
const delta={sleep:30,rest:3,hrv:5,steps:1000,exercise:10,pulse:5,bed:20,wake:20,breath:1,temp:0.2};
const h=Array.from({length:28},(_,day)=>{
 const phase=[-1,0,1,-1,0,1,0][day%7];
 return Object.fromEntries(Object.keys(base).map(key=>[key,base[key]+phase*delta[key]]));
});
// One pair differs only in the named input. Ask only on the side that requests
// feedback, keeping the other recommendation exactly as the person would see it.
function measure(title,run){
 let n=0,same=0,asked=0,bothAsked=0,questions=0,silent=0,opposite=0;
 let response={normal:0,tired:0,skip:0},oppositeAfter=0;
 function compare(h1,t1,h2,t2,feedback=[]){
  const a=evaluate(h1,t1,feedback),b=evaluate(h2,t2,feedback);
  const opposed=(a,b)=>[a,b].some(r=>r.main==='산책')&&[a,b].some(r=>['운동 조절','휴식'].includes(r.main));
  n++;
  if(a.question||b.question)asked++;
  if(a.question&&b.question)bothAsked++;
  questions+=Number(a.question)+Number(b.question);
  if(!a.main&&!b.main&&!a.question&&!b.question)silent++;
  if(opposed(a,b))opposite++;
  if(act(a)===act(b))same++;
  for(const [key,fatigue] of [['normal','보통'],['tired','높음'],['skip','']]){
   const reply=(h,t,r)=>r.question?evaluate(h,t,feedback,{fatigue},!fatigue):r;
   const x=reply(h1,t1,a),y=reply(h2,t2,b);
   assert.equal(x.score,a.score);assert.equal(y.score,b.score);
   assert(!x.question&&!y.question);
   if(act(x)===act(y))response[key]++;
   if(opposed(x,y))oppositeAfter++;
  }
 }
 run(compare);
 return {title,n,same,asked,bothAsked,questions,silent,opposite,response,oppositeAfter}
}
function grid(missing,workout=true){
 return compare=>{
  for(let sleep of [360,380,390,420,460])for(let rest of [54,60,63,66])for(let hrv of [40,46,50,56])for(let steps of [4000,7000]){
   const t={...base,sleep,rest,hrv,steps,...(workout?{}:{exercise:0,pulse:null})};
   if(missing)compare(h,t,h.map(d=>({...d,hrv:null})),{...t,hrv:null});
   else for(let s of [-10,10])for(let a of [-1,1])for(let v of [-3,3])compare(h,t,h,{...t,sleep:sleep+s,rest:rest+a,hrv:hrv+v});
  }
 }
}
// Fresh seeds. Replay the exact same people/days for both comparisons.
function replay(missing){
 return compare=>{
  const rand=rng(897623);
  for(let i=0;i<profiles.length;i++)for(let j=0;j<20;j++){
   const p=session(i,Math.floor(rand()*4294967296),j%2?1:3);
   const masked=p.hist.map(d=>({...d,hrv:null}));
   for(let k=0;k<10;k++){
    const t=scenario(p,'random',rand);
    const diff=max=>Math.floor((2*max+1)*rand())-max;
    const ds=diff(10),u={...t,sleep:t.sleep+ds,wake:t.wake+ds,rest:t.rest+diff(1),hrv:t.hrv+diff(3)};
    if(missing)compare(p.hist,t,masked,{...t,hrv:null},p.feedback);
    else compare(p.hist,t,p.hist,u,p.feedback);
   }
  }
 }
}
const metrics=[measure('grid',grid(false)),measure('grid without HRV',grid(true)),measure('no workout',grid(false,false)),measure('no workout without HRV',grid(true,false)),measure('replay',replay(false)),measure('replay without HRV',replay(true))];

// v0.4 on exactly the same inputs. Order matches metrics above.
// Baseline is stored as aggregate counters; there is only one runtime model.
const reference=[
 [974,796,1043,69],[138,92,144,6],[974,796,1043,69],[138,92,144,6],
 [1764,518,1852,18],[1801,462,1877,14]
];
metrics.forEach((m,i)=>{
 const [same,asked,normal,oppositeAfter]=reference[i];
 console.log(JSON.stringify({v04:{same,asked,normal,oppositeAfter},...m}));
 assert.equal(m.n,[1280,160,1280,160,2000,2000][i]);
 assert.equal(m.silent,0);
 assert.equal(m.opposite,0);
 assert(m.same>=same&&m.response.normal>=normal&&m.asked<=asked);
 assert(m.oppositeAfter<=oppositeAfter);
});
assert.deepEqual([tested,scored],[3400,658]);
const lowSteps={...base,steps:3500};
const noHR={...lowSteps,exercise:0,pulse:null,hrv:null};
const historyNoHR=h.map(d=>({...d,hrv:null}));
const flagged={...base,hrv:500,sleep:270};
assert.equal(evaluate(h,flagged).main,'기록 확인');
assert.equal(evaluate(h,flagged).extra,'수면');
assert.equal(evaluate(h,flagged,[],{fatigue:'높음'}).extra,'휴식');
assert.equal(evaluate(h,{...flagged,quality:{sleep:0}}).extra,null);
assert.equal(evaluate(h,flagged).score,null);
const spike={...base,rest:83,hrv:20};
const priorStress=Array.from({length:28},(_,i)=>({...base,...(i>=25?{rest:65,hrv:38}:{})}));
const confirmation=evaluate(priorStress,spike);
assert.equal(confirmation.score,null);
assert.equal(confirmation.main,'기록 확인');
assert.equal(confirmation.extra,'운동 조절');
assert(confirmation.reason.includes('3일 중 3일'));
assert.equal(evaluate(priorStress,{...spike,quality:{rest:0,hrv:0}}).extra,null);
assert.equal(evaluate(priorStress,{...spike,sleep:240}).extra,'수면');
assert.equal(evaluate(priorStress,spike,[],{fatigue:'높음'}).extra,'휴식');
const separateDays=priorStress.map((d,i)=>({...d,...(i===25?{rest:60}:i===27?{hrv:50}:{})}));
assert.equal(evaluate(separateDays,spike).extra,null);
// Encoding a clock minute relative to midnight must not change coaching.
for(const alternating of [false,true]){
 const times=h.map((d,i)=>({...d,bed:i%5-2+(alternating&&i>=21?(i%2?120:-120):0),wake:440}));
 const direct=evaluate(times,base);
 const modulo=evaluate(times.map(d=>({...d,bed:(d.bed+1440)%1440})),base);
 assert.equal(direct.irregular,alternating);
 for(const k of ['score','main','question','irregular','action'])assert.equal(modulo[k],direct[k]);
 assert.equal(modulo.a.bed.m,direct.a.bed.m);
}
assert(evaluate(historyNoHR.slice(-13),noHR).reason.includes('13일'));
assert(evaluate(historyNoHR.map(d=>({...d,rest:60})),noHR).reason.includes('변동 폭'));
for(const distinctDays of [1,2,3,6]){
 const rounded=h.map((d,i)=>({...d,rest:i<distinctDays?62:60}));
 const r=evaluate(rounded,base);
 assert.equal(Number.isFinite(r.z.rest),distinctDays>=3);
 assert.equal(r.score,evaluate(rounded,base,[],{},false,false,false).score);
 if(distinctDays>=3)assert.equal(r.a.rest.rawMAD,0);
}
// New activity guard, including the response after the initial fatigue question.
for(const changes of [{sleep:380},{rest:64},{}]){
 const rows=Array.from({length:28},(_,i)=>({...noHR,sleep:420+(i%3-1)*15,
  rest:60+(i%3-1)*2,steps:7000+(i%3-1)*500,...(i>=21?changes:{})}));
 const today=Object.keys(changes).length?noHR:{...noHR,sleep:418,rest:61};
 const response={fatigue:'보통'};
 assert.equal(evaluate(rows,today,[],response,false,true).main,'산책');
 assert.equal(evaluate(rows,today,[],response).main,'유지');
 assert.equal(evaluate(rows,today).score,null);
 assert.equal(evaluate(rows,today,[],{fatigue:'높음'}).main,'휴식');
}
assert(evaluate(historyNoHR,noHR).question);
assert.equal(evaluate(historyNoHR,noHR,[],{},true).main,'유지');
assert.equal(evaluate(historyNoHR,noHR,[],{fatigue:'보통'}).main,'산책');
assert.equal(evaluate(historyNoHR,noHR,[],{fatigue:'높음'}).main,'휴식');
assert.equal(evaluate(historyNoHR,noHR).score,null);
assert.equal(evaluate(h,lowSteps).main,'유지');
assert(evaluate(h,{...lowSteps,exercise:0,pulse:null}).question);
assert.equal(evaluate(h,{...lowSteps,exercise:0,pulse:null},[],{fatigue:'보통'}).main,'산책');
const respiratory=evaluate(h,{...base,breath:19,sleep:360});
assert.equal(respiratory.main,'수면');
assert.match(respiratory.alert,/호흡수/);
assert(respiratory.reason.includes(respiratory.alert));
assert.equal(evaluate(h,{...noHR,breath:19},[],{fatigue:'보통'}).main,'기록 확인');
assert.equal(evaluate(h,{...base,rest:66,sleep:389}).main,'수면');
assert.equal(metrics.at(-1).oppositeAfter,0);
assert.notEqual(evaluate(h,{...lowSteps,exercise:null,pulse:null}).main,'산책');
assert.equal(evaluate(h,{...lowSteps,exercise:0,pulse:null,rest:63}).main,'유지');
const mild={...base,sleep:390};
assert.equal(evaluate(h,mild).question,false);
assert.equal(evaluate(h,mild).main,'유지');
assert.equal(evaluate(h,{...mild,rest:66}).question,true);
const sparse=h.map((d,i)=>i>24?{...d,sleep:null}:d);
assert(evaluate(sparse,mild).question);
assert.equal(evaluate(sparse,mild,[],{},true).main,null);
assert.equal(evaluate(h,mild,[],{fatigue:'높음'}).main,'휴식');
for(const [i,di] of assignments.entries()){
 const person=session(i,seeds[i],di);
 person.today=scenario(person,'normal');person.feel={};
 const orig=JSON.stringify(person),result=compareCoaching(person);
 assert.equal(JSON.stringify(person),orig);
 const count=core.filter(k=>Number.isFinite(person.today[k])).length;
 assert.equal(result.variants.length,count?2**count:0);
 if(result.noHrv)assert.equal(result.noHrv.score,null);
 for(const v of result.variants){
   assert.equal(v.same,act(v.r)===act(result.current));
   if(count<3)assert.equal(v.r.score,null)
 }
}
const edgeCase=compareCoaching({...p,today:{...scenario(p,'normal'),hrv:1,sleep:1440,rest:240}});
assert.equal(edgeCase.variants.length,1);
console.log('Passed: response, missing values, history integrity and comparison view');
const refDay={sleep:480,rest:60,hrv:50,exercise:0,steps:7000};
const history=Array.from({length:27},()=>({...refDay}));
// v0.13: compare the same screened input across both coaching policies.
for(const [patch,code] of [
 [{},'stable'],[{sleep:400},'sleep'],[{rest:62},'single'],
 [{rest:62,hrv:45},'recovery'],[{sleep:400,rest:62,hrv:45},'combined'],
 [{rest:62,hrv:55},'mixed'],[{hrv:null},'partial'],[{rest:6},'check']
])assert.equal(evaluate(history,{...refDay,...patch}).state.code,code);
const variable=history.map((v,i)=>({...v,sleep:i>=20?480:[340,480,620][i%3],rest:[58,60,62][i%3],hrv:[45,50,55][i%3]}));
const consecutive=variable.map((v,i)=>i>=25?{...v,sleep:340}:v);
const exampleNight={...refDay,sleep:355,rest:60,hrv:50};
const before13=evaluate(consecutive,exampleNight,[],{},false,true);
const after13=evaluate(consecutive,exampleNight);
assert.equal(before13.main,'유지');
assert.equal(after13.main,'수면');
assert.equal(before13.score,after13.score);
assert.equal(after13.state.history.sleep.count,2);
assert.equal(evaluate(consecutive,exampleNight,[],{fatigue:'높음'}).main,'휴식');
assert.equal(evaluate(consecutive,{...exampleNight,hrv:null}).state.code,'partial');
assert(!evaluate(variable,exampleNight).state.repeat.includes('sleep'));
assert.equal(engine.analyze(payload).state.code,'stable');
for(const [sleep,hrv,rest,expected] of [
 [480,50,60,82],[420,50,60,77],[360,50,60,67],[480,45,62,72],
 [360,45,62,57],[300,45,62,42],[480,55,58,92],[480,60,56,97],
 [600,50,60,82],[480,75,50,null]
]){
 const t={...refDay,sleep,hrv,rest};
 assert.equal(evaluate(history,t).score,expected);
 assert.equal(evaluate(history,t,[],{fatigue:'높음'}).score,expected);
}
const borderlineDay={...refDay,hrv:45,rest:62};
const probe=composite(history,borderlineDay);
assert.equal(probe.review.before,68);
assert.equal(probe.score,72);
assert.equal(probe.review.signals.length,2);
assert(probe.review.signals.every(s=>s.repeats===0&&s.valid===3));
const gaps=history.map((d,i)=>i>=25?{}:d);
assert(composite(gaps,borderlineDay).review.signals.every(s=>s.status==='기록 부족'));
const repeatedHistory=history.map((d,i)=>i>=25?{...d,rest:63,hrv:44}:d);
assert(composite(repeatedHistory,{...refDay,rest:63,hrv:45}).review.signals.some(s=>s.repeats===2));
assert.equal(composite(history,{...refDay,hrv:null}).review,null);
assert.equal(composite(history,refDay).review,null);
// The new curves must remain monotone across both junctions and partial minutes.
for(const [key,from,to,step] of [['sleep',240,540,.5],['rest',67,53,-.1],['hrv',33,67,.1]]){
 let previous=-1;
 for(let x=from;step*(x-to)<=0;x+=step){
  const r=composite(history,{...refDay,[key]:x});
  assert(Number.isFinite(r.score)&&r.score>=previous,key+' at '+x);
  previous=r.score
 }
}
for(const [n,g] of [[49,'매우 낮음'],[50,'낮음'],[69,'낮음'],[70,'보통'],[84,'보통'],[85,'좋음'],[94,'좋음'],[95,'매우 좋음'],[null,'산출 보류']])assert.equal(gradeOf(n),g);
assert.equal(composite(history.slice(0,13),refDay).score,null);
assert.equal(composite(history.slice(0,14),refDay).score,82);
assert.equal(composite(history,{...refDay,quality:{hrv:0.49}}).score,null);
assert.equal(composite(history,{...refDay,quality:{hrv:0.5}}).score,82);
assert.equal(composite(history.map(d=>({...d,quality:{rest:0}})),refDay).score,null);
assert.equal(composite(history,refDay).rest.count,19); // From Sunday to Thursday across 26 days, 7 weekend days
assert.equal(composite(history,{...refDay,exercise:45}).rest.context,'휴식·평일');
assert.equal(composite(history.map((d,i)=>({...d,exercise:i===26?40:0})),refDay).rest.context,'통합');
const guarded=evaluate(history,{...refDay,sleep:300,hrv:65,rest:54,steps:200});
assert.equal(guarded.score,68);assert.equal(guarded.main,'수면');assert.equal(guarded.route,'강도 제한');
const seven=history.map(d=>({...d,sleep:420}));
const five=evaluate(seven,{...refDay,sleep:300,hrv:65,rest:54,steps:200});
assert.equal(five.score,73);assert.equal(five.grade,'보통');assert.equal(five.main,'수면');
for(const patch of [{rest:67},{hrv:33}]){
 const x=evaluate(history,{...refDay,steps:50,...patch});
 assert.equal(x.main,'운동 조절');assert.equal(x.route,'강도 제한')
}
console.log('v0.11: score fixtures, monotonicity, grades, quality, context and C rule passed');
// C: preservation of valid inputs, rejection, source isolation and history integrity.
const office=session(0,seeds[0],assignments[0]);
const shot={...scenario(office,'normal'),sleep:522,rest:63,hrv:52,steps:3448,exercise:46};
assert.equal(evaluate(office.hist,shot).score,84);
for(const bad of [{rest:6},{rest:240},{hrv:1000},{rest:6,hrv:1000},{sleep:1440},{sleep:1000,exercise:600},{hrvType:'SDNN'},{restType:'average'},{units:{hrv:'s'}},{rest:35},{hrv:250}]){
 const x=evaluate(office.hist,{...shot,...bad});
 assert.equal(x.score,null);assert.equal(x.main,'기록 확인');assert(x.reason.length);
}
for(const [k,v] of [['rest',6],['hrv',1000],['rest',48],['hrv',85]]){
 const altered=history.map((d,i)=>i===26?{...d,[k]:v}:d);
 assert.deepEqual(composite(altered,refDay),composite(altered.map((d,i)=>i===26?{...d,[k]:null}:d),refDay));
 assert.equal(altered.at(-1)[k],v);
}
for(const patch of [{rest:52},{rest:68},{hrv:32},{hrv:68}])assert.equal(composite(history,{...refDay,...patch}).score,null);
assert.equal(composite(history,{...refDay,rest:53,hrv:67.5}).score,98);
const hw=history.map(d=>({...d,sourceId:'band-A'}));
assert.equal(composite(hw,{...refDay,sourceId:'band-B'}).score,null);
assert.equal(composite(hw,{...refDay,sourceId:'band-A'}).score,82);
const demo={name:'새 밴드',fields:[...core]};
devices.push(demo);
const custom=session(0,seeds[0],devices.length-1);
assert.equal(evaluate(custom.hist,scenario(custom,'normal')).score,82); // no exercise context
demo.fields=[...devices[assignments[0]].fields];
const twin=session(0,seeds[0],devices.length-1);
assert.equal(evaluate(twin.hist,scenario(twin,'normal')).score,83);
devices.pop();
console.log('C: screenshots, outliers, history, source isolation and custom device passed');

