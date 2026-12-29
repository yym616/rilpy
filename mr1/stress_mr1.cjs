// Offline stress checks. Only generated cases, no health data or external services.
// node stress_mr1.cjs <round> [person-days, or subjects for series] [standard|gaps|wide|clock|jitter|series]
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const model=fs.readFileSync(path.join(__dirname,'MR1_simulation.html'),'utf8').split('<script id="model">')[1].split('</script>')[0];
const {keys,devices,session,scenario,rng,evaluate,personalDay}=Function(model+';return {keys,devices,session,scenario,rng,evaluate,personalDay}')();
const round=Number(process.argv[2]||1),days=Number(process.argv[3]||10000);
assert(Number.isSafeInteger(round)&&round>0&&round<100000&&Number.isSafeInteger(days)&&days>0);
const seed=26000000+round*101,rand=rng(seed),noise=rng(seed+1);
const mode=process.argv[4]||'standard',missing=rng(seed+2);
assert(['standard','gaps','wide','clock','jitter','series'].includes(mode));
// Supervised synthetic pulse benchmark. Each subject contributes 28 sequential targets.
// The history always ends yesterday. Even a withheld day occupies its calendar slot.
function seriesTest(){
 const modes=['stable','drift','sleep','reversal','missing','source'];
 const groups={};
 for(let j=0;j<days;j++){
  const name=modes[j%modes.length];
  const g=groups[name]??={n:0,withheld:0,active:0,base:0,now:0,better:0,worse:0,large:0,shown:0,inside:0};
  const normal=()=>1.732*(rand()+rand()+rand()+rand()-2);
  const bpm=58+Math.floor(rand()*10),phase=rand()*Math.PI*2;
  const series=[];
  let delta=0;
  for(let i=0;i<56;i++){
   const sleep=Math.round(445+normal()*44);
   const drift=5*Math.sin(i/8+phase);
   const related=3*(445-sleep)/60;
   const effect={stable:0,drift,sleep:related,reversal:related*(i<36?1:-1),missing:drift,source:drift}[name];
   const rest=Math.round(bpm+effect+normal()*2);
   const t={sleep,rest,hrv:Math.round(50+normal()*6),weekday:i%7,
    sourceId:name==='source'&&i>=28?'second':'first'};
   if(i>=28){
    const r=personalDay(series.slice(-28),t);
    if(name==='source'&&i<42)assert.equal(r.score,null);
    if(r.score==null)g.withheld++;
    else{
     const p=r.recoveryPattern?.rest;
     const a=Math.abs(rest-r.calc.rest.mean),b=Math.abs(rest-(p?.expected??r.calc.rest.mean));
     g.n++;g.base+=a;g.now+=b;g.large+=b>=5;
     if(p?.referenceErrorBpm!=null){g.shown++;g.inside+=b<=p.referenceErrorBpm}
     if(p&&p.method!=='baseline')g.active++;
     delta+=b-a
    }
   }
   series.push(name==='missing'&&missing()<.2?{}:t)
  }
  g.better+=delta< -1e-8;g.worse+=delta>1e-8
 }
 for(const g of Object.values(groups))for(const k of ['base','now'])g[k]=g.n?+(g[k]/g.n).toFixed(4):null;
 console.log(JSON.stringify({round,mode,subjects:days,groups}))
}
if(mode==='series'){seriesTest();return}
// The two encodings differ only in how clock times cross midnight.
// "shift" adds a two-hour alternation on top of the same quiet baseline.
function clockTest(){
 const wrap=x=>((x%1440)+1440)%1440;
 const counts={quiet:0,shift:0,quietFlag:0,shiftFlag:0,flagMismatch:0,mainMismatch:0};
 for(let j=0;j<days;j++){
  const phase=j%2?'shift':'quiet',midnight=j%4<2?'bed':'wake';
  const offset=Math.floor(rand()*121)-60;
  const amplitude=mode==='jitter'?60+Math.floor(missing()*91):120;
  const fluctuation=mode==='jitter'?35:20;
  const rows=Array.from({length:29},(_,i)=>{
   const sleep=450+Math.floor(rand()*21)-10;
   const x=offset+Math.floor(rand()*(2*fluctuation+1))-fluctuation+
    (phase==='shift'&&i>=21?(i%2?amplitude:-amplitude):0);
   const bed=midnight==='bed'?x:x-sleep-10;
   return {bed,wake:bed+sleep+10,sleep,steps:7000,exercise:0,rest:60+i%3-1,hrv:52+i%5-2}
  });
  const ev=rs=>evaluate(rs.slice(0,28),rs[28]);
  const a=ev(rows),b=ev(rows.map(r=>({...r,bed:wrap(r.bed),wake:wrap(r.wake)})));
  assert.equal(a.score,b.score);
  counts[phase]++;counts[phase+'Flag']+=b.irregular;
  counts.flagMismatch+=a.irregular!==b.irregular;
  counts.mainMismatch+=a.main!==b.main||a.question!==b.question
 }
 console.log(JSON.stringify({round,mode,days,...counts}))
}
if(mode==='clock'||mode==='jitter'){clockTest();return}
const names=[0,3,5,9],tables=names.map(i=>new Set(devices[i].fields));
const same=(x,y)=>x.main===y.main&&x.question===y.question&&!!(x.main||x.question);
const opp=(x,y)=>[x,y].some(r=>r.main==='산책')&&[x,y].some(r=>['운동 조절','수면','휴식'].includes(r.main));
const key=r=>r.question?'질문':r.main||'공란';
const totals={round,seed,days,pairs:0,same:0,blank:0,extraSame:0,questions:0,opposite:0,postPairs:0,postOpposite:0,postUnique:0,highWrong:0,scored:0};
const byDevice=names.map(()=>0),changes={},post={},first=[],observations={};
const walks=[0,0],rhythm=[0,0];
const bump=(m,k)=>m[k]=(m[k]||0)+1;
for(let j=0;j<days;j++){
 const p=session(j%10,Math.floor(rand()*4294967296),1),t=scenario(p,'random',rand);
 const a=evaluate(p.hist,t);
 const offsets=(mode==='wide'?[20,2,6]:[10,1,3]).map(max=>noise()<.5?-max:max);
 const gaps=mode==='gaps'?p.hist.map(()=>missing()<.2):[];
 const replies=(h,x,r)=>r.question?['높음','보통',''].map(fatigue=>evaluate(h,x,[],{fatigue},!fatigue)):[r,r,r];
 const left=replies(p.hist,t,a);
 for(let k=0;k<names.length;k++){
  const fields=tables[k],device=devices[names[k]].name;
  function project(row){
   const d={device};
   for(const f of keys)d[f]=fields.has(f)?row[f]:null;
   d.sleep+=8;d.rest+=2;if(Number.isFinite(d.hrv))d.hrv+=4;
   return d
  }
  const h=p.hist.map((r,i)=>gaps[i]?{}:project(r)),x=project(t);
  x.sleep+=offsets[0];x.rest+=offsets[1];if(Number.isFinite(x.hrv))x.hrv+=offsets[2];
  const b=evaluate(h,x);
  totals.pairs++;totals.scored+=Number.isFinite(b.score);
  if(!fields.has('hrv'))assert.equal(b.score,null);
  assert([a,b].every(r=>r.action?.trim()&&r.reason?.trim()));
  if([a,b].some(r=>!r.main&&!r.question)){
   totals.blank++;
   for(const r of [a,b])if(!r.main&&!r.question)
    bump(observations,['sleep','rest'].filter(f=>!r.a[f].valid).map(f=>f+(r.a[f].n<14?'Short':'Flat')).join('+')||'other')
  }
  rhythm[0]+=a.main==='생활 리듬';rhythm[1]+=b.main==='생활 리듬';
  if(same(a,b)){
   totals.same++;byDevice[k]++;if(a.extra===b.extra)totals.extraSame++
  }else bump(changes,key(a)+'→'+key(b));
  if(opp(a,b))totals.opposite++;
  if(a.question||b.question){
   totals.questions++;
   const right=replies(h,x,b);
   walks[0]+=left[1].main==='산책';walks[1]+=right[1].main==='산책';
   let conflict=false;
   for(let u=0;u<3;u++){
    totals.postPairs++;
    assert(!left[u].question&&!right[u].question);
    assert.equal(left[u].score,a.score);assert.equal(right[u].score,b.score);
    if(opp(left[u],right[u])){
     totals.postOpposite++;conflict=true;
     bump(post,key(left[u])+'→'+key(right[u]));
     if(first.length<6)first.push([j,names[k],u])
    }
   }
   if(conflict)totals.postUnique++;
   if(a.question&&left[0].main!=='휴식'||b.question&&right[0].main!=='휴식')totals.highWrong++;
  }
 }
}
console.log(JSON.stringify({mode,...totals,walks,rhythm,observations,byDevice,top:Object.entries(changes).sort((a,b)=>b[1]-a[1]).slice(0,6),post,first}));
