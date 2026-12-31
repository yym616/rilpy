'use strict'
// Price examples use numbers the user supplied. No scraping, checkout links or user profiles.
const Comparison=(()=>{
 const supplement='성분·하루 함량과 식약처 인정 범위, 주의사항·상호작용, 총액·하루 가격, 제조사·판매처, 리뷰 분포, 내 목적에 맞는지 비교해요. 수수료는 제외해요.'
 const patch='표시된 용도와 소재, 피부 주의사항, 총액·한 장 가격, 제조사·판매처, 리뷰 분포를 비교해요. 수수료는 제외해요.'
 const money=n=>Math.round(n).toLocaleString('ko-KR')+'원'
 function unitCost(raw){
  const s=raw.replace(/(\d),(?=\d{3}(?:\D|$))/g,'$1').replace(/\s/g,'')
  if(/할인|쿠폰|배송|적립|개월|무료|[+\-~%]|부터|이상|이하|최저|최대|[0-9],[0-9]/.test(s))return null
  const tokens=[...s.matchAll(/(?:(\d+)만(?:(\d+)천)?(\d{1,4})?|(\d+(?:\.\d+)?)(만|천)?)원|(\d+)(일분|일치|매|장)/g)]
  if(tokens.length!==2&&tokens.length!==4)return null
  const prices=[],sizes=[]
  for(let i=0;i<tokens.length;i++){
   const m=tokens[i],prefix=s.slice(0,m.index)
   if(/[\d.,만천]$/.test(prefix)&&!/[원매장분치],$/.test(prefix))return null
   if(i%2===1&&!!m[6]===!!tokens[i-1][6])return null
   if(m[6])sizes.push([m[0],m[6],m[7]])
   else prices.push(m[1]?Number(m[1])*10000+Number(m[2]||0)*1000+Number(m[3]||0):
     Number(m[4])*({만:10000,천:1000}[m[5]]||1))
  }
  if(prices.some(p=>!Number.isSafeInteger(p)||p<=0||p>100000000)||sizes.some(m=>+m[1]<1||+m[1]>3650))return null
  const units=sizes.map(m=>m[2].startsWith('일')?'하루':'한 장')
  if(units[0]!==units.at(-1))return null
  const costs=prices.map((v,i)=>v/Number(sizes[i][1]))
  if(costs.some(n=>n<1))return null
  const parts=costs.map(n=>money(n))
  const body=costs.length===1?units[0]+'에 약 '+parts[0]+'이에요.':
    '말씀하신 순서대로 '+units[0]+'에 약 '+parts.join(', ')+'이에요.'
  return Object.freeze({body,basis:'입력한 총액을 '+(units[0]==='하루'?'일수':'장수')+'로 나눈 값이에요. 실제 판매가나 품질을 확인한 결과는 아니에요.',unit:units[0]})
 }
 // Only human-reviewed catalog entries may reach ranking. The demo ships without a catalog.
 function shortlist(candidates,kind,now){
  if(!Array.isArray(candidates)||!['supplement','patch'].includes(kind)||!Number.isFinite(now))return []
  const okText=s=>typeof s==='string'&&s.trim()!==''&&s.length<=120&&!/[<>]/.test(s)
  const results=[]
  for(const item of candidates){
   if(!item||item.kind!==kind||item.review!=='approved'||item.detailVerified!==true||item.available!==true||
      ![item.checkedAt,item.expiresAt].every(Number.isFinite)||item.checkedAt>now||item.expiresAt<=now)continue
   if(![item.name,item.manufacturer,item.seller,item.contents,item.warnings,item.purpose].every(okText))continue
   if(!okText(item.url)||!/^https:\/\/[a-z0-9.-]+\/[\w./?=&%-]+$/i.test(item.url)||item.authentic!==true||item.safe!==true||
      item.fit!==true||item.interactionsCleared!==true||item.overLimit!==false)continue
   if(kind==='supplement'&&(!okText(item.dailyAmount)||!okText(item.recognizedScope)))continue
   if(!Number.isSafeInteger(item.price)||item.price<=0||!Number.isSafeInteger(item.units)||item.units<=0)continue
   if(!Array.isArray(item.stars)||item.stars.length!==5||!item.stars.every(n=>Number.isSafeInteger(n)&&n>=0)||item.reviewsVerified!==true)continue
   const count=item.stars.reduce((a,b)=>a+b,0)
   const rating=count?item.stars.reduce((a,n,i)=>a+n*(i+1),0)/count:0
   if(typeof item.sponsored!=='boolean'||item.sponsored&&!okText(item.disclosure))continue
   results.push(Object.freeze({
    heading:(item.sponsored?'[광고] '+item.disclosure+' · ':'')+item.name,
    url:item.url,price:item.price,unitPrice:item.price/item.units,units:item.units,
    contents:item.contents,warnings:item.warnings,manufacturer:item.manufacturer,seller:item.seller,
    count,rating,criteria:kind==='patch'?patch:supplement
   }))
  }
  return results.sort((a,b)=>a.unitPrice-b.unitPrice||b.rating-a.rating||b.count-a.count||a.url.localeCompare(b.url))
 }
 return Object.freeze({unitCost,shortlist,supplement,patch})
})()
if(typeof module!=='undefined')module.exports=Comparison
