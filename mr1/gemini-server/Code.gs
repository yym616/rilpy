// 릴피 Gemini 서버 v4
// 규칙·말투·모델·호출 한도는 GitHub의 rules.json에서 읽는다. rules.json만 고치면 다시 배포할 필요가 없다.
// 이 파일에는 바뀌면 안 되는 것만 둔다: 키 보관, 개인정보 차단, 한도의 최댓값.
const RULES_URL='https://raw.githubusercontent.com/yym616/rilpy/main/rules.json';
const RULES_SECONDS=300;

function cleanRilpy(s){return s.normalize('NFKC').toLowerCase().replace(/[\s\u200B-\u200D\uFEFF]/g,'')}
function privateRilpy(s){
 return /@|https?:|www\.|(?:\d[^\d가-힣a-z]*){6}|[a-z0-9_-]{20}|010|api.?key|비번|비밀번호|계좌|연락처|주민|회사|기밀|주소|이메일|전화|학교명|실명|내이름|학번|이름은|아이디|access.?token|password|e-?mail|phone|[<>{}\\]/i.test(cleanRilpy(s))
}
// 참고 페이지는 두 공식 건강 사이트로 고정한다. rules.json에는 'nhs:' 또는 'med:' 뒤 경로만 적는다.
const SOURCE_SITES={nhs:['https://www.nhs.uk/','영국 NHS'],med:['https://medlineplus.gov/','미국 MedlinePlus']};
function sourceRule(x){
 const [match,title,at]=x,m=/^(nhs|med):([a-z0-9\/.-]{1,150})$/.exec(at);
 if(!m||m[2].includes('..')||m[2].startsWith('/')||typeof title!=='string'||!/^[가-힣A-Za-z0-9 ·]{1,30}$/.test(title)||typeof match!=='string'||match.length<2||match.length>200||new RegExp(match).test(''))throw Error('source');
 return {match:new RegExp(match),title:SOURCE_SITES[m[1]][1]+' · '+title,url:SOURCE_SITES[m[1]][0]+m[2]};
}
function sourceRilpy(s,r){const v=cleanRilpy(s);return r.sources.find(x=>x.match.test(v))||null}
function blockedReply(s,r){return privateRilpy(s)||r.outputBlock.test(cleanRilpy(s))}
function parseRules(raw){
 const r=JSON.parse(raw),limit=(v,max)=>{if(!Number.isInteger(v)||v<1)throw Error('limit');return Math.min(v,max)};
 const pattern=v=>{if(typeof v!=='string'||v.length<2||v.length>4000||new RegExp(v).test(''))throw Error('pattern');return new RegExp(v)};
 if(typeof r.version!=='string'||!/^[\w.-]{1,40}$/.test(r.version))throw Error('version');
 return {version:r.version,
  restricted:pattern(r.restricted),ruleOnly:pattern(r.ruleOnly),followUp:pattern(r.followUp),topics:pattern(r.topics),
  maxQuestion:limit(r.maxQuestion,300),maxReply:limit(r.maxReply,500),
  outputBlock:pattern(r.outputBlock||r.restricted),sources:(r.sources||[]).map(sourceRule),
  model:r.model,systemInstruction:r.systemInstruction,maxOutputTokens:r.maxOutputTokens,perMinute:r.perMinute,perDay:r.perDay};
}
function restrictedRilpy(s,r){return privateRilpy(s)||r.restricted.test(cleanRilpy(s))}
function isReplyRilpy(s,r){return r.followUp.test(cleanRilpy(s))}
function allowedRilpy(s,prev,r){
 if(typeof s!=='string'||typeof prev!=='string'||s.length>r.maxQuestion||prev.length>r.maxReply||restrictedRilpy(s,r)||restrictedRilpy(prev,r))return false;
 const v=cleanRilpy(s);
 if(v.length<2||!/^[가-힣ㄱ-ㅎㅏ-ㅣa-z0-9 .,!?~"'·:()…\-]+$/i.test(s.normalize('NFKC'))||!/[\uac00-\ud7a3]/.test(v))return false;
 if(r.ruleOnly.test(v))return false;
 return prev?isReplyRilpy(s,r):r.topics.test(v)
}

function respond_(status,text,source){
 return ContentService.createTextOutput(JSON.stringify(text?(source?{status,text,source:{title:source.title,url:source.url}}:{status,text}):{status})).setMimeType(ContentService.MimeType.JSON);
}
function serverRules_(raw){
 const r=parseRules(raw),limit=(v,max)=>{if(!Number.isInteger(v)||v<1)throw Error('limit');return Math.min(v,max)};
 if(!/^gemini-[\w.-]{1,60}$/.test(r.model)||typeof r.systemInstruction!=='string'||r.systemInstruction.length<20||r.systemInstruction.length>3000)throw Error('model');
 r.maxOutputTokens=limit(r.maxOutputTokens,400);r.perMinute=limit(r.perMinute,15);r.perDay=limit(r.perDay,500);
 return r;
}
// 새 규칙이 깨져 있거나 GitHub에 연결되지 않으면 마지막 정상 규칙을 쓴다. 그것도 없으면 호출하지 않는다.
function loadRules_(p){
 const cache=CacheService.getScriptCache(),hit=cache.get('rules');
 if(hit)return serverRules_(hit);
 let raw=null;
 try{
  const res=UrlFetchApp.fetch(RULES_URL,{muteHttpExceptions:true,followRedirects:false});
  if(res.getResponseCode()===200){
   const text=res.getContentText();serverRules_(text);
   const small=JSON.stringify(JSON.parse(text));
   if(p.getProperty('rules')!==small)p.setProperty('rules',small);
   raw=small;
  }
 }catch(_){}
 raw=raw||p.getProperty('rules');
 if(!raw)throw Error('rules');
 const r=serverRules_(raw);cache.put('rules',raw,RULES_SECONDS);return r;
}
function doGet(){
 let version='none';
 try{version=loadRules_(PropertiesService.getScriptProperties()).version}catch(_){}
 return ContentService.createTextOutput(JSON.stringify({status:'rilpy-v4',rules:version})).setMimeType(ContentService.MimeType.JSON);
}
function reserve_(p,r){
 const lock=LockService.getScriptLock();
 if(!lock.tryLock(1800))return false;
 try{
  const now=Date.now(),day=Utilities.formatDate(new Date(now),'Asia/Seoul','yyyy-MM-dd');
  const last=JSON.parse(p.getProperty('usage')||'{}');
  const n=last.day===day?last.n:0, times=(last.times||[]).filter(t=>now-t<60000);
  if(n>=r.perDay||times.length>=r.perMinute||Number(p.getProperty('cooldown'))>now)return false;
  p.setProperty('usage',JSON.stringify({day,n:n+1,times:times.concat(now)}));return true
 }finally{lock.releaseLock()}
}
function doPost(e){
 try{
  if(!e||!e.postData||e.postData.length>3000)return respond_('blocked');
  const q=JSON.parse(e.postData.contents),keys=q?Object.keys(q).sort().join(','):'';
  // 뒤쪽 조건은 새로고침하지 않은 이전 화면용이다.
  if(!((keys==='mode,prev,text'&&q.mode==='auto-v2')||(keys==='consent,prev,text'&&q.consent==='kr-adult-demo-v1')))return respond_('blocked');
  const p=PropertiesService.getScriptProperties(),r=loadRules_(p);
  if(!allowedRilpy(q.text,q.prev,r))return respond_('blocked');
  const key=(p.getProperty('GEMINI_API_KEY')||'').trim();
  if(!key)return respond_('disabled');
  if(!reserve_(p,r))return respond_('limit');
  const source=sourceRilpy(q.text,r),input=JSON.stringify(q.prev?{lastReply:q.prev,question:q.text}:{question:q.text});
  const call=page=>UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/interactions',{
   method:'post',contentType:'application/json',headers:{'x-goog-api-key':key,'Api-Revision':'2026-05-20'},
   followRedirects:false,muteHttpExceptions:true,payload:JSON.stringify(Object.assign({
   model:r.model,store:false,
   generation_config:{thinking_level:'minimal',max_output_tokens:r.maxOutputTokens},
   system_instruction:r.systemInstruction,
   input:page?input+'\n참고 페이지: '+page.url:input
  },page?{tools:[{type:'url_context'}]}:{}))});
  // 참고 페이지 때문에 실패하면 페이지 없이 한 번만 다시 묻는다.
  let res=call(source),page=source;
  if(source&&![200,429].includes(res.getResponseCode())){page=null;res=call(null)}
  const code=res.getResponseCode();
  if(code===429){p.setProperty('cooldown',String(Date.now()+60000));return respond_('limit')}
  if(code!==200)return respond_([400,401,403,404].includes(code)?'config'+code:'unavailable');
  const data=JSON.parse(res.getContentText());
  const read=!!page&&(data.steps||[]).some(x=>x.type==='url_context_result'&&/"status":"(url_retrieval_status_)?success"/i.test(JSON.stringify(x)));
  const text=(data.steps||[]).filter(x=>x.type==='model_output').flatMap(x=>x.content||[]).filter(x=>x.type==='text').map(x=>x.text).join(' ').trim();
  if(!text||text.length>r.maxReply||/SKIP|https?:|[<>]|[a-z0-9_-]{28,}/i.test(text)||blockedReply(text,r))return respond_('blocked');
  return respond_('ok',text,read?page:null);
 }catch(_){return respond_('unavailable')}
}
