// Offline v0.16 paired HRV ablation. No manufacturer input and no fitting.
'use strict';
const assert=require('node:assert/strict');
function pair(full,masked,reply){
 if(full.score===null)return null;
 assert.equal(masked.score,null);
 const lite=masked.calc?masked.calc.lite:masked.lite;
 if(!lite)return {held:true};
 const label=r=>r.question?'질문':r.main||'관찰';
 const opposite=(a,b)=>a.main==='산책'&&['휴식','수면','운동 조절'].includes(b.main);
 const a=full.question?reply(true):full,b=masked.question?reply(false):masked;
 return {oldError:Math.abs(full.score-lite.previousScore),oldGrade:full.grade===lite.previousGrade,
  oldMiss:full.score<70&&lite.previousScore>=70,oldFalse:full.score>=70&&lite.previousScore<70,
  falseLow:full.score>=70&&lite.score<70,changed:lite.adjustment>0,
  error:Math.abs(full.score-lite.score),bias:lite.score-full.score,
  grade:full.grade===lite.grade,same:label(full)===label(masked),
  opposite:opposite(a,b)||opposite(b,a),
  low:full.score<70,miss:full.score<70&&lite.score>=70}
}
function summary(items){
 const base=items.filter(Boolean),rs=base.filter(r=>!r.held),n=rs.length;
 const sum=k=>rs.reduce((s,r)=>s+Number(r[k]),0);
 if(!n)return {full:base.length,n,pass:false};
 const avg=k=>+(sum(k)/n).toFixed(4);
 return {full:base.length,n,mae:avg('error'),bias:avg('bias'),grade:avg('grade'),coach:avg('same'),
  oldMAE:avg('oldError'),oldGrade:avg('oldGrade'),oldMiss:sum('oldMiss'),oldFalse:sum('oldFalse'),falseLow:sum('falseLow'),changed:sum('changed'),
  opposite:sum('opposite'),low:sum('low'),miss:sum('miss'),
  pass:sum('error')<=5*n&&sum('grade')>=.8*n&&sum('same')>=.9*n&&sum('opposite')<.01*n}
}
module.exports={pair,summary};
if(require.main===module){
 const {analyze}=require('./mr1.cjs');
 const dates=Array.from({length:29},(_,i)=>new Date(Date.UTC(2029,2,1+i)).toISOString().slice(0,10));
 const fresh=process.argv.includes('--v17');
 let s=fresh?17901381:16083921;
 const rand=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296};
 const z=()=>Math.sqrt(-2*Math.log(1-rand()))*Math.cos(2*Math.PI*rand());
 const round=(x,res)=>Math.round(x/res)*res;
 const clip=(x,a,b)=>Math.max(a,Math.min(b,x));
 const signals={};
 for(const [field,kind,unit] of [['sleep','sleepDuration','min'],['rest','restingHeartRate','bpm'],['hrv','sleepRMSSD','ms'],['steps','steps','count'],['exercise','exerciseDuration','min']])
  signals[field]={field,kind,unit};
 const {hrv,...reduced}=signals;
 const all=[],byPattern=[[],[],[],[]];
 const devices17=[['L17-D',3,1,.05,7],['L17-E',8,3,.14,12],['L17-F',15,2,.21,18]];
 for(const [source,ds,dr,drop,noise] of fresh?devices17:[['L16-A',2,1,.02,4],['L16-B',12,2,.12,10],['L16-C',20,4,.24,20]]){
  const cases=[];
  for(let i=0;i<2400;i++){
   const pattern=i%4,base=49+rand()*30,usual=385+rand()*125,rmssd=32+rand()*47;
   const rows=[];
   for(let j=0;j<29;j++){
    const burden=z()+(pattern===3&&j>=24?1.3:0)+(fresh?.7*Math.sin(i+j/4):0);
    const sleep=usual-18*burden+z()*32+(pattern===2?(j%2?55:-55):0);
    const rest=base+2.5*burden+z()*1.65;
    const variability=rmssd+(pattern===1?z()*10:-5*burden+z()*5);
    if(j<28&&rand()<drop)continue;
    rows.push({date:dates[j],sleep:round(clip(sleep+z()*noise,215,660),ds),
      rest:round(clip(rest+z()*noise/10,40,99),dr),hrv:Math.round(clip(variability+z()*noise/5,11,180)),
      steps:Math.round(1000+rand()*14000),exercise:rand()<.7?0:30})
   }
   const payload={subject:'sim'+i,asOf:dates[28],profile:{source,date:'date',signals},rows};
   const noHRV={...payload,profile:{...payload.profile,signals:reduced},rows:rows.map(({hrv,...d})=>d)};
   const full=analyze(payload),masked=analyze(noHRV);
   const result=pair(full,masked,useFull=>analyze({...(useFull?payload:noHRV),feel:{fatigue:'보통'}}));
   all.push(result);cases.push(result);byPattern[pattern].push(result);
  }
  console.log(source,JSON.stringify(summary(cases)))
 }
 for(const [i,rs] of byPattern.entries())console.log('pattern',i,JSON.stringify(summary(rs)));
 console.log('all',JSON.stringify(summary(all)))
}
