// 규칙 학습 시험. 답을 아는 가상 데이터를 임시 폴더에 만들어 확인하고 지운다. 실제 기록은 쓰지 않는다.
const fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert/strict')
const {train,undo,paths}=require('./train_mr1.cjs'),MR1=require('./mr1.cjs')
const root=fs.mkdtempSync(path.join(os.tmpdir(),'mr1-train-')),date=i=>new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10)
const permit={source:'가상',approvedBy:'시험',date:'2026-12-29',training:true}
// truth: 실제 컨디션이 수면·HRV·심박에 얼마나 좌우되는지. null이면 컨디션은 신호와 무관하다.
function make(name,{people,truth,seed=7,days=40,allow=permit,head='person,date,sleep_min,rest_bpm,hrv_ms,condition,group'}){
 let s=seed;const rand=()=>((s=Math.imul(1664525,s)+1013904223>>>0)/2**32),normal=()=>Math.sqrt(-2*Math.log(rand()+1e-12))*Math.cos(2*Math.PI*rand())
 const data=path.join(root,name),dir=path.join(data,'가상자료'),rows=[head];fs.mkdirSync(dir,{recursive:true})
 for(let p=0;p<people;p++){const base=[430+40*rand(),55+12*rand(),35+30*rand(),5+2*rand()]
  for(let i=0;i<days;i++){const z=[normal(),normal(),normal()],y=truth?truth[0]*z[0]+truth[1]*z[1]-truth[2]*z[2]+.5*normal():normal()
   rows.push(['P'+p,date(i),Math.round(base[0]+40*z[0]),Math.round(base[1]+3*z[2]),Math.round(base[2]+7*z[1]),Math.max(0,Math.min(10,Math.round(base[3]+1.6*y))),p%2?'가':'나'].join(','))}}
 fs.writeFileSync(path.join(dir,'기록.csv'),'\uFEFF'+rows.join('\r\n'));if(allow)fs.writeFileSync(path.join(dir,'허가.json'),JSON.stringify(allow))
 return {data,rules:path.join(root,name+'.json'),today:'2026-12-29'}
}
try{
 // 1. 컨디션이 HRV에 크게 좌우되는 자료: HRV 비중이 커지고 처음 보는 사람에게도 더 잘 맞아야 한다.
 const a=make('hrv',{people:140,truth:[.15,1,.15]}),r=train(a)
 assert.equal(r.status,'교체');const w=r.changes[0];assert(w.pass&&w.to.hrv>.5&&w.to.sleep<.4,JSON.stringify(w));assert(w.after>w.before+.02)
 const saved=JSON.parse(fs.readFileSync(a.rules,'utf8'));assert.deepEqual(MR1.setRules(saved).weights,saved.weights)
 assert(Math.abs(Object.values(saved.weights).reduce((x,y)=>x+y,0)-1)<1e-9);MR1.setRules(null)
 console.log('학습:',JSON.stringify(w.from),'→',JSON.stringify(w.to),'| 정답률',w.before.toFixed(3),'→',w.after.toFixed(3),'| 기준',JSON.stringify(saved.cut))
 // 2. 새 데이터가 더 들어오면 그 값에서 이어서 배운다. 되돌리면 이전 규칙으로 돌아간다.
 const b=make('sleep',{people:140,truth:[1,.15,.15],seed:99}),r2=train({...b,rules:a.rules});assert(r2.changes[0].pass&&r2.changes[0].to.sleep>r2.changes[0].from.sleep+.1)
 assert.match(undo(a.rules),new RegExp(saved.version));assert.deepEqual(JSON.parse(fs.readFileSync(a.rules,'utf8')),saved);undo(a.rules);assert(!fs.existsSync(a.rules))
 // 한 신호만 중요해도 허용 범위를 넘지 않는다.
 const c=make('one',{people:420,truth:[1,0,0],days:26}),r3=train(c),only=r3.changes[0].to;assert(r3.changes[0].pass&&only.sleep<=.8&&only.hrv>=.05&&only.rest>=.05,JSON.stringify(only));MR1.setRules(r3.next);MR1.setRules(null)
 // 3. 신호와 무관한 자료로는 바꾸지 않는다.
 for(const seed of [3,21]){const n=make('noise'+seed,{people:140,truth:null,seed}),x=train(n);assert.equal(x.status,'유지',JSON.stringify(x.changes));assert(!fs.existsSync(n.rules))}
 // 4. 사람이 적거나, 허가가 없거나, 개인정보가 있으면 배우지 않는다.
 assert.equal(train(make('few',{people:12,truth:[0,1,0]})).status,'부족')
 for(const [i,allow] of [null,{...permit,training:false},{...permit,approvedBy:''}].entries()){const x=train(make('deny'+i,{people:3,truth:[0,1,0],allow}));assert.equal(x.skipped.length,1);assert.equal(x.days,0)}
 const bad=(name,edit,want)=>{const o=make(name,{people:2,truth:[0,1,0]}),f=path.join(o.data,'가상자료','기록.csv');fs.writeFileSync(f,edit(fs.readFileSync(f,'utf8')));assert.throws(()=>train(o),want)}
 bad('name',t=>t.replace('group','이름'),/개인정보/);bad('phone',t=>t.replace('P0,','010-'+'1234-5678,'),/가명/);bad('range',t=>t.replace(/,\d+,나/,',55,나'),/0~10/)
 // 5. 허용 범위를 벗어난 규칙은 엔진이 받지 않는다.
 const ok=MR1.initialRules;for(const x of [{...ok,weights:{sleep:.9,hrv:.05,rest:.05}},{...ok,weights:{sleep:.5,hrv:.5,rest:.5}},{...ok,cut:{...ok.cut,sleep:300}},{...ok,cut:{...ok.cut,rest:NaN}},{...ok,version:''}])assert.throws(()=>MR1.setRules(x))
 // 실제 폴더의 규칙은 시험이 건드리지 않는다.
 assert(!paths.rules.startsWith(root))
 console.log('PASS learned rules, unseen people, noise rejected, consent, private columns, safety, undo')
}finally{fs.rmSync(root,{recursive:true,force:true})}
