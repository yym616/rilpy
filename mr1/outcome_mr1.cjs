// Prequential evaluation, chronological 28-day rolling history. No stored records.
const assert=require('node:assert/strict'),{analyze}=require('./mr1.cjs');
let seed=182465;
const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/2**32);
const date=i=>new Date(Date.UTC(2028,0,1+i)).toISOString().slice(0,10);
for(const [source,step,drop] of [['R18',1,.02],['B18',2,.12],['C18',4,.2]]){
 const signals={sleep:{kind:'sleepDuration',unit:'min',field:'s'},rest:{kind:'restingHeartRate',unit:'bpm',field:'r'}};
 if(source!=='C18')signals.hrv={kind:'sleepRMSSD',unit:'ms',field:'h'};
 const metrics={};
 for(let i=0;i<90;i++){
  const subject='demo'+i,rows=[],outcomes=[];
  const type=['steady','change','random'][i%3];
  const f=rand(),u=rand();
  for(let j=0;j<84;j++){
   const load=rand(),r={date:date(j),s:Math.round(490-80*load+20*rand()),r:step*Math.round((55+load*5+rand()*2)/step),h:Math.round(60-12*load+rand()*4)};
   if(rand()<drop)continue;
   rows.push(r);
   if(j<28)continue;
   const payload={rows,asOf:r.date,subject,profile:{source,date:'date',signals}};
   const before=analyze(payload),a=analyze({...payload,outcomes});
   for(const k of ['score','lite','main','action','question'])assert.deepEqual(a[k],before[k]);
   const flip=type==='change'&&j>=56;
   const event={subject,source,date:r.date,recordedOn:r.date,state:a.state.code,action:a.main,done:!!a.main&&rand()<.8,
    tired:rand()<(type==='random'?.5:flip?1-f:f),helpful:rand()<(type==='random'?.5:flip?1-u:u)};
   if(j>=56)for(const [key,label] of [['fatigue','tired'],['help','helpful']]){
    if(key==='help'&&!event.done)continue;
    const m=metrics[type+key]??={n:0,active:0,error:0};
    m.n++;m.active+=a.response[key]!==null;
    m.error+=((a.response[key]??.5)-Number(event[label]))**2
   }
   outcomes.push(event)
  }
 }
 console.log(source,Object.entries(metrics).map(([k,m])=>[k,m.n,m.active,+(m.error/m.n).toFixed(4)]))
}
