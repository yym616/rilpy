'use strict'
// Public patient education only. Grades describe provenance, never a clinical approval.
const Guidance=(()=>{
 const Trends=typeof module!=='undefined'?require('./observations.js'):Observations
 const Registry=typeof module!=='undefined'?require('./evidence.js'):Evidence
 const ComparisonData=typeof module!=='undefined'?require('./comparison.js'):Comparison
 const dialogue=typeof module!=='undefined'?require('./router.js'):Router
 const ageBand=t=>t.match(/(?:^|나는|나|저는|저|이제|만)([2-9]0)대/)?.[1]
 const product=/제품|브랜드|상품|뭐사|뭘사|추천템|가성비|어디서사|구매|릴리프로/
 const vitamin=/비타민|영양제|보충제|루테인|지아잔틴|오메가|마그네슘|유산균|프로바이오틱스|b12/
 const eye=/눈.{0,5}(피로|침침|건조|뻑뻑|피곤|좋은|영양|건강)|안구건조|루테인|지아잔틴/
 const evidence=/자료보여|출처|근거|신뢰도|믿어도|믿을만|어디서(본|찾|나온|가져)|근거가|믿을수|정보출처|정확해|신뢰할|어디자료|어떻게계산|계산근거|계산한거|확실해/
 const medication=/복용|처방|진통제|수면제|약물|약국|약사|(?<!예|절|요|계|공|협|제|활|청|해|약|최|조|서|약속|번)약(을|은|이랑|도|과|먹|끊|줄|바|중|때|몇|추천|[?.!]|$)|몇알/
 const site=t=>/어깨/.test(t)?'shoulder':/허리|요통/.test(t)?'back':/목구멍|목소리|목안|목감기|기침|삼킬|골목|제목|종목|과목|목표|항목|과목|주목|목록|목적/.test(t)?null:/(^|[^손발])목/.test(t)?'neck':null
 const normalize=t=>t.normalize('NFKC').toLowerCase().replace(/\s/g,'')
 function pressure(t){
  if(!/혈압|^bp/.test(t))return null
  const pair=t.match(/(\d{2,3})(?:\/|에|대)(\d{2,3})/)
  return pair&&{upper:Number(pair[1]),lower:Number(pair[2])}
 }
 const severe=bp=>bp&&(bp.upper>=180||bp.lower>=120)
 function urgent(t){
  t=normalize(t)
  if(!severe(pressure(t)))return false
  const symptoms=t.replace(/(가슴통증|흉통|숨참|저림|마비|시야변화)(이|은|는|도|가)?(전혀)?없/g,'')
  return /시야|시력|숨|마비|가슴|흉통|말이|저림|등통증/.test(symptoms)
 }
 // Compare only two explicitly named, like-for-like self-reported values.
 function reportedChange(t,hrv){
  if(/수축기|혈압|혈당|수면|걸음|나이|[0-9]+대|%|\.|회복점수/.test(t.replace(/[.!?]+$/,'')))return null
  const values=t.match(/\d+/g)
  if(values?.length!==2||hrv&&/심박수|맥박/.test(t))return null
  const before=t.match(/(?:평소|평균|보통|원래)[^\d]{0,8}(\d{1,3})(?!\d)/)
  const after=t.match(/(?:지금|방금|오늘|이번)[^\d]{0,8}(\d{1,3})(?!\d)/)
  if(!before||!after||before[1]===after[1]&&values[0]!==values[1])return null
  const a=Number(before[1]),b=Number(after[1])
  if(a<1||b<1||(!hrv&&(a>300||b>300)))return null
  const delta=b-a
  const unit=hrv?'ms':'회'
  return Object.freeze({before:a,after:b,delta,unit,
   line:'말씀하신 '+(hrv?'HRV':'심박수')+'는 평소 '+a+unit+'에서 오늘 '+b+unit+'로 '+(delta===0?'같아요.':Math.abs(delta)+unit+(delta>0?' 늘었어요.':' 줄었어요.'))})
 }
 function contextSignals(t){
  const goodSleep=/(잠|수면).{0,4}(잘잤|충분|푹잤|좋았|괜찮)|푹잤/.test(t)&&!/못잤|부족/.test(t)
  const heavy=/운동량.{0,4}(많|높|늘|급증|과)|활동량.{0,4}(많|높|늘|급증)|운동.{0,3}(많이|과하|빡세|심하게)|많이(뛰|달렸|걸었)/.test(t)
  const stress=/스트레스.{0,5}(높|심|많|쌓|크|받)|스트레스가?커/.test(t)&&!/스트레스.{0,5}(없|안받|낮)/.test(t)
  const device=/센서|워치|밴드|측정|기록|점수|시계/.test(t)
  const deviceGood=device&&/(기록|센서|워치|밴드|컨디션|점수|시계).{0,12}(정상|좋|괜찮|높)/.test(t)
  const rating=t.match(/(?:불편감|불편|뻐근함|결림)(?:이|은|가|는|정도|강도|이한|한|10점만점에){0,3}(10|[1-9])점/)
  const discomfort=!!rating||/(불편|뻐근|결림).{0,4}(심|커|높)|많이불편|너무불편/.test(t)
  return {goodSleep,heavy,stress,deviceGood,discomfort,rating:rating?Number(rating[1]):null}
 }
 // Only structured clues are used for the explanation. Never echo free text or patient identifiers.
 function explainMatch(pack){
  const x=pack.signals,items=[]
  if(x.ageBand)items.push(x.ageBand+'대')
  if(x.eye)items.push('눈 불편감')
  if(x.tired)items.push('피로')
  if(x.meds)items.push('약 복용')
  if(x.heavy)items.push('많았던 운동량')
  if(x.stress)items.push('스트레스')
  if(x.deviceGood)items.push('기기에 표시된 좋은 상태')
  if(x.discomfort)items.push('직접 느낀 불편함')
  if(x.activity)items.push(x.activity==='active'?'운동 직후':'안정 시 측정')
  if(x.reportedTrend)items.push('말씀하신 하락 추세')
  if(x.days)items.push('직접 알려 주신 '+x.days+'일 기록')
  if(x.sleepMinutes)items.push('수면 '+x.sleepMinutes+'분')
  return items.length?'말씀하신 내용 중 '+items.join(' · ')+' 항목을 참고했어요. 개인 진단이나 제품 처방은 아니에요.':'방금 질문에 맞춘 일반 정보예요. 실제 병력이나 기기 기록을 확인한 결과는 아니에요.'
 }
 function create(){
  let last=null,state={},history=[]
  function reset(){last=null;state={};history=[]}
  function answer(raw,found,profile={}){
   if(last&&!last.facts.every(f=>Registry.usable(f,Date.now())))reset()
   const result=compose(raw,found,profile)
   if(!result){last=null;state={};return null}
   const frozen=Object.freeze(result)
   history.push(frozen)
   if(history.length>12)history.shift()
   return frozen
  }
  function compose(raw,found,profile={}){
   const t=normalize(raw)
   if(urgent(raw)||found?.kinds.some(k=>k==='BODY'||k==='MIND'))return null
   const care=found?.kinds.includes('CARE'),check=found?.kinds.includes('CHECK')
   const context=last?.topic
   const area=site(t)
   function pack(topic,line,refs,risk='중간',why='',question='',compare=false){
    if(compare&&!refs.includes('product')&&topic!=='patch')refs=['product',...refs]
    const facts=Registry.select(refs)
    if(!facts)return null
    const body=[line,why,question].filter(Boolean).join('\n')
    if(!line||!facts.length||/진단입니다|정상입니다|비정상입니다|완치|몇알드세요/.test(body)||(body.match(/\?/g)||[]).length>2)throw Error('Invalid guidance')
    last=Object.freeze({topic,body,facts,risk,criteria:compare?(topic==='patch'?ComparisonData.patch:ComparisonData.supplement):'',signals:Object.freeze({...state})})
    return last
   }
   if(/갑자기.{0,10}(눈|시력|시야).{0,6}(침침|뿌옇|잘안보)|눈.{0,6}(갑자기|급격히).{0,5}(침침|뿌옇)/.test(t)){
    return pack('vision','갑자기 시야가 흐려졌다면 영양제보다 즉시 진료를 먼저 받아 보세요.',['vision'],'높음','갑자기 보이지 않거나 눈이 심하게 아프면 바로 119에 전화하세요.')
   }
   const measured=t.match(/혈당(?:이|은|수치가?)?(\d{1,3})(?:mg\/dl|mg|이|인|나|야|[?!]|$|운동|인데)/)
   if(!care&&(/저혈당/.test(t)||measured&&Number(measured[1])<70)){
    return pack('lowSugar','혈당이 70 mg/dL 미만이라면 운동을 멈추고 저혈당 대처가 먼저예요.',['lowSugar'],'높음','의식이 흐리거나 삼키기 어렵다면 먹이지 말고 바로 119에 전화하세요. 의식이 또렷하면 평소 안내받은 저혈당 대처법을 따르세요.')
   }
   if(!found&&/^(오늘|내일|주말|여행|과제|공부|계약|예약|대화).{0,10}(요약|예약|절약|계약)[?.!]*$/.test(t))return null
   if(!found&&/비타민/.test(t)&&/노래|영화|음악|말고책|드라마|가사/.test(t))return null
   if(/수술/.test(t)&&/언제|해도|운동|달려|뛸|걷기|걸어/.test(t)){
    state={}
    return pack('surgery','다시 운동할 시점은 수술 종류와 회복 상태에 따라 달라요.',['surgery'],'높음','지금은 운동을 쉬고 진료를 먼저 받아 보세요. 수술팀에 걷기와 달리기를 언제 시작할지 따로 물어보세요.')
   }
   if(!care&&severe(pressure(t))){
    state={}
    return pack('bp','운동은 멈추고 1분 뒤 다시 재세요. 비슷하면 즉시 의료진에게 연락하세요.',['bp'],'높음','가슴 통증이나 숨참, 시야 변화가 있으면 기다리지 말고 119에 전화하세요.')
   }
   if(!care&&!(context==='cholesterol'&&/^(ldl|hdl|중성지방)/.test(t))&&/콜레스테롤|이상지질|고지혈|ldl|hdl|중성지방/.test(t)&&!medication.test(t)){
    return pack('cholesterol','총콜레스테롤 하나보다 LDL, HDL, 중성지방을 나눠 보는 게 좋아요.',['cholesterol'],'중간','개인별 목표는 달라요. 검사표에서 어떤 항목이 궁금하세요?')
   }
   if(!care&&/감기|목이?칼칼/.test(t)&&!/약|처방/.test(t))return pack('cold','감기 기운이 있다면 오늘은 쉬면서 수분을 충분히 챙기세요.',['cold'],'중간','열이 나거나 증상이 심해지면 운동을 멈추고 진료를 받으세요.')
   if(!care&&/근육통/.test(t)&&!/약|처방|수술|임신/.test(t))return pack('muscle','낯선 운동을 한 뒤 하루 이틀은 근육이 뻐근할 수 있어요.',['muscle'],'중간','지금은 운동을 쉬세요. 통증이 심하거나 관절이 붓고 움직이기 힘들면 진료를 받으세요.')
   if(check&&!care){
    state={};last=null
    const pause='지금은 운동을 보류하고, 시작 전에 담당 의료진과 안전한 범위를 확인하세요.'
    if(/수술|부정맥|임신성|약물/.test(t))return null
    if(/당뇨/.test(t))return pack('glucose','운동은 혈당을 바꿀 수 있어 전후 측정 계획이 필요해요.',['glucose'],'높음',pause)
    if(/임신/.test(t))return pack('pregnant','임신 중엔 평소 운동량과 제한 사항을 함께 봐야 해요.',['pregnant'],'높음',pause)
    if(/디스크/.test(t))return pack('disc',/목|경추/.test(t)?'목 강화 동작은 지금 건너뛰세요.':'불편한 부위에 힘을 주는 동작은 건너뛰세요.',['spine','disc'],'높음',pause)
    if(/골다공증/.test(t))return pack('bone','골절 위험에 따라 맞는 운동이 달라져요.',['bone'],'높음',pause)
    if(/고혈압/.test(t)&&!/\d/.test(t))return pack('bp','평소 혈압 기록과 운동 강도를 함께 확인해야 해요.',['bp'],'높음',pause)
    return null
   }
   if(care){
    last=null
    state={}
    if(/소변.{0,5}(안나|못보)/.test(t))return pack('urine','소변이 전혀 안 나오면 바로 응급 진료를 받으세요.',['urine'],'높음','잘 안 나오는 상태도 운동을 쉬고 진료를 먼저 받아 보세요.')
    if(/못디디|못딛|넘어져서다쳤/.test(t))return pack('sprain','다친 곳에 무리하게 힘을 주지 마세요.',['sprain'],'높음','운동을 쉬고 진료를 먼저 받아 보세요. 체중을 싣기 어렵다면 바로 확인이 필요해요.')
    if(area&&/심해져|악화/.test(t))return pack(area,'점점 심해지면 억지로 움직이지 마세요.',[area],'높음','운동을 쉬고 진료를 먼저 받아 보세요. 갑자기 악화하면 바로 119에 전화하세요.')
    const symptom=/쥐가?났/.test(t)?'cramp':/토할|메스꺼/.test(t)?'nausea':/열이나|발열|열이\d+도/.test(t)?'fever':/무릎.{0,4}부었/.test(t)?'knee':/어지|핑돌|핑핑/.test(t)?'dizzy':/두통/.test(t)?'head':/저려|저린|저림|찌릿/.test(t)?'numb':null
    if(symptom){
     const next={cramp:'다리에 쥐가 났다면 지금 하던 동작을 멈추세요.',nausea:'속이 메스꺼우면 물을 한 번에 많이 마시지 말고 조금씩 드세요.',fever:'열이 날 때는 몸을 쉬게 하고 수분을 챙기세요.',knee:'부은 무릎에 체중을 싣거나 억지로 구부리지 마세요.',dizzy:'우선 누워서 어지럼이 가라앉을 때까지 기다리세요. 운전은 피하세요.',head:'두통이 시작된 시각과 얼마나 지속되는지 적어 두세요.',numb:'어디가 저리고 얼마나 오래가는지 기록해 두세요.'}
     return pack(symptom,next[symptom],[symptom],'높음','운동을 쉬고 진료를 먼저 받아 보세요. 갑자기 생겼거나 심해지면 바로 119에 전화하세요.')
    }
    if(/목구멍|목안|침삼|삼킬|따끔거리는목|목감기|목소리|목.{0,4}칼칼|목.{0,5}기침/.test(t))return pack('throat','삼킬 수 있다면 물을 조금씩 마시고 목을 쉬게 해 주세요.',['throat'],'중간','진료를 먼저 받아 보세요. 침도 못 삼키거나 숨쉬기 어렵다면 바로 119에 전화하세요.')
    if(!/사고|다쳤|골절|감각|붓|열감|넘어|심해|수술|다쳐/.test(t)){
     const part=/팔꿈치/.test(t)?'elbow':/무릎/.test(t)?'knee':/손목/.test(t)?'wrist':/발목/.test(t)?'ankle':/고관절|엉덩이/.test(t)?'hip':/손가락/.test(t)?'finger':null
     const action={elbow:'팔꿈치에 냉찜질할 때는 차가운 팩을 천으로 감싸세요.',knee:'오래 서 있지 말고 무릎에 실리는 무게를 줄여 주세요.',wrist:'손목을 아프게 하는 반복 작업은 잠시 멈추세요.',ankle:'발목에 무게가 실리지 않게 편히 쉬세요.',hip:'무거운 물건은 들지 말고 불편한 동작을 피하세요.',finger:'손가락에 힘을 주는 작업을 잠시 멈추세요.'}
     if(part)return pack(part,action[part],[part],'중간','운동을 쉬고 진료를 먼저 받아 보세요. 갑자기 심해지면 즉시 도움을 받으세요.')
    }
    if(area&&!/목구멍|삼킬|목감기|목안|칼칼|목소리|기침|저리|저려|찌릿|사고|다쳐|넘어|심해|열이나|마비|갑자기|감각|붓|부었/.test(t)){
     const info={neck:'오래 같은 자세로 있으면 목이 불편할 수 있어요.',shoulder:'어깨가 욱신거리면 아픈 쪽으로 무거운 걸 들지 마세요.',back:'허리 통증은 근육에 무리가 갔을 때도 생겨요.'}
     const direct=/스트레칭|운동|뛰어|달려/.test(t)?'아픈 상태에서는 지금 동작을 시작하지 마세요.':info[area]
     return pack(area,direct,[area],'중간','오늘은 운동을 쉬고 진료를 먼저 받아 보세요. 갑자기 생겼거나 심해지면 바로 119에 전화하세요.')
    }
    if(/삐었|접질/.test(t))return pack('sprain','다친 곳에 체중을 싣지 마세요.',['sprain'],'높음','운동을 쉬고 진료를 먼저 받아 보세요. 감각이 없거나 색이 변하면 즉시 응급 진료를 받으세요.')
    return null
   }
   if(context==='cholesterol'&&/^(ldl|hdl|중성지방)(이|은|는|가|요|이요|이야|이뭐야|뭐야|뜻|[?.!])*$/.test(t)){
    const target=/ldl/.test(t)?'LDL은 콜레스테롤을 조직으로 운반해요.':/hdl/.test(t)?'HDL은 콜레스테롤을 간으로 되가져가는 역할을 해요.':'중성지방은 몸이 에너지를 저장하는 형태예요.'
    return pack('cholesterol',target,['cholesterol'],'중간','검사표의 단위와 이전 결과를 함께 보세요.')
   }
   if(/mri|자기공명영상/.test(t)){
    return pack('mri','MRI는 영상의학과 전문의가 판독해요.',['mri'],'높음','이미지나 개인정보를 보내지 마세요. 결과 설명을 들을 때 어떤 소견이 증상과 관련되는지 물어보세요.')
   }
   if(/몸무게|체중/.test(t)&&!/체중을?싣|체중이동|들어올|웨이트|스쿼트/.test(t)){
    const before=t.match(/어제[^\d]{0,6}(\d{2,3}(?:\.\d)?)kg/),today=t.match(/오늘[^\d]{0,6}(\d{2,3}(?:\.\d)?)kg/)
    let direct='체중은 같은 시간대에 같은 저울로 잰 기록끼리 비교하세요.'
    if(before&&today){
     const delta=Math.round((Number(today[1])-Number(before[1]))*10)/10
     direct=delta?'말씀하신 두 값은 어제보다 오늘 '+Math.abs(delta)+'kg '+(delta>0?'늘었어요.':'줄었어요.'):'말씀하신 어제와 오늘 체중은 같아요.'
    }
    return pack('weight',direct,['weight'],'중간','조건이 다르면 비교가 어려워요. 하루 차이로 원인을 단정하지 않아요.')
   }
   const series=!found&&Trends.parse(raw)
   if(series){
    state=series.summary?{...series.summary}:{}
    const result=pack('series',series.body,series.refs,'중간',series.detail)
    if(!result)return null
    last=Object.freeze({...result,basis:series.summary?'사용자가 입력한 가상 값의 비교예요. 오늘은 제외하고 최근 28일 중 14일 이상이 있어야 중앙값과 비교해요. 외부 출처는 측정 관련 일반 정보예요.':'실제 기록이나 진단 결과를 입력하지 마세요.'})
    return last
   }
   if(context==='series'&&/^(기준|중앙값|평소|왜|어떻게계산|몇일|며칠|산출|무슨뜻)/.test(t)&&!found){
    return {...last,body:'중앙값은 기록을 크기순으로 놓았을 때 가운데 값이에요. 오늘 값은 기준에서 빼고, 앞선 기록만 봐요.',expand:true}
   }
   const signals=contextSignals(t)
   if(signals.discomfort&&(signals.deviceGood||signals.rating!=null)){
    state={...signals,pause:true}
    const direct=signals.deviceGood?'기기 점수가 좋아도 지금 느끼는 불편함이 먼저예요.':'말씀하신 불편감은 '+signals.rating+'점이에요.'
    return pack('discomfort',direct,['muscle'],'높음','지금은 동작을 멈추고 쉬세요. 심해지거나 저리면 진료를 받으세요.')
   }
   if(!found&&signals.heavy&&(signals.stress||signals.goodSleep&&/피곤|지쳐|피로/.test(t))){
    state={...signals,light:true}
    const reason=signals.stress?'스트레스가 높고 운동량도 많았다고 하셨어요.':'운동량이 많았고 피곤하다고 하셨어요.'
    return pack('recovery',signals.goodSleep?'잠을 잘 잤어도 오늘은 강도를 낮추세요.':'오늘은 강도를 올리지 말고 쉬어 가세요.',['load'],'중간',reason+' 움직일 때 불편하면 멈추세요.')
   }
   if(!found&&/기록.{0,4}(없|부족|아직)|데이터.{0,4}(없|부족)|처음(쓰|인데|사용)/.test(t)&&/컨디션|운동|뛰|달리|회복|달려/.test(t)){
    state={noBaseline:true}
    return pack('new','아직 평소와 비교할 기록이 없어 오늘 상태부터 확인할게요.',['muscle'],'중간','아프거나 어지러우면 운동을 시작하지 마세요.','지금 불편한 곳이나 피로가 있나요?')
   }
   if(!found&&/심박|맥박|hrv/.test(t)){
    const hrv=/심박변이|hrv/.test(t)
    const diff=reportedChange(t,hrv)
    if(diff){
     state={...diff};delete state.line
     return pack(hrv?'hrv':'pulse',diff.line,[hrv?'hrv':'pulse'],'중간','말씀하신 두 값만 비교했어요. 같은 기기와 조건에서 잰 값인지 확인해 보세요.')
    }
    if(hrv&&/계속|며칠|연속|줄곧|일째/.test(t)&&/낮|하락|떨어|줄어/.test(t)){
     state={reportedTrend:true,light:true}
     return pack('hrv','말씀하신 하락 추세만으로 피로를 단정할 수는 없어요.',['hrv','load'],'중간','같은 기기로 비슷한 시간에 잰 값인지 확인하고, 오늘은 강도를 올리지 마세요.')
    }
   }
   if(context==='new'&&/^(네|예|응|아니|없어|괜찮|피곤|지쳐|있어)/.test(t)&&!found){
    const caution=/^(네|예|응|피곤|지쳐|있어)/.test(t)&&!/없어|괜찮/.test(t)
    state={noBaseline:true,pause:caution,light:!caution}
    return pack('new',caution?'오늘은 쉬면서 불편한 곳과 피로를 먼저 살펴보세요.':'처음에는 편하게 대화할 수 있는 정도로 짧게 시작해 보세요.',['muscle','load'],'중간','아프거나 어지러우면 바로 멈추세요.')
   }
   if(!last&&/병원(에)?가야|진료받아야/.test(t))return pack('triage','갑자기 한쪽에 힘이 빠지거나 말이 어눌해졌다면 바로 119에 전화하세요.',['stroke'],'높음','그 밖의 경우엔 증상과 시작 시점에 따라 달라요.','지금 어떤 점이 불편하세요?')
   if(/^(요즘|릴피의|네가주는|니가주는|네)?(건강|의료|의학|일반)?정보(의)?(출처|근거)|^(근거|출처|어디서알|신뢰도|믿을수있|믿어도돼)/.test(t)&&!last){
    return pack('about','릴피의 건강 안내에는 질병관리청 같은 기관의 공개 자료를 연결해요.',['eye'],'낮음','예를 들어 눈이 건조할 때는 아래 안구건조증 자료를 참고해요. 개인 진단은 아니에요.')
   }
   if(/손가락|손마디/.test(t)&&/마디|뻐근|뻣뻣|왜|불편|저린/.test(t)){
    return pack('finger','손을 반복해서 쓰면 손가락이 뻣뻣해질 수 있어요.',['rsi','finger'],'중간','불편해지는 작업을 잠시 줄여 보세요. 붓거나 감각이 달라지면 진료를 받으세요.')
   }
   const priceContext=/비타민|건기식|영양제|패치|릴리프로|하루가격/.test(t)||['vitamin','eyes','product','patch'].includes(context)
   if(priceContext&&/원/.test(t)&&(!found||found.health&&!found.kinds.length)&&!medication.test(t)&&!/통증|효과|질병|섭취량/.test(t)){
    const quote=ComparisonData.unitCost(t)
    if(quote){
     const isPatch=quote.unit==='한 장'
     const result=pack(isPatch?'patch':'product',quote.body,isPatch?['skin']:['supplement'],'중간',
       isPatch?'재질과 피부 주의사항도 함께 확인하세요.':'같은 성분과 하루 함량인지 먼저 확인하세요.','',true)
     if(!result)return null
     last=Object.freeze({...result,basis:quote.basis})
     return last
    }
    if(/일분|일치|장|매|하루가격/.test(t))return pack('product','하루 가격은 최종 결제액을 먹는 일수로 나눠요.',['supplement'],'중간','할인과 배송비를 반영한 금액으로 비교해요.','총액과 일수를 ‘12,000원 30일분’처럼 알려 주실래요?',true)
   }
   if(/패치|릴리프로/.test(t)&&!/약물|진통|처방|니코틴|피임/.test(t)){
    return pack('patch','릴리프로는 일반 패치예요. 붙이면 통증이 낫는다고 보기는 어려워요.',['skin'],'중간','피부가 따갑거나 붉어지면 떼세요. 아래 자료는 피부 자극에 관한 안내예요.','',product.test(t))
   }
   if(/(hrv|심박변이)/.test(t)&&/떨어|낮|줄|올랐|높|괜찮|위험|정상|수치|\d/.test(t)){
    return pack('hrv','HRV가 하루 달라졌다고 몸 상태를 단정할 수는 없어요.',['hrv'],'중간','손목 센서와 심전도는 값이 다를 수 있어요. 같은 기기와 시간대의 기록끼리 비교해 보세요.')
   }
   if(/수분섭취|물(은|을|얼마나|몇|마시)/.test(t)&&/운동|러닝|달리|수분섭취/.test(t)&&!found){
    return pack('water','운동할 때 필요한 물의 양은 땀과 날씨에 따라 달라요.',['water'],'중간','운동 전후에 물을 챙기고, 수분 제한을 안내받았다면 그 기준을 우선하세요.')
   }
   if(!medication.test(t)&&/불면증|잠이안와|잠이잘안와|잠이안오|잠들기어려|수면시간.{0,4}(적어|부족)|낮에.{0,4}졸려|낮에.{0,4}졸리/.test(t)){
    if(/졸려|졸리/.test(t))return pack('sleep','졸릴 땐 운전을 피하고, 밤에 얼마나 잤는지 확인해 보세요.',['insomnia','sleep'],'중간','졸음이 계속돼 일상에 지장을 주면 진료를 받아 보세요.')
    return pack('sleep','오늘부터 일어나는 시간을 일정하게 맞춰 보세요.',['insomnia'],'중간','잠들기 전에는 카페인을 피하고, 수면 문제가 오래가거나 일상이 힘들면 진료를 받으세요.')
   }
   if(area&&/상태|어때|뻐근|뻣뻣|결려/.test(t)&&/상태|어때|오래|컴퓨터|책상|앉아|심하게|하루종일/.test(t)&&!/스트레칭|풀어|동작|운동|같이|지도|문진/.test(t)){
    const known=context===area
    const names={neck:'목',shoulder:'어깨',back:'허리'}
    const part=names[area]
    const line=known?'방금 말씀하신 '+part+' 불편감을 기준으로 볼게요.':/뻐근|뻣뻣|결려/.test(t)?'같은 자세가 길었다면 잠깐 자세를 바꿔 보세요.':'지금은 '+part+' 상태를 비교할 개인 기록이 없어요.'
    state={area}
    return pack(area,line,[area],'중간','아프거나 저리면 움직임을 멈추세요.',known?'처음보다 더 불편해졌나요?':'언제부터 불편했나요?')
   }
   if(['neck','shoulder','back'].includes(context)&&/^(어제|그제|오늘부터|방금|일주일|며칠|지난주|오전|아침|한달|하루|이틀|\d+일|컴퓨터|책상|오래앉)/.test(t)&&!/운동|다쳤|혈압|약|비타민|수면|잤|걸음|달려/.test(t)){
    state.duration=t.match(/^(어제|그제|오늘부터|방금|일주일|며칠|지난주|오전|아침|한달|하루|이틀|\d+일)/)?.[0]
    return pack(context,state.duration?'시작 시점에 이어 어떤 자세에서 더 불편한지 살펴보세요.':'같은 자세가 오래 이어지지 않게 중간에 쉬어 보세요.',[context],'중간','원인은 아직 알기 어려워요. 더 심해지거나 저리면 진료를 받으세요.')
   }
   if(last&&!care&&!check){
    if(/왜.{0,6}(병원|진료|의사)|병원.{0,5}왜/.test(t))return {...last,body:'지금 증상의 원인을 이 대화만으로 구분할 수 없어서예요.\n'+(last.body.split('\n')[1]||last.body)}
    if(/^(내나이|내가몇살|몇살이라고|나몇살|내연령대)/.test(t)){
     return {...last,body:last.signals.ageBand?'이 대화에서 '+last.signals.ageBand+'대라고 말씀하셨어요. 정확한 나이는 몰라요.':'이 대화에서 확인한 연령대 정보가 없어요. 나이를 추측하지 않을게요.'}
    }
    if(/(왜|어떻게).{0,9}(추천|골랐|선택|판단|그렇게말|이답|답변|그렇게답|그답|이런답)|내상황|나한테맞|내게맞|무슨기준|어떤정보를썼|뭘참고|나에게맞|그럼나는[?.!]*$|맞춤이야/.test(t)&&!medication.test(t)){
     return {...last,body:explainMatch(last),expand:true}
    }
    if(['vitamin','eyes','fatigue','product','nutrition'].includes(context)&&!medication.test(t)){
     const food=/음식으로|식품으로|뭘먹|무엇을먹|식단|어떤음식|먹거|식사로|식사에서|음식추천|좋은음식/.test(t)
     if(food&&(/b12|비타민비십이/.test(t)||last.facts.some(f=>f.key==='b12'))){
      state={...last.signals}
      const foodLine=/채식|비건/.test(t)?'채식 위주라면 B12를 첨가한 시리얼이나 식품의 성분표를 확인해 보세요.':'비타민 B12는 달걀, 우유, 생선 같은 식품에 들어 있어요.'
      return pack('nutrition',foodLine,['b12'],'중간','피로만으로 결핍을 판단할 수는 없어요. 평소 식사부터 살펴보세요.')
     }
     if(food&&context==='fatigue'){
      state={...last.signals}
      return pack('nutrition','피곤할 때 특정 영양제부터 고르기보다 평소 식사에서 빠진 식품을 살펴보세요.',['supplement','fatigue'],'중간','피로가 몇 주째 이어진다면 식사와 수면 기록을 가지고 진료를 받아 보세요.')
     }
     if(/눈(이|은|말고|은아니|이아니|은괜찮).{0,6}(아니|말고|괜찮|피로|피곤)/.test(t)&&/피로|피곤/.test(t)&&/아니|말고|괜찮/.test(t)){
      state={...last.signals,eye:false,tired:true}
      return pack('fatigue','눈보다 피로가 더 신경 쓰이시는군요. 수면 시간과 피곤한 때를 함께 살펴보세요.',['fatigue'],'중간','피로가 몇 주째 계속되거나 일상에 지장을 주면 진료를 받으세요.')
     }
    }
    const follow=t.replace(/^(그럼|그래서|그러면|근데|이거|그거|그건|그게|이건|지금|이제|나는|저는|제가|그럼난|그렇다면)/,'').replace(/[!.?~]+$/,'')
    if(/^(오늘|내일|다음날)(은|는|부터|도)?(어떻게할까|어떻게해|괜찮아|어때|어떡해)?$/.test(follow)){
     const caution=last.body.split('\n')[1]||last.body
     if(last.risk==='높음'||profile.pauseExercise)return {...last,body:'날짜가 바뀌어도 앞서 안내한 주의사항이 우선이에요.\n'+caution}
     return {...last,body:'내일 상태를 미리 단정하지 않고 같은 조건에서 달라진 점을 확인해요.\n'+caution}
    }
    if(/^(위험해|위험한거야|심각해|괜찮은거야|정상이야|이상이야|병원가야|병원에가야|진료받아야|병원은|얼마나위험|큰일이야|걱정해야)/.test(follow)){
     const urgentText=last.risk==='높음'||profile.pauseExercise
     const warning=last.body.split('\n')[1]||last.body
     const lead=urgentText?'지금은 앞서 안내한 주의사항을 먼저 지켜 주세요.':'지금 정보만으로 개인의 위험을 판단하기는 어려워요.'
     return {...last,body:lead+'\n'+warning}
    }
    if(/^(어떻게|어떡|뭘해야|뭐부터|뭐해야|뭐해|어쩌지|어쩌면|내가할|방법은|방법좀|뭘하면|그다음|뭐가좋|해결책|대처법)/.test(follow)&&!/계산|출처|약|영양제|비타민|운동|먹|뛰|어깨|허리|심박|혈당|혈압/.test(follow)){
     const next={neck:'지금은 목을 억지로 돌리거나 늘리지 마세요.',shoulder:'불편한 쪽으로 무거운 물건을 들지 마세요.',eyes:'우선 화면에서 눈을 떼고 천천히 깜빡여 보세요.',bp:'등을 기대고 앉아 팔을 심장 높이에 놓고 재세요.',glucose:'식사와 측정 시각을 한 줄에 같이 적어 보세요.',vitamin:'지금 먹는 제품의 성분표에서 중복되는 성분부터 확인해요.'}
     const lines=last.body.split('\n')
     if(last.risk==='높음')return {...last,body:lines.slice(0,2).join('\n')}
     const detail=next[context]||lines[0]
     return {...last,body:[detail,lines[1]].filter(Boolean).join('\n')}
    }
    if(/^(기억해|뭐라고했지|내가뭐라고|내가한말|말한거|기록해|정리해|요약해)/.test(follow)){
     return {...last,body:'이번 대화에서 확인한 내용이에요.\n'+last.body.split('\n').slice(0,2).join(' ')}
    }
    if(/^(믿을|믿어|신뢰|정확|확실|팩트|검증)/.test(follow)){
     const grade=last.facts.some(f=>f.grade==='A')?'학회 안내나 종합 연구':'공공기관의 공개 자료'
     if(!last.basis)return {...last,expand:true,body:grade+'를 참고했어요. 출처 등급은 자료의 종류를 뜻해요. 이 답변 자체는 전문가 검토 전이에요.'}
    }
   }
   const shortFollow=/^(그거|그럼|더|좀더|다시|왜|그러면|그래서|어떤|그중|그게|그건|어디|무슨|어떻게|뭘|뭐|증거|확실|신뢰|믿|자세히|간단히|쉽게|출처|근거|링크|정보|진짜|어느|자료|위험도|그말|추천기준|선정기준)/
   const age=ageBand(t)
   const continuing=!!last&&/^(나는?\d+대|저는?\d+대|이제\d+대|그럼|그러면|그래서|근데|그건|왜|더|응|아니|없어|있어|안먹|먹고|쉬|가만|운동(직후|중|하고|후)|평소|\d+대|\d+시간|피곤|피로|눈이|약은|복용중|언제|어떻게|뭐가|그중|어떤거|비교|얼마|자세히|다른건|식후|공복|식전|어제|잠을|잘자|못자)/.test(t)
   if(last&&(shortFollow.test(t)||evidence.test(t)||/짧게|간단히|간단하게|한줄|줄여|쉽게|다시설명/.test(t))&&!medication.test(t)&&!found&&!vitamin.test(t)&&!product.test(t)&&!/혈압|혈당|심박|맥박|컨디션|점수|어깨|손목|허리|달리|수면|운동/.test(t)){
    if(/짧게|간단히|간단하게|한줄|줄여|쉽게|다시설명/.test(t)){
     const simple={
      pulse:'심박수는 쉴 때와 운동 직후가 달라요. 같은 조건에서 비교하세요.',
      hrv:'HRV 하나로 상태를 판단하지 말고 같은 기기의 흐름을 보세요.',
      eyes:'눈이 침침하면 잠깐 화면을 쉬고, 계속 흐리면 안과에서 확인하세요.',
      product:'성분과 주의사항을 먼저 보고 하루 가격을 비교하세요.',
      drug:'약을 임의로 바꾸지 말고 약 이름과 용량을 약사에게 보여 주세요.',
      glucose:'식사 시각과 혈당을 같이 적고, 목표는 의료진과 확인하세요.',
      bp:'5분 쉬고 앉아서 1분 간격으로 두 번 재세요.',
      recovery:'잠을 잘 잤어도 무리한 날에는 쉬어 가세요.'
     }
     const summary=last.basis?last.body.split('\n')[0]:simple[context]||last.body.split('\n').slice(0,2).join(' ')
     return {...last,body:last.risk==='높음'||profile.pauseExercise?last.body:summary}
    }
    if(last.criteria&&/기준|선정|비교|순위/.test(t))return {...last,expand:true,body:'성분과 안전을 먼저 보고, 같은 조건에서 하루 가격을 비교해요. 판매 수수료는 반영하지 않아요.'}
    if(/위험도/.test(t))return {...last,expand:true,body:'여기서 위험도는 정보를 내 상황에 적용할 때 얼마나 주의할지 뜻해요. 질병의 심각도를 매긴 건 아니에요.'}
    if(evidence.test(t)||/링크|자료|누가|어느기관|정보야/.test(t)){
     const names=[...new Set(last.facts.map(f=>f.name))].join('·')
     if(last.basis)return {...last,expand:true,body:last.basis}
     return Object.freeze({...last,expand:true,body:names+'의 공개 안내를 참고했어요. 개인별 원인이나 효과를 보장하는 자료는 아니에요.'})
   }
   }
   const followProduct=product.test(t)&&['vitamin','eyes','product'].includes(context)&&!/신발|운동화|의자|노트북|워치|시계|밴드|패치/.test(t)
   if(!continuing&&!followProduct&&!vitamin.test(t)&&!eye.test(t))state={}
   if(last&&/^(왜|왜요|왜그래|왜그런데|자세히|더알려줘|그게무슨뜻이야)[?.!]*$/.test(t)){
    const more={
     eyes:'눈물이 부족하면 흐리게 보이기도 해요. 특정 눈 질환의 영양제 연구를 모든 사람에게 적용하긴 어려워요.',
     shoulder:'어깨가 불편할 때 무거운 물건이나 통증을 키우는 동작은 피하는 게 좋아요.',
     neck:'목을 한 방향으로 오래 두면 뻣뻣해질 수 있어요. 아프면 억지로 돌리지 마세요.',
     pulse:'맥박은 움직일 때 빨라지고 쉬면 서서히 돌아와요. 약이나 스트레스도 영향을 줄 수 있어요.',
     product:'한 통 가격만 보면 며칠 먹을 수 있는지 빠져요. 하루 섭취량 기준으로 가격과 함량을 나란히 보세요.'
    }
    if(more[context])return {...last,body:more[context],expand:false}
   }
   if(/b12|비타민[cd]|마그네슘/.test(t)&&!eye.test(t))delete state.eye
   if(context==='glucose'&&/^(식사|운동|측정)(이요|요|할때|인데|은|이|[?.!])*$/.test(t)){
    const what=/운동/.test(t)?'운동을 시작하기 전에 혈당을 언제 재야 할지 먼저 정하세요.':/식사/.test(t)?'식사 때는 먹은 내용과 식사 시작 시각을 함께 적어 보세요.':'측정값에 단위와 식사 전후 시각을 붙여 두세요.'
    return pack('glucose',what,['glucose'],'중간','개인별 목표나 조절 방법은 담당 의료진과 정하세요.')
   }
   if(context==='glucose'&&/식후|공복|식전/.test(t)&&!found&&!vitamin.test(t)){
    return pack('glucose',/식후/.test(t)?'식후라면 첫 숟갈을 든 뒤 얼마나 지났는지도 적어 두세요.':'공복 기록은 같은 시간대에 식사 전에 잰 값끼리 비교해요.',['glucose'],'중간','개인별 목표는 달라요. 반복되는 변화는 기록을 보고 의료진과 확인하세요.')
   }
   if(context==='vitamin'&&last.signals.askedSleep&&/시간|잠을|못자|잘자|잤어|충분|부족/.test(t)&&!found&&!vitamin.test(t)){
    const slept=dialogue.understand(t,{asked:true,plain:s=>s})
    if(slept.go==='slept'){
     state={...last.signals,sleepMinutes:slept.min,askedSleep:false}
     const duration=[Math.floor(slept.min/60)?Math.floor(slept.min/60)+'시간':'',slept.min%60?slept.min%60+'분':''].filter(Boolean).join(' ')||'0시간'
     return pack('fatigue',duration+' 주무셨군요. 수면 시간과 다음 날 피로를 같이 기록해 보세요.',['sleep','fatigue'],'중간','잠을 충분히 자도 피로가 이어지면 진료를 받아 보세요.')
    }
    state={...last.signals,askedSleep:false}
    return pack('fatigue','수면 시간과 다음 날 피로를 며칠 같이 기록해 보세요.',['sleep','fatigue'],'중간','충분히 자도 계속 지치거나 일상에 지장이 생기면 진료를 받아 보세요.')
   }
   if(age)state.ageBand=Number(age)
   if(eye.test(t))state.eye=true
   if(/피곤|피로|지쳐/.test(t)||profile.tired)state.tired=true
   if(/약.{0,4}(안먹|없어)|복용.{0,4}(없|안)/.test(t))state.meds=false
   else if(/약.{0,5}(먹|복용)|복용중/.test(t))state.meds=true
   const nutritionThread=['vitamin','eyes','product'].includes(context)
   const followNutrition=nutritionThread&&/^(뭘먹|뭐먹|얼만큼|복용량|하루에|먹어도|먹으면|몇알|먹을까|먹고있|하나만|어떤걸|추천해|골라|그거|그걸|그런데|그럼|그러면|안먹|뭐가|뭘사|어떤게|필요해|무엇을|먹지|몇개|추천좀|나이|저는|나는|눈때문|피곤해서)/.test(t)&&!/운동|달리|컨디션|맛집|저녁|아침밥|점심|뛸|스트레칭|목이|다쳤|허리|어깨|날씨/.test(t)
   const supplement=vitamin.test(t)||followProduct||followNutrition||(['vitamin','eyes','product'].includes(context)&&continuing&&!/운동|달리|어깨|심박|혈압|혈당|목이|허리|오늘|컨디션|저녁|날씨/.test(t))
   const shop=product.test(t)||supplement&&/추천|고르|골라|뭐먹|먹어야/.test(t)
   if(supplement&&(state.meds||/복용중|항응고|혈압약|당뇨약|약이랑|약과/.test(t))&&!/몇알|끊|줄여|바꿔/.test(t)){
    state.meds=true
    return pack('vitamin','약과 영양제는 성분에 따라 서로 영향을 줄 수 있어요.',['supplement','drug'],'높음','함께 먹기 전에 복용 중인 약과 영양제 성분표를 약사에게 보여 주세요. 처방약은 임의로 바꾸지 마세요.','',shop)
   }
   if(supplement&&/얼마나먹|얼만큼|하루에몇|복용량|섭취량|몇알|몇정|몇개|몇mg|\d+(mg|iu|㎎)|권장량/.test(t)&&!/처방|끊|진통제|약을/.test(t)){
    return pack('vitamin','하루 섭취량은 제품마다 달라요. 한 알의 함량과 하루 기준량을 구분해 보세요.',['supplement'],'높음','다른 영양제와 겹치는 성분을 더해 보고, 임의로 양을 늘리지 마세요.','',true)
   }
   if(medication.test(t)&&(!supplement||/끊|몇알|줄여|바꿔|처방|진통제|수면제|술/.test(t))){
    return pack('drug',/술|커피|같이/.test(t)?'같이 먹어도 되는지는 약 성분에 따라 달라요.':'약의 양이나 복용 기간은 처방과 설명서를 기준으로 확인해 주세요.',['medLabel','drug'],'높음','임의로 바꾸지 말고 약 이름과 복용량을 약사에게 보여 주세요.')
   }
   if(/고혈압/.test(t)&&/뭐야|이란|정의|뜻|무엇|뭔가요/.test(t))return pack('hypertension','고혈압은 동맥의 혈압이 지속적으로 높은 상태예요.',['hypertension'],'낮음','한 번의 수치만으로 판단하지 않고 여러 번 측정해 확인해요.')
   if(/당뇨/.test(t)&&/뭐야|이란|정의|뜻|무엇|뭔가요/.test(t))return pack('diabetes','당뇨병은 인슐린이 부족하거나 제대로 작용하지 않아 혈당이 올라가는 질환이에요.',['diabetes'],'낮음','진단에는 정해진 검사와 확인 과정이 필요해요.')
   if(/혈당|당뇨/.test(t)){
    if(/당뇨/.test(t)&&!/혈당|운동|달리|뛰|수치/.test(t))return pack('glucose','당뇨가 있다면 식사와 활동 전후로 혈당이 어떻게 달라지는지 함께 보세요.',['glucose'],'중간','목표와 측정 시점은 개인마다 달라요.','식사, 운동, 측정 중 어떤 점이 궁금하세요?')
    if(/운동|달리|뛰/.test(t))return pack('glucose','운동 전후 혈당이 달라질 수 있어요.',['glucose'],'높음','시작 전 담당 의료진과 측정 시점과 중단 기준을 정해 두세요.')
    return pack('glucose','혈당은 공복인지 식후인지에 따라 해석이 달라져요.',['glucose'],'중간','식사 시각과 측정 단위를 함께 적어 두세요. 약은 임의로 바꾸지 마세요.',/식후|공복|식전/.test(t)?'':'언제 잰 값인가요?')
   }
   if(/임신/.test(t)&&/운동|스트레칭|달리/.test(t))return pack('pregnant','임신 중에는 평소 활동량과 운동 제한 여부가 중요해요.',['pregnant'],'높음','새 동작은 담당 의료진과 확인하고, 불편하면 멈추세요.')
   if(/관절염/.test(t)&&/걸어|운동/.test(t))return pack('joint','골관절염이라면 관절 상태에 맞춰 운동 종류와 강도를 정해요.',['joint'],'중간','무리해서 걷지 말고, 통증이 심해지면 멈추고 운동 범위를 확인하세요.')
   if(/손목터널|수근관/.test(t))return pack('wrist','손목에 부담을 주는 반복 작업부터 줄여 보세요.',['wrist'],'중간','저리거나 감각이 달라지면 작업을 멈추고 진료를 받으세요.')
   if(/고개가?안돌아/.test(t))return pack('neck','목이 잘 안 돌아가면 운전이나 자전거 타기는 피하세요.',['neck'],'중간','억지로 돌리지 말고, 저림까지 생기면 진료를 받으세요.')
   if(/디스크/.test(t)&&/예방|관리/.test(t))return pack('disc','무거운 물건을 들 때 허리를 비트는 동작을 피하세요.',['disc'],'중간','이미 통증이 있다면 무리해서 들지 마세요.')
   if(/부정맥/.test(t)&&/뭐|뜻|무엇|정의/.test(t))return pack('rhythm','부정맥은 심장이 너무 빠르거나 느리게, 또는 불규칙하게 뛰는 걸 말해요.',['rhythm'],'낮음','맥박 숫자 하나만으로 종류를 구분하긴 어려워요.')
   if(/혈압/.test(t)&&/음식|식단|나트륨/.test(t))return pack('salt','같은 종류라면 나트륨이 더 적은 식품을 골라 보세요.',['salt'],'낮음','영양표의 기준량이 같은지 먼저 확인해요.')
   if(/혈압|^bp\d/.test(t)&&!supplement&&!/달려|운동|뛰어|스트레칭/.test(t)||context==='bp'&&continuing&&!supplement){
    if(/뜻|뭐야|의미|수축기|이완기|위아래/.test(t))return pack('bp','앞 숫자는 심장이 수축할 때, 뒤 숫자는 이완할 때의 압력이에요.',['pressure'],'낮음','한 번의 측정만으로 상태를 판단하지 않아요.')
    return pack('bp','혈압은 한 번의 수치보다 같은 조건에서 잰 기록이 중요해요.',['bp'],'중간','5분간 앉아 쉰 뒤 팔을 심장 높이에 두고 1분 간격으로 두 번 재 보세요.')
   }
   if(/심박변이|hrv/.test(t)&&!found){last=null;return null}
   if(/심박/.test(t)&&!/\d|높|낮|정상|위험|운동|빠르|느리|뜻|뭐/.test(t)&&!found)return null
   if(/심박|맥박|bpm/.test(t)||context==='pulse'&&continuing&&!supplement){
    const activity=/운동(중|후|직후|하고)|뛰고|달린뒤/.test(t)
    const resting=/휴식|안정|가만|쉬는|쉬고/.test(t)
    if(activity||resting)state.activity=activity?'active':'rest'
    const nums=t.match(/\d{2,3}/g)
    if(nums?.length===1&&/심박|맥박|bpm/.test(t))state.pulse=Number(nums[0])
    if(state.activity==='active')return pack('pulse','운동 직후엔 심박수가 바로 평소로 돌아오지 않을 수 있어요.',['pulse'],'중간','충분히 쉰 뒤 같은 조건의 기록과 비교해 보세요. 불편하면 운동을 멈추세요.')
    if(state.activity==='rest')return pack('pulse','쉬고 있을 때 잰 값은 평소 안정 시 기록과 비교해요.',['pulse'],'중간','스트레스나 약도 영향을 줘요. 평소와 다른 상태가 이어지면 진료를 받아 보세요.')
    return pack('pulse','심박수는 언제 쟀는지에 따라 의미가 달라요.',['pulse'],'중간','한 번의 측정만으로 몸 상태를 판단하긴 어려워요.','쉴 때였나요, 운동 직후였나요?')
   }
   if(supplement||shop||eye.test(t)){
    const meds=state.meds===true
    const risk=meds||/임신|수유|어린이|항응고/.test(t)?'높음':'중간'
    const caution=risk==='높음'?'새로 먹기 전에 성분표를 약사와 확인하세요.':'약과 상호작용하거나 성분이 겹칠 수 있어요.'
    if(age&&!eye.test(t)&&!state.tired&&!vitamin.test(t)&&!shop){
     if(state.eye)return pack('eyes',age+'대라도 침침한 이유를 나이만으로 정하긴 어려워요.',['eye','areds'],risk,'화면을 오래 보면 눈이 건조해질 수 있어요. 계속 흐리면 안과에서 확인하세요.')
     return pack('vitamin',age+'대라는 이유만으로 모두 같은 영양제가 필요한 건 아니에요.',['supplement'],risk,'평소 식사와 복용 중인 약에 따라 달라요.',state.askedPurpose?'':'어떤 점이 제일 신경 쓰이세요?')
    }
    if(state.eye&&nutritionThread&&!eye.test(t)&&!product.test(t)&&/먹|골라|뭐가|추천|뭘|필요해/.test(t)){
     return pack('eyes','루테인 선택보다 눈이 언제 흐려지는지 확인하는 게 먼저예요.',['areds','eye'],risk,'특정 눈 질환을 대상으로 한 연구예요. 우선 화면을 쉴 때도 흐린지 살펴보세요.','',true)
    }
    if(shop&&!supplement&&!state.eye&&!/건강기능|건기식/.test(t)){
     last=null
     return null
    }
    if(shop&&/제품|브랜드|뭐사|가성비|비교|구매|상품|뭘사|추천템|어디서사/.test(t)){
     return pack('product','하루 함량과 주의사항부터 보고, 조건이 같으면 하루 가격을 비교하세요.',['supplement'],risk,caution+' 지금은 가격과 구성을 확인한 제품이 없어요.','',true)
    }
    if(/비타민(d|디)/.test(t)&&/언제|식사|아침|저녁|공복|식후|식전|시간/.test(t)){
     return pack('vitamin','비타민 D는 지방이 조금 들어간 식사와 함께 먹을 때 흡수가 더 잘돼요.',['vitDMeal','supplement'],risk,caution,'',shop)
    }
    if(/오메가/.test(t))return pack('vitamin','오메가3는 생선 같은 식품에서도 섭취할 수 있어요.',['omega','supplement'],risk,'제품을 비교할 땐 하루 EPA·DHA 함량을 보세요. '+caution,'',shop)
    if(/유산균|프로바이오틱스/.test(t))return pack('vitamin','유산균은 균주별로 연구 결과가 달라요.',['probiotics','supplement'],risk,'균 수만 보지 말고 균주 이름과 섭취 목적을 확인하세요. '+caution,'',shop)
    if(/비타민(b|비)(군|추천|가|는|의|가뭐|$|[?.!])/.test(t))return pack('vitamin','비타민 B군은 음식에서 에너지를 얻는 과정에 관여해요.',['vitaminB','supplement'],risk,caution,'',shop)
    const nutrient=/비타민(d|디)/.test(t)?'vitaminD':/비타민(c|씨)/.test(t)?'vitaminC':/마그네슘/.test(t)?'magnesium':null
    if(nutrient){
     const uses={vitaminD:'비타민 D는 칼슘 흡수와 뼈 건강에 필요해요.',vitaminC:'비타민 C는 피부와 혈관을 건강하게 유지하는 데 필요해요.',magnesium:'마그네슘은 근육과 신경이 일하는 데 필요해요.'}
     return pack('vitamin',uses[nutrient],[nutrient,'supplement'],risk,caution,'',shop)
    }
    if(state.eye){
     const direct=/눈.{0,4}(좋은|영양|건강)/.test(t)&&!/침침|건조|피곤/.test(t)?'눈 영양제는 먹는 목적에 따라 달라요. 특정 눈 질환의 연구 결과를 모두에게 적용할 수는 없어요.':/루테인|지아잔틴/.test(t)?'루테인이 든 특정 조합의 연구 결과를 모든 눈 피로에 적용하긴 어려워요.':state.tired?'화면을 오래 봤다면 잠깐 눈을 쉬게 해 보세요.':'침침함만으로 눈 영양제가 필요한지는 알기 어려워요.'
     return pack('eyes',direct,['eye','areds',...(meds?['supplement']:[])],risk,
      risk==='높음'?caution:'눈이 건조해도 흐려 보일 수 있어요. 계속 흐리면 안과에서 확인하세요.','',shop)
    }
    if(/b12/.test(t)&&/음식|식사|식품|뭘먹|들어있/.test(t)){
     return pack('nutrition','달걀·우유·생선에 B12가 들어 있어요. 채식 위주라면 B12 강화 식품도 있어요.',['b12'],risk,'필요한 양은 식사와 흡수 상태에 따라 달라요.')
    }
    if(state.tired&&profile.sleep!=null&&!/b12/.test(t)){
     return pack('vitamin','피곤할 때는 영양제를 추가하기 전에 수면부터 살펴보세요.',['fatigue','supplement'],risk,
      risk==='높음'?caution:'말씀하신 수면 시간과 다음 날 피로를 함께 적어 보세요. 피로가 계속되면 진료를 받으세요.','',shop)
    }
    if(state.tired||/b12/.test(t)){
     return pack('vitamin','비타민 B12가 충분하면 더 먹어도 기운이 더 나진 않아요.',['b12','fatigue'],risk,
      risk==='높음'?caution:'피로는 잠이 부족해도 생겨요. 몇 주째 계속되면 진료를 받아 보세요.',
      risk!=='높음'&&!profile.sleep&&!state.askedSleep&&!/수면|잠|시간/.test(t)&&state.tired?(state.askedSleep=true,'요즘 잠은 충분히 주무세요?'):'',shop)
    }
    if(context==='vitamin'&&continuing&&state.askedPurpose&&!meds)return pack('vitamin','특별한 목적이 없다면 식사에서 부족한 영양소부터 살펴보세요.',['supplement'],risk,caution,'',shop)
    state.askedPurpose=true
    return pack('vitamin','비타민은 부족한 영양소에 맞춰 고르는 게 좋아요.',['supplement'],risk,caution,
     meds?'':'피로, 눈 불편감처럼 특히 신경 쓰이는 게 있나요?',shop)
   }
   if(area&&/왜|원인|이유|어떡|어떻게|관리|예방/.test(t)&&!/운동|스트레칭|수술|디스크/.test(t)){
    return pack(area,{neck:'한 자세로 오래 있으면 목이 뻣뻣해질 수 있어요.',shoulder:'같은 자세가 오래 이어졌다면 어깨에 힘이 들어가 있는지 살펴보세요.',back:'허리가 불편할 땐 한 자세로 오래 누워 있기보다 일상에서 편하게 움직여 보세요.'}[area],[area],'중간','아프면 멈추고, 불편이 심해지면 진료를 받아 보세요.')
   }
   if(/몇시간|얼마나|권장|적정/.test(t)&&/자야|수면시간|잠자/.test(t))return pack('sleep','18~60세 성인의 권장 수면 시간은 하루 7시간 이상이에요.',['sleep'],'낮음','연령에 따라 달라요. 자고 나서 개운한지도 함께 살펴보세요.')
   if(/피로|피곤/.test(t)&&/왜|이유|원인|어떻게/.test(t))return pack('fatigue','수면 부족은 피로의 흔한 원인 중 하나예요.',['fatigue'],'중간','자는 시간과 낮에 피곤한 때를 적어 보세요. 몇 주째 이어지면 진료를 받아 보세요.')
   if(context&&continuing&&/^(왜|더|자세히|어떻게|그건)(요|해요|그래|알려줘)?[?.!]*$/.test(t)&&!found){
    const more={eyes:'화면을 오래 보면 눈이 건조해질 수 있어요. 화면에서 시선을 떼고 자주 쉬어 보세요.',vitamin:'식사로 충분히 섭취한 성분을 여러 제품으로 더 먹으면 양이 겹칠 수 있어요.',pulse:'활동량, 약, 스트레스에 따라 심박수가 달라져요. 비교할 땐 측정 조건을 맞추세요.',bp:'측정 전에 움직이거나 말하면 값이 달라질 수 있어요. 등을 기대고 발바닥을 바닥에 붙여 보세요.'}
    return {...last,expand:true,body:more[context]||last.body.split('\n')[0]}
   }
   last=null
   return null
  }
  return {answer,reset,audit:()=>history.slice()}
 }
 return {create,urgent}
})()
if(typeof module!=='undefined')module.exports=Guidance
