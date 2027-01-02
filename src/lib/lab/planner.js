// A model is scoped to one editable copy of a semester. Slot stride is 20 per day.
const rep=(n,f)=>Array.from({length:n},(_,i)=>f(i)),sum=a=>a.reduce((x,y)=>x+y,0),uniq=a=>[...new Set(a)]
export const days=[...'월화수목금토일'],groups=['1-1','1-2','2-1','2-2','3-1','3-2']
const colors=['#e6efff','#e2f4f0','#fef0d9','#efe8fa','#e6f3fb','#fbe6e9','#e4f4de','#fdf3da','#e9eafa','#f9e9dc']
export function seed(){
 let names='김하늘 이서준 박봄 최다온 정유진 한지호 강가람 윤서연 송지우 백민재 신소율 임도윤 오수현'.split(' '),subjects='국어 국어 수학 수학 영어 영어 사회 역사 과학 체육 음악 미술 기술'.split(' ');
 return {start:'08:50',duration:45,rest:10,lunch:60,begin:1,periods:7,noon:[4,4,4],times:{},rooms:['과학실','체육관','음악실','미술실','기술실'].map(n=>[n,n==='체육관'?2:1]),rows:names.map((t,i)=>({t,s:subjects[i],h:rep(9,j=>j>=6?0:i<6?(j%2===i%2?4:0):i>=11?2:3),memo:''})),rules:[{id:'A',a:['9:0','9:1']}],cols:4,extra:false,styles:{},closed:{},off:rep(3,()=>({0:'–',1:'–',46:'–',86:'–'})),nd:5,ok:{},limits:[5,3,2],ban:{},roomRules:[],similar:[],pins:{},plan:{},manual:{}}
}

export const schoolDays=s=>s.weekdays??rep(s.nd,i=>i)
export function model(S,before=S){
 let unitList=[],slots=[],warnings=[],catalog={},results={}
 const list=()=>uniq(S.rows.map(r=>r.t).filter(Boolean)),label=k=>days[Math.floor(k/20)]+' '+(k%20+1)+'교시'
 const get=id=>unitList.find(u=>u.id===id)
 const desc=u=>u.ts.join(', ')+' / '+u.gs.map(i=>groups[i]).join(', ')
 const classSum=g=>unitList.filter(u=>u.gs.includes(g)).length
 const letter=i=>i<26?String.fromCharCode(65+i):letter(Math.floor(i/26)-1)+letter(i%26)
const keys=u=>[...u.ts.map(x=>'T'+x),...u.gs.map(x=>'G'+x),...u.rooms.map(x=>'R'+x)],range=(u,k)=>rep(u.len,i=>k+i)
function run(plan=S.plan){
 let occ={},bad=[],daily={},first={},subs={},total={}
 function add(u,k){
 for(let j of range(u,k)){
 let d=Math.floor(j/20),p=j%20
 for(let key of keys(u)){let a=(occ[key+'|'+j]??=[]);a.push(u)}
 for(let t of u.ts){
 let a=(daily[t+'|'+d]??=[]);a.push(p);if(!p)first[t]=(first[t]||0)+1;total[t]=(total[t]||0)+1
 }
 for(let [g,s] of u.src.map(([r,g])=>[g,S.rows[r].s])){let a=(subs[g+'|'+s+'|'+d]??=[]);a.push(u)}
 }}
 for(let u of unitList){let k=plan[u.id];if(k==null)continue;let reason=test(u,k);if(reason)bad.push([u,reason]);add(u,k)}
 function test(u,k){
 if(!slots.includes(k)||u.unlinked||u.gs.some(g=>S.off[g>>1][k]))return '수업 불가 교시 또는 미연결 분반'
 for(let x of keys(u))if((occ[x+'|'+k]?.length||0)>=(x[0]=='R'?S.rooms.find(r=>r[0]==x.slice(1))[1]:1))return '중복 배정'
 return ''
 }
 return {occ,test,add,bad,daily,first,subs,total}
}
const fail=m=>{throw Error(m)},grade=g=>g<6?g>>1:g-6,gg=g=>groups[g]||((g-5)+'학년 N+1'),amount=g=>slots.filter(k=>!S.off[g][k]).length
function derive(){
 slots=schoolDays(S).flatMap(d=>rep(S.periods,p=>20*d+p))

 catalog={};results={};unitList=[]
 let stock={},refs=new Set
 S.rows.forEach(({t,s,h},i)=>h.forEach((n,g)=>{if(n){let k=i+':'+g;catalog[k]=s+' '+gg(g)+' '+t;stock[k]=n}}))
 function expand(a){
 let same=a.length>1&&uniq(a).length===1
 let parts=uniq(a).map(k=>{
 if(k.startsWith('@')){let x=results[k];if(!x)fail('위에서 완성한 ID만 참조하세요.');refs.add(k);return x}
 if(!catalog[k])fail('참조 중인 배당을 확인하세요.')
 return {src:[k],n:1}
 })
 let src=parts.flatMap(x=>x.src),n=parts[0].n*(same?a.length:1)
 if(uniq(src).length<src.length||parts.some(x=>x.n!==parts[0].n))fail('중복 수업 또는 연속 길이를 확인하세요.')
 let rows=src.map(k=>S.rows[k.split(':')[0]]),gs=src.map(k=>+k.split(':')[1]),ts=rows.map(r=>r.t)
 if(rows.some((r,i)=>rows.some((v,j)=>i!==j&&v.t===r.t&&(v.s!==r.s||gs[i]>=6||gs[j]>=6))))fail('한 교사가 동시에 다른 수업을 맡을 수 없어요.')
 let type=gs.some(g=>g>=6)?'분반':uniq(ts).length<ts.length?'합반':uniq(gs).length<gs.length?'공동 지도':'동시수업'
 return {src,n,text:(parts.length===1?(parts[0].text||''):type)+(n>1?' 연속 '+n+'교시':'')}
 }
 for(let r of S.rules){
 let a=r.a.filter(Boolean),key='@'+r.id
 if(Object.keys(results).some(k=>k.slice(1).toLowerCase()===r.id.toLowerCase())||!r.id||Object.hasOwn(results,key)||[...Object.values(catalog),...S.rows.map(x=>x.s)].some(x=>x.toLowerCase()===r.id.toLowerCase()))fail('ID가 중복되거나 과목명과 같아요.')
 results[key]=a.length>=2?expand(a):null
 }
 function make(src,n,club=''){
 let pairs=src.map(x=>x.split(':').map(Number)),ts=uniq(pairs.map(([i])=>S.rows[i].t)),gs=uniq(pairs.map(x=>x[1]).filter(g=>g<6)),ss=uniq(pairs.map(([i])=>S.rows[i].s))
 let unlinked=!!pairs.find(([,g])=>g>=6&&!gs.some(j=>grade(j)===grade(g)))
 if(club&&unlinked)fail('분반과 같은 학년의 학급을 함께 지정하세요.')
 for(let x of src)if((stock[x]-=n)<0)fail('구성에 사용한 시수가 배당을 초과해요.')
 let block=src.slice().sort().join('_')+'-'+stock[src[0]]
 rep(n,i=>unitList.push({id:block+'-'+i,block,i,n,src:pairs,raw:src,ts,gs,ss,club,unlinked,len:1,rooms:[],title:ss.join('/')+(club?' ['+club+']':''),color:colors[pairs[0][0]%10]}))
 }
 for(let [k,x] of Object.entries(results))if(x&&!refs.has(k))make(x.src,x.n,k.slice(1))
 for(let k in stock)while(stock[k])make([k],1)
 for(let x of S.roomRules){
 let a=roomUnits(x.key).filter(u=>!u.rooms.includes(x.room))
 if(!x.n||a.length<x.n)fail('특별실 배정 시수가 남은 배당을 초과해요.')
 a.slice(0,x.n).forEach(u=>u.rooms.push(x.room))
 }
 let usage=new Map()
 for(let u of unitList.slice().sort((a,b)=>Number(!!S.pins[b.id])-Number(!!S.pins[a.id])||Number(!!S.flexRoom?.[a.id])-Number(!!S.flexRoom?.[b.id]))){
 let k=S.plan[u.id];u.omitted=[]
 if(k==null)continue
 u.rooms=u.rooms.filter(r=>{let key=r+'|'+k,n=usage.get(key)||0
 if(n>=S.rooms.find(x=>x[0]===r)[1]&&S.flexRoom?.[u.id]&&!S.pins[u.id]){u.omitted.push(r);return false}
 usage.set(key,n+1);return true})
 }
 for(let [r,c] of S.rooms)if(unitList.filter(u=>u.rooms.includes(r)).length>slots.filter(k=>S.off.some(o=>!o[k])).length*c)fail(r+'의 사용 가능 시수를 초과해요.')
}
function roomUnits(k){return unitList.filter(u=>k.startsWith('@')?u.club===k.slice(1):u.raw.includes(k))}
function validate(before){
 for(let id in S.plan)if(!get(id)){if(S.pins[id])fail('고정 수업을 먼저 해제하세요.');delete S.plan[id];delete S.manual[id]}
 let m=run()
 for(let [u] of m.bad){if(S.pins[u.id])fail('고정 수업과 충돌해요.');delete S.plan[u.id]}
 for(let t of list()){
 let a=unitList.filter(u=>u.ts.includes(t)),b=S.ban[t]||{}
 if(!Object.keys(b).some(k=>b[k]===1))continue
 let changed=Object.keys(b).some(k=>b[k]===1&&before.ban[t]?.[k]!==1)
 if(changed){
 let match={}
 function trySlot(u,seen){
 for(let k of slots){
 if(seen.has(k)||b[k]===1||u.gs.some(g=>S.off[grade(g)][k])||S.pins[u.id]&&S.plan[u.id]!==k)continue
 seen.add(k)
 if(!match[k]||trySlot(match[k],seen)){match[k]=u;return true}
 }return false}
 if(!a.every(u=>trySlot(u,new Set)))fail(t+' 교사의 배당 '+a.length+'시수를 배치할 시간이 부족해요.')
 }
 let avail=slots.filter(k=>b[k]!==1&&a.some(u=>u.gs.length?u.gs.every(g=>!S.off[grade(g)][k]):!S.off[grade(u.src[0][1])][k]))
 if(avail.length<a.length&&JSON.stringify(before.ban[t])!==JSON.stringify(b)&&Object.keys(b).some(k=>b[k]===1&&before.ban[t]?.[k]!==1))fail(t+' 교사 배당 '+a.length+'시수보다 가능 시간이 적어요.')
 }
}
function issues(m,u,k){
 let a=[],d=Math.floor(k/20),p=k%20,[max,c,f]=S.limits
 for(let t of u.ts){
 let b=S.ban[t]?.[k],v=m.daily[t+'|'+d]||[]
 if(b)a.push([b===1?8:1,t,b===1?'불가':'기피'])
 if(!p&&(m.first[t]||0)>=f)a.push([3,t,'첫 교시 '+f+'회 초과'])
 if(v.length>=max)a.push([4,t,'일일 '+max+'교시 초과'])
 let n=1;for(let j of [-1,1])for(let i=p+j;v.includes(i);i+=j)n++
 if(n>c)a.push([5,t,'최대 연속 '+c+'교시 초과'])
 }
 for(let [r,g] of u.src)if(g<6){
 let s=S.rows[r].s
 if([s,...S.similar.filter(x=>x.includes(s)).flat()].some(z=>m.subs[g+'|'+z+'|'+d]?.some(v=>v.block!==u.block)))a.push([2,groups[g],s+' 분산'])
 }
 return a
}
function audit(){
 warnings=[]
 let m=run({})
 for(let u of unitList.filter(u=>S.plan[u.id]!=null).sort((a,b)=>S.plan[a.id]-S.plan[b.id])){
 let k=S.plan[u.id],a=issues(m,u,k);for(let r of u.omitted)a.push([7,r,'특별실 미배정 · 대체 장소 필요'])
 if(u.i&&S.plan[u.block+'-'+(u.i-1)]!==k-1)a.push([6,u.club,'연속수업 분리'])
 for(let [,t,v] of a)warnings.push([t,label(k)+' · '+u.title+' '+desc(u)+' · '+v,u.id])
 m.add(u,k)
 }
 for(let key in S.ok)if(!warnings.some(w=>JSON.stringify(w)===key))delete S.ok[key]
}
function auto(full=true,keep=true){
 // Repeatable tie breaks let the same input reproduce a reviewable plan.
 let state=73
 function random(){state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296}
 let fixed={},best,score=Infinity
 for(let u of unitList)if(S.plan[u.id]!=null&&(!full||S.pins[u.id]||keep&&S.manual[u.id]))fixed[u.id]=S.plan[u.id]
 let relaxed=false
 for(let u of unitList)if(fixed[u.id]==null)u.rooms.push(...u.omitted)
 let todo=unitList.filter(u=>fixed[u.id]==null&&!u.unlinked)
 // Never relax teacher/class occupancy, calendar exclusions or fixed lessons.
 for(let level of [0,1,2,3,4,5,6,7,8]){
 for(let attempt=0;attempt<(level===0?16:3);attempt++){
 let plan={...fixed},m=run(plan),cost=0
 let order=todo.map(u=>[u,u.n*10+u.ts.length+u.gs.length+u.rooms.length+random()]).sort((a,b)=>b[1]-a[1])
 for(let [u] of order){
 if(plan[u.id]!=null)continue
 let pack=level<6&&u.n>1?todo.filter(v=>v.block===u.block):[u]
 let low=Infinity,pick
 outer:for(let k of slots){
 let v=random()
 for(let x of pack){
 let j=k+(pack.length>1?x.i:0)
 if(level<6&&x.n>1&&unitList.some(y=>y.block===x.block&&fixed[y.id]!=null&&fixed[y.id]!==j+y.i-x.i))continue outer;if(m.test(x,j)&&(level<7||m.test({...x,rooms:[]},j)))continue outer
 let a=issues(m,x,j)
 if(pack.length>1&&x.i){
 let temp=run(plan);for(let y of pack)if(y.i<x.i)temp.add(y,k+y.i)
 a=issues(temp,x,j)
 }
 if(a.some(y=>y[0]>level))continue outer
 if(level>=7&&m.test(x,j))v+=1e7;
 v+=sum(a.map(y=>10**y[0]))+sum(x.ts.map(t=>(m.daily[t+'|'+Math.floor(j/20)]?.length||0)*.15))
 }
 if(v<low){low=v;pick=k}
 }
 if(pick!=null){cost+=Math.floor(low);for(let x of pack)m.add(x,plan[x.id]=pick+(pack.length>1?x.i:0))}
 }
 for(let u of todo.filter(u=>plan[u.id]==null&&u.n===1)){
 let candidates=slots.map(k=>[k,uniq(keys(u).flatMap(x=>m.occ[x+'|'+k]||[]))]).filter(([k,a])=>a.length===1&&a[0].n===1&&fixed[a[0].id]==null&&!u.gs.some(g=>S.off[g>>1][k]))
 let move,price=Infinity
 for(let [k,[v]] of candidates){
 let p={...plan};delete p[v.id];let tmp=run(p)
 if(tmp.test(u,k))continue
 let a=issues(tmp,u,k);if(a.some(y=>y[0]>level))continue
 tmp.add(u,k)
 for(let j of slots){
 if(tmp.test(v,j))continue
 let b=a.concat(issues(tmp,v,j));if(b.some(y=>y[0]>level))continue
 let value=sum(b.map(y=>10**y[0]))
 if(value<price){price=value;move={[u.id]:k,[v.id]:j}}
 }
 if(price===0)break
 }
 if(move){Object.assign(plan,move);m=run(plan);cost+=price}
 }
 let miss=todo.filter(u=>plan[u.id]==null).length,val=miss*1e12+cost
 if(val<score){score=val;best=plan;relaxed=level>=7}
 if(!miss&&level===0)break
 }
 if(score<1e12)break
 }
 S.plan=best;S.flexRoom=Object.fromEntries(unitList.filter(u=>best[u.id]!=null&&(fixed[u.id]!=null?S.flexRoom?.[u.id]:relaxed)).map(u=>[u.id,true]));derive();if(full&&!keep)S.manual={}
}
function mismatch(){return groups.map((g,i)=>[g,classSum(i)-amount(i>>1)]).filter(a=>a[1])}
function options(){return {...catalog,...Object.fromEntries(Object.keys(results).filter(k=>results[k]).map(k=>[k,k.slice(1)]))}}
function resolve(v){if(!v.trim())return ''
let o=options(),a=Object.keys(o).filter(k=>o[k]===v)
if(!a.length)a=Object.keys(o).filter(k=>v.trim().split(/[,\s]+/).filter(Boolean).every(w=>o[k].split(' ').includes(w)))
if(a.length!==1)fail('배당표에서 수업을 하나로 구분할 수 있도록 입력하세요.')
return a[0]}
function nextRule(a=[]){let i=0;while(S.rules.some(x=>x.id===letter(i))||S.rows.some(x=>x.s===letter(i)))i++;S.rules.push({id:letter(i),a})}
 function place(id,k,pin=false){
   const u=get(id)
   if(!u||S.pins[id])fail('고정 수업은 교사별 조건에서 먼저 해제하세요.')
   const pack=pin?unitList.filter(v=>v.block===u.block):[u]
   for(const v of pack){
     if(S.pins[v.id])fail('이미 고정된 수업입니다.')
     delete S.plan[v.id]
   }
   const m=run()
   for(const v of pack){
     const j=k+v.i-u.i
     const reason=m.test(v,j)
     if(reason||v.ts.some(t=>S.ban[t]?.[j]===1))fail(reason||'교사 불가 시간입니다.')
     S.plan[v.id]=j
     S.manual[v.id]=true
     if(pin)S.pins[v.id]=true
     m.add(v,j)
   }
 }
 function release(id){
   for(const v of unitList)if(v.block===get(id)?.block){
     delete S.plan[v.id];delete S.pins[v.id];delete S.manual[v.id]
   }
 }
 derive()
 validate(before)
 audit()
 const pending=unitList.filter(u=>S.plan[u.id]==null)
 return {units:unitList,slots,warnings,pending,teachers:list(),gaps:mismatch(),classSum,amount,
   options:options(),results,resolve,nextRule,roomUnits,auto,place,release,desc,gg,label}
}
