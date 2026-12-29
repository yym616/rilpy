// Offline aggregate comparison. Run node compare_mr1.cjs <private data folder>.
// w0..2.json rows [wake time, recovery, resting bpm, sleep RMSSD ms, sleep minutes].
// oN_{sleep,heart_rate,readiness}.csv are the numeric Zenodo tables.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const dir=process.argv[2];
if(!dir)throw Error('Usage: node compare_mr1.cjs <private data folder>');
// Oura uses a study-only proxy for RHR. Never import it as a production measurement.
// Join the two exports by their shared date key. No readiness values enter MR-1.
// Fixed reference formula from v0.10 below, with the current shared screening rules.
const model=fs.readFileSync(path.join(__dirname,'MR1_simulation.html'),'utf8').split('<script id="model">')[1].split('</script>')[0];
const {screen,calculate,median,evaluate,personalDay,learnRecovery}=Function(model+';return {screen,calculate,median,evaluate,personalDay,learnRecovery}')();
const file=n=>fs.readFileSync(path.join(dir,n),'utf8').trim();
function csv(n){
 const [head,...lines]=file(n).split(/\r?\n/);
 const keys=head.split(',');
 return lines.filter(Boolean).map(line=>{
  const a=line.split(',');assert.equal(a.length,keys.length);
  return Object.fromEntries(keys.map((k,i)=>[k,a[i]]))
 })
}
function oura(id){
 const table=k=>csv('o'+id+'_'+k+'.csv');
 const h=table('heart_rate').sort((a,b)=>a.timestamp-b.timestamp);
 const y=new Map();
 for(const r of table('readiness'))y.set(r.date,y.has(r.date)?0:+r.score);
 return table('sleep').map(r=>{
  const from=+r.bedtime_start_timestamp,to=+r.bedtime_end_timestamp;
  let l=0,u=h.length;
  while(l<u){const i=(l+u)>>1;if(+h[i].timestamp<from)l=i+1;else u=i}
  const values=[];
  for(;l<h.length&&+h[l].timestamp<to;l++){
   const v=+h[l].heart_rmssd;if(v>0&&v<=300)values.push(v)
  }
  return [r.date,y.get(r.date),+r.hr_lowest,values.length>=6?median(values):null,+r.total/60]
 })
}
const band=(x,w=false)=>x<(w?34:70)?0:x<(w?67:85)?1:2;
const points=z=>100/(1+Math.exp(-1.2*(Math.min(2,Math.max(-3,z))+.5)));
const center=points(0);
function inputs(r){if(!r)return {};const {sleep,rest,hrv,weekday}=r;return {sleep,rest,hrv,weekday}}
const data=[];
function analyze(rows,id,whoop){
 const days=new Map(),valid=[];
 for(const [date,y,r,h,s] of rows){
  const n=Date.parse(date.slice(0,10))/86400000;
  if(Number.isInteger(n))days.set(n,days.has(n)?null:{y:+y,sleep:+s,rest:+r,hrv:+h,weekday:(n+3)%7})
 }
 for(const [n,t] of days)if(!t||!(t.sleep>0&&t.rest>0&&t.hrv>0))days.delete(n);
 for(const [n,t] of [...days].sort((a,b)=>a[0]-b[0])){
  if(!(t.y>0&&t.y<=100))continue;
  const hist=Array.from({length:28},(_,i)=>inputs(days.get(n-28+i)));
  const checked=screen(hist,inputs(t)),c=calculate(checked);
  if(c.score==null)continue;
  const sleep=Math.min(50,(25*Math.max(0,420-t.sleep)+10*Math.max(0,c.target-Math.max(420,t.sleep)))/120);
  const hrv=.35*(center-points(c.zh)),rest=.15*(center-points(-c.zr));
  const raw=50+center/2-sleep-hrv-rest;
  assert(!checked.notes.length,'v0.10 comparison requires reviewed records');
  const old=Math.round(raw);
  assert.equal(!!c.review,(old<70)!==(c.score<70));
  const soft=z=>points(z*(1-(z>0?.25:.5)*Math.max(0,1-Math.abs(z)/2.5)));
  const equalWeight=Math.round(50-sleep+2.5*Math.max(0,1-Math.abs(t.sleep-360)/60)+.25*(soft(c.zh)+soft(-c.zr)));
  const row={id,whoop,old,raw,sleep,hrv,rest,t,grade:band(t.y,whoop),score:c.score,equalWeight,review:c.review,limited:c.shortNight||c.caution};
  const prior=evaluate(hist,inputs(t),[],{},false,true),current=evaluate(hist,inputs(t));
  const previous=evaluate(hist,inputs(t),[],{},false,false,false);
  const learned=personalDay(hist,inputs(t));
  if(process.argv.includes('--lite')){
   const mask=d=>({sleep:d.sleep,rest:d.rest,weekday:d.weekday});
   const reduced=evaluate(hist.map(mask),mask(t));
   row.litePair=require('./lite_mr1.cjs').pair(current,reduced,useFull=>
    evaluate(useFull?hist:hist.map(mask),useFull?inputs(t):mask(t),[],{fatigue:'보통'}));
   row.vendorLite=reduced.calc.lite?band(reduced.calc.lite.score)===row.grade:null;
  }
  const trial=learnRecovery(checked.rows,checked.today,c,hist,true);
  row.trialError=Math.abs(t.hrv-(trial?.hrv.expected??c.hrv.mean));
  for(const key of ['score','grade','main','extra','question','action'])assert.equal(learned[key],current[key]);
  row.errors={};
  for(const k of ['rest','hrv']){
   const p=learned.recoveryPattern?.[k];
   row.errors[k]={base:Math.abs(t[k]-c[k].mean),now:Math.abs(t[k]-(p?.expected??c[k].mean)),method:p?.method??'baseline'}
  }
  assert.equal(prior.score,current.score);
  row.before=prior.question?'질문':prior.main;
  row.after=previous.question?'질문':previous.main;
  row.robust=current.question?'질문':current.main;
  row.state=current.state.code;
  // Audit only. Substitute the learned resting pulse reference at fixed
  // fractions, retaining the weights, original SD and activity limits.
  const signal=learned.recoveryPattern?.rest;
  row.width=signal?.referenceErrorBpm;
  row.probes=[0,.5,1].map(weight=>{
    const z=-c.zr+weight*((signal?.expected??c.rest.mean)-c.rest.mean)/c.rest.sd;
    const sleepPoints=Math.max(0,50-sleep+2.5*Math.max(0,1-Math.abs(t.sleep-360)/60));
    return Math.round(sleepPoints+.35*soft(c.zh)+.15*soft(z))
  });
  assert.equal(row.probes[0],c.score);
  valid.push(row)
 }
 valid.forEach((r,i)=>{r.group=whoop?(i<Math.floor(.7*valid.length)?'Wdev':'Wtest'):id>21?'extra':id<=15?'Odev':'Otest';data.push(r)})
}
for(let i=0;i<3;i++)analyze(JSON.parse(file('w'+i+'.json')),i,true);
for(let i=1;i<=24;i++)if(fs.existsSync(path.join(dir,'o'+i+'_sleep.csv')))analyze(oura(i),i,false);
function summary(rows,score){
 const m=[[0,0,0],[0,0,0],[0,0,0]];
 let err=0;
 for(const r of rows){m[r.grade][band(score(r))]++;err+=Math.abs(r.t.y-score(r))}
 return {n:rows.length,ids:new Set(rows.map(r=>r.id)).size,m,match:m.reduce((v,r,i)=>v+r[i],0),mae:+(err/rows.length).toFixed(2)}
}
function causes(rows){
 const low=rows.filter(r=>r.old<70&&r.grade!==0);
 return ['sleep','hrv','rest'].map(k=>[k,low.length,+(low.reduce((s,r)=>s+r[k],0)/low.length).toFixed(2),low.filter(r=>Math.round(r.raw+r[k])>=70).length])
}
for(const g of ['Odev','Wdev','Otest','Wtest','extra','O','W']){
 const rows=data.filter(r=>r.group.startsWith(g));
 if(process.argv.includes('--lite')){
  const paired=rows.filter(r=>r.vendorLite!==null);
  console.log('lite',g,JSON.stringify({...require('./lite_mr1.cjs').summary(rows.map(r=>r.litePair)),
   fullVendor:paired.filter(r=>band(r.score)===r.grade).length,liteVendor:paired.filter(r=>r.vendorLite).length}));
 }
 const summary14={days:rows.length,active:rows.filter(r=>Object.values(r.errors).some(v=>v.method!=='baseline')).length};
 for(const k of ['rest','hrv']){
  const e=rows.map(r=>r.errors[k]);
  const mae=key=>+(e.reduce((s,v)=>s+v[key],0)/e.length).toFixed(4);
  const byPerson=[...new Set(rows.map(r=>r.id))].map(id=>rows.filter(r=>r.id===id).reduce((s,r)=>s+r.errors[k].now-r.errors[k].base,0));
  summary14[k]={base:mae('base'),now:mae('now'),trend:e.filter(v=>v.method==='trend').length,sleep:e.filter(v=>v.method==='sleep').length,better:byPerson.filter(d=>d<0).length,worse:byPerson.filter(d=>d>0).length}
 }
 summary14.rejectedHrvMAE=+(rows.reduce((s,r)=>s+r.trialError,0)/rows.length).toFixed(4);
 console.log('personal',g,JSON.stringify(summary14));
 const shown=rows.filter(r=>r.width!=null);
 console.log('range',g,JSON.stringify({days:rows.length,shown:shown.length,
  inside:shown.filter(r=>r.errors.rest.now<=r.width).length,
  meanWidth:shown.length?+(shown.reduce((s,r)=>s+r.width,0)/shown.length).toFixed(3):null}));
 console.log('shadow',g,JSON.stringify([0,.5,1].map((weight,i)=>{
  const s=summary(rows,r=>r.probes[i]);
  return {weight,match:s.match,lowDetected:s.m[0][0],lowAsHigh:s.m[0][2],
   changed:rows.filter(r=>r.probes[i]!==r.score).length,
   limitedRaised:rows.filter(r=>r.limited&&r.probes[i]>r.score).length}
 })));
 const bins=a=>[0,1,2].map(i=>a.filter(r=>r.grade===i).length);
 const changed=rows.filter(r=>r.before!==r.after);
 console.log('robust',g,JSON.stringify({changed:rows.filter(r=>r.after!==r.robust).length,
  previouslySilent:rows.filter(r=>!r.after).length,silent:rows.filter(r=>!r.robust).length}));
 assert(changed.every(r=>r.before==='유지'&&r.after==='수면'));
 console.log('compound',g,JSON.stringify({beforeMaintain:bins(rows.filter(r=>r.before==='유지')),afterMaintain:bins(rows.filter(r=>r.after==='유지')),changed:bins(changed),combined:bins(changed.filter(r=>r.state==='combined')),states:rows.reduce((m,r)=>(m[r.state]=(m[r.state]||0)+1,m),{})}));
 const old=summary(rows,r=>r.old),now=summary(rows,r=>r.score);
 const outcome=r=>r.grade!==0&&r.score<70;
 const byId=[...new Set(rows.map(r=>r.id))].map(id=>{const v=rows.filter(r=>r.id===id);return summary(v,r=>r.score).match-summary(v,r=>r.old).match});
 const crossing=rows.filter(r=>r.review&&r.score>=70);
 const repeated=r=>r.review.signals.some(s=>s.repeats>=2);
 const describe=a=>({n:a.length,repeated:a.filter(repeated).length,multiple:a.filter(r=>r.review.signals.length>=2).length,limited:a.filter(r=>r.limited).length});
 console.log('review',g,JSON.stringify({up:describe(crossing),miss:describe(crossing.filter(r=>!r.grade)),down:rows.filter(r=>r.review&&r.score<70).length,equalWeight:summary(rows,r=>r.equalWeight)}));
 console.log(g,JSON.stringify({old,now,causes:causes(rows),improved:byId.filter(d=>d>0).length,worse:byId.filter(d=>d<0).length,lower:rows.filter(outcome).length}))
}
