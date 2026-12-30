'use strict';
// 질문 종류를 정하는 곳은 여기 한 곳뿐이다. safety.js를 통과한 말만 들어오고, 위에서부터 처음 맞는 하나로 정한다.
// 화면, 저장, 전송을 모르고 결과만 돌려준다. 맞는 것이 없으면 go는 'none'이다.
const Router=(()=>{
 const parts=['목','어깨','손목','발목']
 const partWords=[
  /고개|뒷목|목덜미|경추|거북목|일자목|(?<![손발골제과종품항])목(?!표|록|소리|걸이|도리|숨|구멍|감기|베개|말라|이말라|이따|요일|적|욕|차|재)/,
  /어깨(?!패드|너비|끈|동무)|어깻|견갑|승모/,/손목(?!시계|보호대|밴드)|손바닥/,/(발목|족관절|복숭아뼈|아킬레스)(?!양말|보호대)/]
 const areaWords={lower_back:/허리/,knee:/무릎/,pelvis_hip:/골반|엉덩이/,calf:/종아리/,thigh:/허벅지/,elbow:/팔꿈치/,upper_back:/(?<![가-힣0-9])등(이|을|에|근육|쪽|도|좀|스트레칭|운동)/}
 // 몸 이야기 중에 나오면 움직이지 않는 말. safety.js가 먼저 걸러 내고, 여기서는 부위와 함께 쓰는 말을 한 번 더 본다.
 const risky=/감각|저리|저려|저린|저릿|저림|찌릿|통증|아프|아파|아픈|쑤시|쑤셔|욱신|시큰|부었|부어|부은|부풀|붓|멍이|다쳤|다친|다치|삐끗|삐었|접질|부상|외상|타박|골절|마비|갑자기|급격|심해|심한|심하|악화|찌르|찔러|찢어|못(움직|들|디|딛|걷|쓰|올리)|(움직|걸|돌릴|들|디딜)(일|을)?수(가)?없|꼼짝|(전혀|아예|조금도).{0,4}(안|못|없)|절뚝|넘어|힘이?(안|없|빠)|힘을?못|떨어[뜨트]|열이|고열|어지|시야|식은땀|창백|파래|파랗|숨(이|을|도)?(차|안|못|가|막)|가슴.{0,4}(아|조|답|뻐근)/
 const unsure=/언제부터인지|점점|갈수록|더심|보다더|가만히있어도|재발|안낫|며칠째(계속|안)|몇주|몇달|한달|오래됐|화끈|뜨거|뜨끈|따끔|전기|덜덜|떨려|떨리|이상해/
 const stiff=/뻐근|뻐끈|뻑적|결려|결리|결림|굳|뭉|뻣뻣|뻑뻑|빳빳|무거|무겁|묵직|땅기|땅겨|땡기|땡겨|당겨|찌뿌|팽팽|딱딱|피곤|긴장|불편|돌덩|뻗뻗/
 const loosen=/풀|운동|스트레칭|움직|돌리|가볍|동작|마사지|코칭|체조/
 const stuck=/안돌|못돌|돌아가지않|(돌리|움직이|올리|굽히|숙이|젖히|들)기(가|도)?(좀|너무|많이)?(힘|어려|어렵)|안(움직|올라|굽|숙|젖)|담(이|에)?(걸|왔|들|결|온|든)/
 const count={한:1,두:2,세:3,네:4,다섯:5,여섯:6,일곱:7,여덟:8,아홉:9,열:10}
 const hour='(\\d{1,2}|열|한|두|세|네|다섯|여섯|일곱|여덟|아홉)시간(반|(\\d{1,2})분)?'

 // 문진 질문에 대한 짧은 답
 function answer(s){
  s=s.replace(/[.!?~]/g,'')
  if(/^(잘)?모르(겠어|겠어요|겠는데|겠네)?$|^몰라(요)?$/.test(s))return 'unsure'
  if(/^(응|웅|엉|어|넹|넵|네|예|맞아|맞아요|그래|그래요|ㅇㅇ|네네|응응)$/.test(s))return 'yes'
  if(/^(아니|아니요|아니오|아뇨|아냐|아니야|아니에요|ㄴㄴ|노)$/.test(s))return 'no'
  if(/^(없어|없어요|없습니다|없음)$/.test(s))return 'none'
  return ''
 }
 function slept(s,asked){
  const m=new RegExp('(?:수면|잠)(?:은|이|을|시간)?.{0,4}'+hour).exec(s)||new RegExp(hour+'(?:밖에|정도|쯤|만|은|도)?(?:못|안|도못)?(?:잤|자고|잠|수면|주무|잔)').exec(s)||asked&&new RegExp('^(?:한|약|어제|어젯밤)?'+hour+'(?:정도|쯤|밖에|만)?(?:이요|요|이에요|예요|못잤.*)?$').exec(s)
  if(!m)return null
  const min=60*(count[m[1]]||Number(m[1]))+(m[2]==='반'?30:Number(m[3]||0))
  return min>0&&min<=1440&&Number(m[3]||0)<60?min:-1
 }
 const minutes=s=>{const m=/(\d{1,3})(분|초)/.exec(s);return m?Number(m[1])*(m[2]==='분'?60:1):null}

 // st: held 쉬는 이유를 안내한 뒤, body 몸 이야기 중, asked 수면 시간을 물은 뒤, engine 엔진 답변 뒤
 function understand(text,st={}){
  const s=text.normalize('NFKC').toLowerCase().replace(/\s/g,''),q=s.replace(/[.!?~]+$/,''),real=st.plain?st.plain(s):s
  const go=(name,more)=>({go:name,...more})
  if(/^(기록(을)?(삭제|지워)(해줘|줘)?|전체초기화)$/.test(q))return go('erase')
  if(/^(대화종료|기억초기화|처음부터|처음으로|잘가|잘있어)$/.test(q))return go('home')
  if(/^(그만|중단|취소|멈춰)(해|줘|할래|하기|하자)?$/.test(q))return go('stop')
  if(st.held&&/^(이제|지금은)?괜찮(아|아요|아졌어|아졌어요|습니다)$/.test(q))return go('again')

  if(/^(이제|지금은|나는|난)?괜찮(아|아요|은데|은데요|습니다)$/.test(q))return go('fine')
  if(/(이번에는|지난번|저번|방금|아까).{0,6}불편/.test(s))return go('sore')

  // 몸: 부위를 바꿔 말하면 뒤에 말한 곳만 본다
  const said=/(말고|아니라|괜찮아졌고|괜찮아졌는데)(.+)$/.exec(real),body=said&&partWords.some(r=>r.test(said[2]))?said[2]:real
  const found=partWords.flatMap((r,i)=>r.test(body)?[i]:[]),area=Object.keys(areaWords).find(k=>areaWords[k].test(body))
  if((found.length||area||st.body)&&risky.test(real))return go('risk')
  if((found.length||area||st.body)&&unsure.test(real))return go('unsure')
  if(/(운동|스트레칭|코칭|동작)(은|을|이)?(안|하기싫|하고싶지않|그만|싫)|하기싫|안할래|하지마|하지말/.test(s)||found.length&&/(뻐근|뻣뻣|결리|무겁|뭉치|불편)(하)?지(는|도)?않|안(뻐근|결려|불편|뻣뻣|뭉)/.test(s))return go('decline')
  if(/몸지도|부위(를)?(고르|고를|선택)/.test(s))return go('map')
  if(/^(앉아서|의자에서)(하는)?(스트레칭|5동작|다섯동작)/.test(s)&&!found.length)return go('seated')
  const show=/보여|사진|그림|목록/.test(s)&&/스트레칭|동작|운동|사진|체조/.test(s)
  if(show)return go('menu',{area:found.length?['neck','shoulder','wrist','ankle_foot'][found[0]]:area})
  const limit=(loosen.test(s)||found.length)&&/\d(분|초)(밖에|만|정도|이내|있어|가능|스트레칭|짜리|동안|안에)/.test(s)?minutes(s):null
  const short=/짧게|한번만|한세트|1회|1세트/.test(s)
  if(found.length){
   if(stuck.test(real))return found.length>1?go('choose',{parts:found,stuck:true}):go('stuck',{part:found[0]})
   if(stiff.test(s)||loosen.test(s)||limit||new RegExp('^('+parts.join('|')+'|뒷목|고개)(이요|요|쪽|쪽이요)?$').test(q))return found.length>1?go('choose',{parts:found,limit,short}):go('body',{part:found[0],limit,short})
   if(found.length===1&&/^(목|어깨|손목|발목)(은|는|이|가)?(어때|왜이래|왜이러지)/.test(q))return go('body',{part:found[0]})
  }
  if(area&&(stiff.test(s)||loosen.test(s)||stuck.test(real)||q.length<5))return go('area',{area})
  if(stuck.test(real)&&/담/.test(s))return go('choose',{parts:[0,1,2,3],stuck:true})

  // 사용자가 직접 말한 기록
  const min=slept(s,st.asked)
  if(min!=null)return min<0?go('sleepAgain'):go('slept',{min})
  const walk=/(\d{1,6})(보|걸음)(?!고|다|이)/.exec(s.replace(/,/g,''))
  if(walk&&/걸었|걸음|걸어|보/.test(s))return go('walked',{steps:Number(walk[1])})

  // 음식과 달리기
  if(/단백질|칼로리|영양소|열량|탄수화물|섭취량/.test(s))return go('food')
  if(/(?<!마음|겁|나이|까)먹|식단|식사|메뉴|음식|영양|다이어트|보충제|(아침|점심|저녁)(밥|뭐|추천)/.test(s))return go('meal')
  const running=/러닝|런닝|달리|달려|달릴|뛰(?!어나|어난)|뛸|뛴|마라톤|조깅|인터벌|\dkm|몇km|몇키로|몇킬로/.test(s)
  const may=/(해도|달려도|뛰어도|하러가도|가도|나가도)|(될까|되나|돼|되니|괜찮|할까|뛸까|달릴까|쉴까|쉬어야|쉬는게|나갈까)/
  if(/자세|착지|보폭|주법/.test(s))return go('form')
  if(/페이스|분당|평균속도/.test(s)||/\d(km|키로|킬로)/.test(s)&&/\d(시간|분|초)/.test(s))return go('pace')
  if(running&&/몇km|몇키로|몇킬로|거리|얼마나/.test(s))return go('km')
  if(/훈련|인터벌/.test(s)||running&&/계획|루틴|짜줘|짜주/.test(s))return go('training')
  if(running&&(may.test(s)||/오늘/.test(s)))return go('engine',{kind:'run'})
  if(running)return go('training')
  if(/체력/.test(s)&&/지난달|전월|한달전|좋아졌|늘었/.test(s)||/장기추세/.test(s))return go('progress')

  // 엔진이 답하는 질문
  const kind=/왜|이유|근거|때문/.test(s)&&/컨디션|점수|회복/.test(s)||st.engine&&/^(왜|왜요|왜그래|왜그래요|왜그런거야|이유가뭐야|이유는|왜그렇게나왔어)$/.test(q)?'why'
   :/운동강도|(운동|헬스|헬스장|수영|요가|등산)(을|은|에|이나)?.{0,3}(해도|가도|쉬|쉴|줄|할까|될까|괜찮|갈까)|신경써야|신경쓸/.test(s)?'move'
   :/심박변이|hrv/.test(s)?'hrv':/심박/.test(s)?'rest'
   :/잘잤|(수면|잠)(은|이|상태|시간|점수)?(은|는|이)?(어때|어땠|괜찮|어떤|몇|충분)|얼마나잤|몇시간잤|내수면/.test(s)?'sleep'
   :/컨디션|회복(상태|됐|은|점수|이|되)|몸상태|(오늘|내|지금)상태|^(나)?(오늘|지금)(나|내몸|몸)?(은|이)?어때/.test(s)?'today':''
  if(kind)return go('engine',{kind})

  if(/못잤|못자|잠을?설|잠이(안|잘안)|뒤척|자꾸깨|깼|개운하지|늦게(잤|자)|잠이모자|잠이부족/.test(s))return go('badSleep')
  // 마음 이야기. 남의 이야기, 뜻을 묻는 말, 작품 이야기는 넘긴다.
  const other=/뜻|의미|정의|번역|영화|드라마|노래|가사|소설|책|기사|제목|농담|테스트|프로그램|친구가|동생이|엄마가|아빠가|동료가|지인이|가족이|남편이|아내가/.test(s)
  const feels={worry:/불안|초조|걱정|긴장|떨려|떨리|두려|두렵|무서|무섭|겁나|조마조마/,angry:/화나|화가나|화났|짜증|열받|빡쳐|빡친|억울|분해/,lonely:/외로|외롭|쓸쓸|허전|소외/,stress:/스트레스|버거|버겁|부담|벅차|막막|답답|눈치/,sad:/우울|침울|울적|속상|슬프|슬퍼|눈물|울고|울컥|서럽|서러|서운|무기력|의욕|허무|괴로|괴롭|힘들|후회|자책|좌절|위로/}
  if(!other){
   const f=Object.keys(feels).find(k=>feels[k].test(s))
   if(f)return /(안|별로안)(우울|불안|슬프|슬퍼|외로|외롭|힘들|속상|긴장|무서)|(하|롭|프|들|되|섭)지(는|도)?않|(은|는|한|운)게아니|없어(졌)?$|사라졌|풀렸/.test(s)?go('notFeel'):go('feel',{feel:f})
   if(/피곤|피로|지쳤|지쳐|지친|기운(이)?없|졸려|졸리|나른|녹초/.test(s)&&!/안피곤|피곤하지않/.test(s))return go('tired')
   if(/기분(이)?.{0,3}(좋|최고|풀)|행복|뿌듯|신나|신난|해냈|기뻐|기쁘|설레|후련|홀가분|성취감|즐거/.test(s)&&!/않|아니|안좋|싶|못/.test(s))return go('glad')
  }

  if(limit!=null)return go('pick',{limit,short:true})
  if(/스트레칭|몸풀|몸(을|좀)?풀|(운동|동작).{0,2}(추천|알려|할래|하고싶|뭐)|^운동$|체조|뻐근/.test(s))return go('pick',{short})
  if(/고마|고맙|감사|땡큐|수고했/.test(s)&&s.length<16)return go('thanks')
  if(/(뭐|뭘|무엇을|어떤걸|무슨기능).{0,3}(할수있|도와|있어)|사용법|도움말|기능(이|은)?(뭐|알려)/.test(s))return go('help')
  if(/음성|마이크/.test(s))return go('mic')
  if(/응원/.test(s))return go('cheer')
  if(/기분전환|놀이/.test(s))return go('play')
  if(/^(안녕|안뇽|하이|헬로|반가|방가|릴피야|좋은아침|ㅎㅇ|잘지내|오랜만|릴피는어떤|넌누구|누구야)/.test(s)&&s.length<16)return go('hello')
  if(/^(도와줘|추천|추천해줘|뭐하지|어떡해|어떻게해)$/.test(q))return go('unclear')
  return go('none')
 }
 return {parts,answer,understand}
})()
if(typeof module!=='undefined')module.exports=Router
