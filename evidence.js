'use strict'
// Year = publisher's publication, revision or review year. Never substitute access year.
// Review dates and medical approval are separate from the link check.
const Evidence=(()=>{
 const kdca=(title,id)=>['질병관리청',title,'https://health.kdca.go.kr/healthinfo/biz/health/gnrlzHealthInfo/gnrlzHealthInfo/gnrlzHealthInfoView.do?cntnts_sn='+id]
 const sources={
  vitDMeal:['미국 NIH','비타민 D 흡수와 식사','https://ods.od.nih.gov/factsheets/VitaminD-Consumer/'],
  omega:['미국 NIH','오메가3 지방산과 식품','https://ods.od.nih.gov/factsheets/Omega3FattyAcids-Consumer/'],
  probiotics:['미국 NIH','프로바이오틱스의 종류와 연구 범위','https://ods.od.nih.gov/factsheets/Probiotics-Consumer/'],
  insomnia:['영국 NHS','수면 습관과 졸음','https://www.nhs.uk/conditions/insomnia/'],
  weight:['영국 NHS England','체중 측정과 기록','https://www.england.nhs.uk/long-read/how-to-record-your-weight/'],
  mri:['영국 NHS','MRI 검사와 판독','https://www.nhs.uk/tests-and-treatments/mri-scan/'],
  vision:['영국 NHS','시야 변화와 긴급 진료','https://www.nhs.uk/conditions/vision-loss/'],
  throat:['영국 NHS','목 안이 아플 때','https://www.nhs.uk/symptoms/sore-throat/'],
  ankle:['영국 NHS','발목 불편감','https://www.nhs.uk/symptoms/foot-pain/ankle-pain/'],
  elbow:['영국 NHS','팔꿈치와 팔 불편감','https://www.nhs.uk/symptoms/elbow-and-arm-pain/'],
  hip:['영국 NHS','엉덩이와 고관절 불편감','https://www.nhs.uk/symptoms/hip-pain/'],
  diabetes:kdca('당뇨병',5305),
  hypertension:kdca('고혈압',6765),
  load:['미국 MedlinePlus','운동량과 회복','https://medlineplus.gov/ency/patientinstructions/000807.htm'],
  spine:kdca('추간판 탈출증과 증상',3348),
  cholesterol:kdca('이상지질혈증과 검사 항목',6715),
  rsi:['영국 NHS','반복 동작과 뻣뻣함','https://www.nhs.uk/conditions/repetitive-strain-injury-rsi/'],
  finger:['영국 NHS','손가락 불편감','https://www.nhs.uk/symptoms/hand-pain/finger-pain/'],
  skin:['영국 NHS','접촉성 피부 자극 피하기','https://www.nhs.uk/conditions/contact-dermatitis/treatment/'],
  vitaminB:['영국 NHS','비타민 B군과 식품','https://www.nhs.uk/conditions/vitamins-and-minerals/vitamin-b/'],
  hrv:['Sensors 종합 연구','광학 센서와 심전도 측정 비교','https://www.mdpi.com/1424-8220/26/16/5192','A'],
  water:['미국심장협회','운동과 수분 섭취','https://www.heart.org/en/healthy-living/exercise-and-physical-activity/fitness-basics/staying-hydrated-staying-healthy','A'],
  stroke:kdca('뇌졸중 위험 신호',5495),
  cold:kdca('감기와 휴식',5423),
  muscle:kdca('신체활동과 운동 후 불편감',6965),
  medLabel:kdca('처방전과 약 설명서',3607),
  lowSugar:kdca('저혈당 응급 대처',6900),
  product:['식품안전나라','건강기능식품 섭취 주의사항','https://www.foodsafetykorea.go.kr/portal/board/boardDetail.do?bbs_no=bbs700&menu_grp=MENU_NEW01&menu_no=3702&ntctxt_no=1096823'],
  surgery:['영국 NHS','수술 후 활동 재개','https://www.nhs.uk/tests-and-treatments/having-surgery/recovery/'],
  cramp:['영국 NHS','다리에 쥐가 날 때','https://www.nhs.uk/conditions/leg-cramps/'],
  nausea:['영국 NHS','메스꺼움','https://www.nhs.uk/symptoms/feeling-sick-nausea/'],
  fever:['영국 NHS','성인 발열','https://www.nhs.uk/symptoms/fever-in-adults/'],
  knee:['영국 NHS','무릎 통증과 부종','https://www.nhs.uk/symptoms/knee-pain/'],
  urine:['미국 NIH','소변을 보기 어려울 때','https://www.niddk.nih.gov/health-information/urologic-diseases/urinary-retention/symptoms-causes'],
  vitaminD:['영국 NHS','비타민 D의 역할','https://www.nhs.uk/conditions/vitamins-and-minerals/vitamin-d/'],
  vitaminC:['영국 NHS','비타민 C의 역할','https://www.nhs.uk/conditions/vitamins-and-minerals/vitamin-c/'],
  magnesium:['미국 NIH','마그네슘의 역할과 상호작용','https://ods.od.nih.gov/factsheets/Magnesium-Consumer/'],
  sleep:['미국 CDC','나이별 수면 시간','https://www.cdc.gov/sleep/about/index.html'],
  disc:['영국 NHS','디스크와 생활 습관','https://www.nhs.uk/conditions/slipped-disc/'],
  bone:['영국 NHS','골다공증과 뼈 건강','https://www.nhs.uk/conditions/osteoporosis/'],
  pressure:['미국심장협회','수축기와 이완기 혈압','https://www.heart.org/en/health-topics/high-blood-pressure/understanding-blood-pressure-readings','A'],
  glucose:['미국 CDC','혈당 측정 시점과 활동','https://www.cdc.gov/diabetes/treatment/'],
  pregnant:['영국 NHS','임신 중 운동','https://www.nhs.uk/pregnancy/keeping-well/exercise/'],
  joint:['영국 NHS','골관절염과 운동','https://www.nhs.uk/conditions/osteoarthritis/treatment/'],
  wrist:['영국 NHS','손목 부담 줄이기','https://www.nhs.uk/symptoms/hand-pain/wrist-pain/'],
  numb:['영국 NHS','저림의 양상','https://www.nhs.uk/symptoms/pins-and-needles/'],
  dizzy:['영국 NHS','어지러울 때','https://www.nhs.uk/symptoms/dizziness/'],
  head:['영국 NHS','두통 기록','https://www.nhs.uk/symptoms/headaches/'],
  b12:['미국 NIH','비타민 B12와 피로','https://ods.od.nih.gov/factsheets/vitaminb12-consumer/'],
  supplement:['미국 NIH','보충제 성분과 상호작용','https://ods.od.nih.gov/factsheets/WYNTK-Consumer/'],
  eye:kdca('안구건조증과 화면 사용',6983),
  areds:['미국 국립안연구소','눈 영양제 연구의 적용 범위','https://www.nei.nih.gov/eye-health-information/clinical-trials/age-related-eye-disease-studies-aredsareds2/aredsareds2-frequently-asked-questions'],
  fatigue:['영국 NHS','피로와 수면','https://www.nhs.uk/symptoms/tiredness-and-fatigue/'],
  neck:['영국 NHS','목 불편감','https://www.nhs.uk/symptoms/neck-pain-and-stiff-neck/'],
  shoulder:['영국 NHS','어깨 불편감','https://www.nhs.uk/symptoms/shoulder-pain/'],
  back:kdca('요통과 생활 관리',3796),
  sprain:['영국 NHS','삠과 부상','https://www.nhs.uk/conditions/sprains-and-strains/'],
  drug:['미국 FDA','약사와 확인할 내용','https://www.fda.gov/drugs/information-consumers-and-patients-drugs/stop-learn-go-tips-talking-your-pharmacist-learn-how-use-medicines-safely'],
  pulse:['미국심장협회','활동과 안정 시 심박수','https://www.heart.org/en/healthy-living/exercise-and-physical-activity/fitness-basics/target-heart-rates/','A'],
  rhythm:['미국심장협회','심장 박동의 리듬','https://www.heart.org/en/health-topics/arrhythmia/about-arrhythmia','A'],
  bp:['미국심장협회','가정 혈압 측정','https://www.heart.org/en/Health-topics/high-blood-pressure/understanding-blood-pressure-readings/monitoring-your-blood-pressure-at-home','A'],
  salt:['미국심장협회','나트륨 줄이기','https://www.heart.org/en/healthy-living/healthy-eating/eat-smart/sodium/how-to-reduce-sodium','A']
 }
 const years={vitDMeal:2022,omega:2022,probiotics:2025,insomnia:2024,weight:2023,hrv:2026,mri:2025,vision:2025,stroke:2026,throat:2024,ankle:2025,hip:2025,elbow:2024,diabetes:2026,hypertension:2026,load:2026,spine:2026,"sleep":2024,"glucose":2024,"rsi":2026,"skin":2023,"cholesterol":2026,"finger":2025,"cold":2026,"water":2024,"vitaminB":2020,"lowSugar":2026,"product":2023,"medLabel":2026,"muscle":2026,"surgery":2024,"nausea":2023,"fever":2026,"cramp":2023,"vitaminC":2020,"urine":2019,"vitaminD":2020,"knee":2023,"magnesium":2021,"disc":2024,"bone":2026,"pregnant":2026,"pressure":2025,"joint":2023,"wrist":2025,"numb":2024,"head":2024,"dizzy":2023,"eye":2026,"b12":2023,"areds":2020,"supplement":2023,"fatigue":2023,"neck":2023,"back":2026,"shoulder":2023,"rhythm":2024,"sprain":2024,"pulse":2024,"bp":2025,"salt":2024}
 const cards=Object.freeze(Object.fromEntries(Object.entries(sources).map(([key,row])=>{
  const [name,title,url,grade='S']=row
  return [key,Object.freeze({key,name,title,url,grade,year:years[key]||null,checked:'2026-12-31',reviewer:null,expires:null})]
 })))
 function usable(card,now){
  if(!card||!card.name||!card.title||!/^https:\/\//.test(card.url))return false
  if(card.expires&&!(Date.parse(card.expires)>now))return false
  if(card.status&&card.status!=='approved')return false
  if(card.grade==='B')return !!(card.status==='approved'&&card.reviewer&&card.limits&&card.sample)
  return card.grade==='A'||card.grade==='S'
 }
 function select(keys,now=Date.now()){
  const facts=[...new Set(keys)].map(k=>cards[k])
  return facts.length&&facts.every(card=>usable(card,now))?Object.freeze(facts):null
 }
 return Object.freeze({select,usable,cards})
})()
if(typeof module!=='undefined')module.exports=Evidence
