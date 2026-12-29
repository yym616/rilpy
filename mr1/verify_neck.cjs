'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const G=require('./geunbody.js');
const question='목이 뻐근한데 어떤 스트레칭을 해야 해?';
const answers={urgent:'no',injury:'no',ill:'no',history:'no',mild:'yes'},s={question,answers};
for(const [key] of G.checks){
 for(const v of [undefined,'unsure',true,'',answers[key]==='no'?'yes':'no']){
  const input={question,answers:{...answers,[key]:v}};
  assert.equal(G.sequence(input).length,0);
  assert.notEqual(G.query(input,{topic:'guide'}).status,'ready')
 }
}
for(const q of ['손목이 뻐근해','목 디스크인데 목 스트레칭','목이 뻐근하고 팔이 저려','넘어져 목이 뻐근','고관절','목이 뻐근하고 심한 두통','목이 뻐근하고 어지러워','발목 스트레칭','목이 뻐근하고 힘이 빠져'])assert.equal(G.sequence({question:q,answers}).length,0);
assert.equal(G.query(s,{topic:'guide'}).holdSeconds,2);
assert.equal(G.query({question},{topic:'guide'}).status,'screen');
assert.equal(G.query(s,{topic:'stop'}).status,'stop');
assert.throws(()=>G.query(s,{topic:'guide',answers,seconds:60}));
assert.throws(()=>G.query(s,{topic:'start'}));
assert.ok(!JSON.stringify(G.query(s,{topic:'guide'})).includes(question));
for(const choice of ['tilt','turn']){
 const seq=G.sequence({...s,choice});
 assert.equal(seq.reduce((n,a)=>n+a.seconds,0),53);
 assert.equal(seq.filter(a=>a.count&&a.seconds===2).length,4);
}
// Exercise the actual inline UI controller with a deterministic virtual clock.
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
const html=read('MR1_neck.html');
function element(){return {children:[],focus(){},append(...x){this.children.push(...x)},replaceChildren(){this.children=[]},click(){this.onclick()}}}
const els=Object.fromEntries([...html.matchAll(/ id="(\w+)"/g)].map(x=>[x[1],element()]));
const events={},spoken=[];let now=0,cb;
const document={getElementById:id=>els[id],createElement:element,addEventListener:(k,v)=>events[k]=v};
const context={document,window:{addEventListener(){},scrollTo(){},speechSynthesis:{getVoices:()=>[{lang:'ko-KR',localService:true,name:'test'}],addEventListener(){},cancel(){},speak:u=>spoken.push(u.text)}},SpeechSynthesisUtterance:class{constructor(t){this.text=t}},performance:{now:()=>now},setInterval:f=>{cb=f;return 1},clearInterval:()=>cb=null};
vm.runInNewContext(read('geunbody.js')+'\n'+html.split('<script>')[1].split('</script>')[0],context);
function start(){
 els.question.value=question;els.sound.checked=true;els.go.click();
 assert.equal(els.ready.hidden,true);
 els.screen.children.forEach((box,i)=>box.children[i===4?1:2].children[0].onchange());
 assert.equal(els.ready.hidden,false);els.turn.click();els.start.click()
}
function advance(seconds){for(let i=0;i<seconds*10;i++){now+=100;cb?.()}}
start();advance(11);assert.equal(els.clock.textContent,1);
document.hidden=true;events.visibilitychange();advance(8);assert.equal(els.clock.textContent,'Ⅱ');
document.hidden=false;els.pause.click();advance(1);els.end.click();assert.equal(cb,null);
els.reset.click();start();spoken.length=0;advance(53);
assert.equal(cb,null);assert.equal(els.heading.textContent,'코칭을 마쳤습니다');
assert.equal(spoken.filter(v=>v==='하나').length,4);
assert.equal(spoken.filter(v=>v==='둘').length,4);
console.log('PASS screening / tool contract / 2 routines / virtual speech and 53s timer / pause, resume, stop');
