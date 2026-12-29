// MR-1 규칙 학습. 데이터 폴더의 기록으로 점수 비중 3개와 판정 기준 3개를 다시 정한다.
// 순서: 허가·개인정보 확인 → 사람 단위로 학습용/시험용 분리 → 학습 → 처음 보는 사람에게 시험 → 통과한 값만 교체
// 실행: MR1_학습.cmd (되돌리기: MR1_학습.cmd --undo). 외부 패키지와 네트워크를 쓰지 않는다.
'use strict'
const fs=require('fs'),path=require('path'),crypto=require('crypto'),MR1=require('./mr1.cjs')
const keys=['sleep','hrv','rest'],names={sleep:'수면',hrv:'HRV',rest:'안정 심박'}
const paths={data:path.join(__dirname,'..','학습데이터'),rules:path.join(__dirname,'learned_rules.json')}
// 아래 값은 설계값이다. 사람 수가 부족하면 학습하지 않고, 적을수록 지금 규칙에 가깝게 둔다.
const need={train:60,test:30,days:10},shrinkPeople=30,minGain=.01,groupDrop=.02,groupPeople=5
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length,clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const sha=s=>crypto.createHash('sha256').update(s).digest()

// ── 1. 데이터 읽기 ──
const columns=['person','date','sleep_min','rest_bpm','hrv_ms','condition'],optional=['source','group']
function readCsv(file){
 const lines=fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'').split(/\r?\n/).filter(l=>l.trim()),name=path.basename(file)
 const head=(lines.shift()||'').split(',').map(s=>s.trim())
 const extra=head.filter(h=>!columns.includes(h)&&!optional.includes(h)),miss=columns.filter(c=>!head.includes(c))
 // 이름·연락처 같은 열이 섞이지 않도록 정해진 열만 받는다.
 if(extra.length)throw Error(name+': 쓰지 않는 열이 있어 읽지 않았습니다. 개인정보일 수 있으니 지워 주세요: '+extra.join(', '))
 if(miss.length)throw Error(name+': 필요한 열이 없습니다: '+miss.join(', '))
 return lines.map((l,i)=>{
  const c=l.split(',').map(s=>s.trim()),r=Object.fromEntries(head.map((h,j)=>[h,c[j]??''])),at=name+' '+(i+2)+'번째 줄: '
  if(c.length!==head.length)throw Error(at+'칸 수가 맞지 않습니다.')
  if(!/^[A-Za-z0-9_-]{1,40}$/.test(r.person)||/^01\d{8,9}$|^\d{6}-?\d{7}$/.test(r.person.replace(/-/g,'')))throw Error(at+'person에는 P001 같은 가명만 쓸 수 있습니다.')
  for(const k of ['sleep_min','rest_bpm','hrv_ms','condition']){r[k]=r[k]===''?null:Number(r[k]);if(r[k]!==null&&!Number.isFinite(r[k]))throw Error(at+k+'이(가) 숫자가 아닙니다.')}
  if(r.condition!==null&&(r.condition<0||r.condition>10))throw Error(at+'condition은 0~10이어야 합니다.')
  return r
 })
}
// 자료마다 허가.json의 training이 true여야 학습에 쓴다.
function loadData(folder){
 const rows=[],used=[],skipped=[]
 for(const e of fs.existsSync(folder)?fs.readdirSync(folder,{withFileTypes:true}):[]){
  if(!e.isDirectory()||e.name.startsWith('_'))continue
  const dir=path.join(folder,e.name),permit=path.join(dir,'허가.json')
  let p=null;try{p=JSON.parse(fs.readFileSync(permit,'utf8').replace(/^\uFEFF/,''))}catch{}
  if(p?.training!==true||!p.source||!p.approvedBy||!p.date){skipped.push(e.name+': 허가.json에 AI 학습 허가가 확인되지 않음');continue}
  const files=fs.readdirSync(dir).filter(f=>/\.csv$/i.test(f))
  for(const f of files)for(const r of readCsv(path.join(dir,f)))rows.push({...r,person:e.name+'/'+r.person})
  used.push(e.name+' · 파일 '+files.length+'개')
 }
 return {rows,used,skipped}
}

// ── 2. 엔진으로 하루씩 분석해 학습 입력 만들기 (그날 이전 기록만 기준으로 쓴다) ──
const profile=source=>({source,date:'date',signals:{sleep:{field:'sleep_min',kind:'sleepDuration',unit:'min'},rest:{field:'rest_bpm',kind:'restingHeartRate',unit:'bpm'},hrv:{field:'hrv_ms',kind:'sleepRMSSD',unit:'ms'}}})
function prepare(rows){
 const people=new Map()
 for(const r of rows){const k=r.person+'|'+(r.source||'기본');if(!people.has(k))people.set(k,{id:r.person,source:r.source||'기본',group:r.group||'',rows:[]});people.get(k).rows.push(r)}
 const out=[]
 for(const p of people.values()){
  const plain=p.rows.map(r=>({date:r.date,sleep_min:r.sleep_min,rest_bpm:r.rest_bpm,hrv_ms:r.hrv_ms})),days=[]
  for(const r of p.rows){
   if(r.condition===null)continue
   const b=MR1.analyze({profile:profile(p.source),rows:plain,subject:p.id,asOf:r.date}).basis
   if(b)days.push({y:r.condition,x:keys.map(k=>b.parts[k]),change:b.change})
  }
  if(days.length<need.days||new Set(days.map(d=>d.y)).size<2)continue
  const my=mean(days.map(d=>d.y)),sd=Math.sqrt(mean(days.map(d=>(d.y-my)**2))),mx=keys.map((_,j)=>mean(days.map(d=>d.x[j])))
  // 사람마다 점수를 후하게 주는 정도가 달라, 본인의 평소와 비교한다.
  for(const d of days){d.cy=d.y-my;d.cx=d.x.map((v,j)=>v-mx[j]);d.hard=d.y<=my-.5*sd}
  // 같은 사람은 데이터가 늘어도 항상 같은 쪽에 남는다. 시험용 사람은 학습에 쓰지 않는다.
  out.push({id:p.id,group:p.group||p.source,test:sha(p.id)[0]%10<3,days})
 }
 return out
}

// ── 3. 학습 ──
// 비중: 예측 = 세 점수 × 비중. 오차 제곱을 줄이는 쪽으로 비중을 조금씩 고치는 일을 반복한다(경사하강법).
function learnWeights(people,now){
 const G=[[0,0,0],[0,0,0],[0,0,0]],h=[0,0,0]
 for(const p of people)for(const d of p.days)for(let i=0;i<3;i++){h[i]+=d.cx[i]*d.cy/p.days.length/people.length;for(let j=0;j<3;j++)G[i][j]+=d.cx[i]*d.cx[j]/p.days.length/people.length}
 const rate=1/(G[0][0]+G[1][1]+G[2][2]||1);let c=keys.map(k=>now[k]/10)
 for(let n=0;n<3000;n++)c=c.map((v,i)=>Math.max(0,v-rate*(G[i].reduce((s,g,j)=>s+g*c[j],0)-h[i])))
 const sum=c.reduce((a,b)=>a+b,0);if(!(sum>1e-9))return {...now}
 const s=people.length/(people.length+shrinkPeople),[a,b]=MR1.ruleLimits.weights.sleep
 let w=keys.map((k,i)=>clamp((1-s)*now[k]+s*c[i]/sum,a,b))
 // 한 신호가 상한을 넘으면 넘친 만큼 나머지 둘에 똑같이 나눈다.
 const top=w.findIndex(v=>v/w.reduce((x,y)=>x+y,0)>b),total=w.reduce((x,y)=>x+y,0);w=w.map((v,i)=>top<0?v/total:i===top?b:Math.max(a,v/total))
 if(top>=0){const rest=1-b,others=w.reduce((x,v,i)=>i===top?x:x+v,0);w=w.map((v,i)=>i===top?v:v+(rest-others)/2)}
 w=w.map(v=>Math.round(v*1000)/1000);const big=w.indexOf(Math.max(...w));w[big]=Math.round((1-w.reduce((x,v,i)=>i===big?x:x+v,0))*1000)/1000
 return Object.fromEntries(keys.map((k,i)=>[k,w[i]]))
}
// 두 날 중 본인이 더 좋았다고 한 날에 더 높은 점수를 줬는지의 비율. 0.5는 찍는 수준이다.
function orderRate(p,w){let hit=0,n=0;const s=p.days.map(d=>keys.reduce((a,k,i)=>a+w[k]*d.x[i],0))
 for(let i=0;i<s.length;i++)for(let j=0;j<i;j++){const dy=p.days[i].y-p.days[j].y;if(!dy)continue;n++;const v=(s[i]-s[j])*dy;hit+=v>1e-9?1:v<-1e-9?0:.5}
 return n?hit/n:null}
// 힘든 날은 힘들다고, 아닌 날은 아니라고 맞힌 비율의 평균.
function cutRate(p,k,cut){let a=0,an=0,b=0,bn=0;for(const d of p.days){const hit=d.change[k]>=cut;if(d.hard){an++;a+=hit}else{bn++;b+=!hit}}return an&&bn?(a/an+b/bn)/2:null}
function learnCut(people,k,now){
 const [a,b]=MR1.ruleLimits.cut[k],step=k==='sleep'?5:.05;let best=now,top=-1
 for(let c=a;c<=b+1e-9;c+=step){const v=mean(people.map(p=>cutRate(p,k,c)).filter(x=>x!==null));if(v>top+1e-9){top=v;best=c}}
 const s=people.length/(people.length+shrinkPeople),v=(1-s)*now+s*best
 return clamp(k==='sleep'?Math.round(v):Math.round(v*100)/100,a,b)
}

// ── 4. 처음 보는 사람에게 시험 ──
function judge(test,before,after){
 const rows=test.map(p=>({group:p.group,a:before(p),b:after(p)})).filter(r=>r.a!==null&&r.b!==null)
 if(rows.length<need.test)return {pass:false,why:'시험할 사람이 부족함'}
 // 네 값을 한꺼번에 시험하므로 우연히 통과하지 않게 평균 차이가 표준오차의 3.1배를 넘어야 한다.
 const diff=rows.map(r=>r.b-r.a),gain=mean(diff),low=gain-3.1*Math.sqrt(diff.reduce((s,v)=>s+(v-gain)**2,0)/(diff.length-1)/diff.length),out={before:mean(rows.map(r=>r.a)),after:mean(rows.map(r=>r.b)),gain,low,people:rows.length}
 for(const g of new Set(rows.map(r=>r.group))){const v=rows.filter(r=>r.group===g);if(v.length>=groupPeople&&mean(v.map(r=>r.b-r.a))<-groupDrop)return {...out,pass:false,why:'‘'+g+'’ 집단에서 더 나빠짐'}}
 return gain<minGain?{...out,pass:false,why:'나아진 폭이 작음'}:low<=0?{...out,pass:false,why:'우연일 수 있음'}:{...out,pass:true}
}
// 규칙이 바뀌어도 안전 동작은 같아야 한다.
function safety(next){
 const date=i=>new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10),wave=[0,1,-1,2,0,-2,1]
 const hist=Array.from({length:28},(_,i)=>({date:date(i),sleep_min:480+wave[i%7]*12,rest_bpm:60+wave[(i*3+2)%7],hrv_ms:50-wave[(i*3+2)%7]*2+wave[i%7]}))
 const cases=[{sleep_min:290,rest_bpm:60,hrv_ms:50},{sleep_min:480,rest_bpm:68,hrv_ms:35},{sleep_min:300,rest_bpm:67,hrv_ms:36},{sleep_min:480,rest_bpm:110,hrv_ms:50},{sleep_min:480,rest_bpm:60,hrv_ms:400}]
 const run=()=>cases.map(c=>{const r=MR1.analyze({profile:profile('s'),rows:[...hist,{date:date(28),...c}],subject:'s',asOf:date(28)});return [r.main,r.extra,r.alert,r.action]})
 try{MR1.setRules(null);const a=run();MR1.setRules(next);return JSON.stringify(a)===JSON.stringify(run())}finally{MR1.setRules(null)}
}

const readRules=file=>fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):null
function train({data=paths.data,rules:file=paths.rules,today=new Date().toLocaleDateString('sv-SE'),save=true}={}){
 const saved=readRules(file),now=saved||MR1.initialRules
 MR1.setRules(null)
 const {rows,used,skipped}=loadData(data),people=prepare(rows),learn=people.filter(p=>!p.test),test=people.filter(p=>p.test)
 const count=a=>new Set(a.map(p=>p.id)).size,result={used,skipped,train:count(learn),test:count(test),days:people.reduce((s,p)=>s+p.days.length,0),now,changes:[],applied:false}
 if(result.train<need.train||result.test<need.test)return {...result,status:'부족',message:'쓸 수 있는 사람이 부족합니다. 학습용 '+result.train+'/'+need.train+'명, 시험용 '+result.test+'/'+need.test+'명'}
 const next={weights:{...now.weights},cut:{...now.cut}}
 const w=learnWeights(learn,now.weights),jw=judge(test,p=>orderRate(p,now.weights),p=>orderRate(p,w))
 result.changes.push({name:'점수 비중',from:now.weights,to:w,...jw});if(jw.pass)next.weights=w
 for(const k of keys){const c=learnCut(learn,k,now.cut[k]),j=c===now.cut[k]?{pass:false,why:'지금 값과 같음'}:judge(test,p=>cutRate(p,k,now.cut[k]),p=>cutRate(p,k,c))
  result.changes.push({name:names[k]+' 판정 기준',from:now.cut[k],to:c,...j});if(j.pass)next.cut[k]=c}
 if(!result.changes.some(c=>c.pass))return {...result,status:'유지',message:'지금 규칙보다 확실히 나은 값이 없어 바꾸지 않았습니다.'}
 next.version=today+'.'+sha(JSON.stringify([next.weights,next.cut])).toString('hex').slice(0,6)
 if(!safety(next))return {...result,status:'중단',message:'안전 시험 결과가 달라져 바꾸지 않았습니다.'}
 next.date=today;next.data={people:result.train+result.test,days:result.days,sources:used}
 next.tests=result.changes.filter(c=>c.pass).map(({name,before,after,people})=>({name,before,after,people}));next.previous=saved
 if(save)fs.writeFileSync(file,JSON.stringify(next,null,1)+'\n')
 return {...result,next,applied:save,status:'교체',message:'시험을 통과한 규칙으로 바꿨습니다. 새 버전 '+next.version}
}
function undo(file=paths.rules){
 const r=readRules(file);if(!r)return '되돌릴 규칙이 없습니다. 처음 값을 쓰고 있습니다.'
 if(r.previous)fs.writeFileSync(file,JSON.stringify(r.previous,null,1)+'\n');else fs.unlinkSync(file)
 return '이전 규칙으로 되돌렸습니다: '+(r.previous?.version||'초기값')
}
module.exports={train,undo,loadData,paths}

if(require.main===module)try{
 if(process.argv.includes('--undo'))console.log(undo())
 else{
  const r=train(),pct=x=>(100*x).toFixed(1)+'%',show=v=>typeof v==='object'?keys.map(k=>names[k]+' '+Math.round(v[k]*1000)/10+'%').join(' · '):String(v)
  console.log('사용한 자료: '+(r.used.join(', ')||'없음'));for(const s of r.skipped)console.log('제외한 자료: '+s)
  for(const c of r.changes)console.log('\n['+(c.pass?'교체':'유지')+'] '+c.name+'\n  지금: '+show(c.from)+'\n  학습: '+show(c.to)+(c.before===undefined?'':'\n  처음 보는 사람 '+c.people+'명에게 시험: '+pct(c.before)+' → '+pct(c.after))+(c.why?'\n  이유: '+c.why:''))
  console.log('\n'+r.message);if(r.applied)console.log('릴피에 반영하려면 결과를 확인한 뒤 릴피_올리기.cmd를 실행하세요.')
 }
}catch(e){console.error('\n[중단] '+e.message);process.exitCode=1}
