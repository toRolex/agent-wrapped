import {readFileSync} from 'node:fs'
import {classify} from './words.mjs'

const rates=JSON.parse(readFileSync(new URL('../assets/rates.json',import.meta.url)))
const shift=8*3600000
const date=t=>new Date(t+shift).toISOString()
const day=t=>date(t).slice(5,10)
const hour=t=>new Date(t+shift).getUTCHours()
const zeros=n=>Array(n).fill(0)
const sum=arr=>arr.reduce((a,b)=>a+b,0)
const highest=(arr,score)=>arr.reduce((m,v)=>!m||score(v)>score(m)?v:m,null)
function ranking(arr){
 const totals=new Map()
 for(const item of arr)if(item)totals.set(item,(totals.get(item)||0)+1)
 return [...totals].sort((a,b)=>b[1]-a[1])
}

function summarizeTime(intervals){
 const timeline=[]
 for(const ranges of intervals){
  let current
  for(const [a,b] of ranges.sort((x,y)=>x[0]-y[0])){
   if(!current||current[0]<a){
    current=[b,-1]
    timeline.push([a,1],current)
   }else current[0]=Math.max(current[0],b)
  }
 }
 let n=0,wall=0,totalExec=0,peakN=0,peakTime='',last
 const level=zeros(24)
 for(const [t,delta] of timeline.sort((a,b)=>a[0]-b[0]||a[1]-b[1])){
  if(n>0){
   wall+=t-last;totalExec+=n*(t-last)
   while(last<t){
    const until=Math.min(t,(Math.floor(last/3600000)+1)*3600000)
    level[hour(last)]+=n*(until-last)
    last=until
   }
  }
  n+=delta
  if(n>peakN){peakN=n;peakTime=date(t).slice(5,16)}
  last=t
 }
 return {level,wall,totalExec,night:sum(level.slice(0,6)),peakN,peakTime}
}

function safeModel(s){
 const id=String(s||'').split('/').pop().toLowerCase()
 if(!/^(?:gpt-|claude-|gemini-|o[134](?:-|$)|deepseek-|mistral-|qwen|llama|grok-|glm-|kimi-)[a-z0-9.:-]{0,40}$/.test(id))return 'unknown'
 return id
}

function countUsage(record,stat,tables){
 const {at,model,amounts,think}=record
 const total=sum(amounts)
 const entry=tables[model]??={model,n:0,total:0,missing:0,usd:0,months:zeros(12)}
 entry.n++;entry.months[+day(at).slice(0,2)-1]++;entry.total+=total
 const [input,cache,write,output]=amounts
 stat.input+=input;stat.cache+=cache;stat.write+=write;stat.output+=output;stat.think+=think
 stat.n++;stat.total+=total
 stat.daily[day(at)]=(stat.daily[day(at)]||0)+total
 const base=model.replace(/-20\d\d-\d\d-\d\d$/,'')
 const rate=rates[model]||rates[base]||rates[base+'-preview']
 if(!rate||amounts.some((v,i)=>v>0&&rate[i]==null)){
  stat.unpriced+=total;entry.missing+=total
  return null
 }
 const costs=amounts.map((v,i)=>v*rate[i]/1e6)
 costs.forEach((v,i)=>stat.spend[i]+=v)
 const usd=sum(costs)
 stat.usd+=usd;entry.usd+=usd
 return usd
}

function summarizePrompts(prompts){
 const hours=zeros(24),byHour=zeros(168)
 for(const p of prompts){
  hours[hour(p.at)]++
  byHour[((new Date(p.at+shift).getUTCDay()+6)%7)*24+hour(p.at)]++
 }
 const longest=highest(prompts,p=>p.length)
 const months=[]
 for(let i=1;i<=12;i++){
  const m=String(i).padStart(2,'0')
  const rows=prompts.filter(p=>day(p.at).startsWith(m)).sort((a,b)=>a.length-b.length)
  const n=rows.length
  if(!n)continue
  const [phrase,...rest]=ranking(rows.flatMap(p=>p.phrases))
  const median=(rows[Math.floor(n/2)].length+rows[Math.floor((n-1)/2)].length)/2
  months.push({m,n,median,phrase,runners:rest.slice(0,2),flags:[0,1,2].map(k=>rows.filter(p=>p.flags[k]).length/n)})
 }
 const priced=prompts.filter(p=>p.usd>0&&!p.incomplete)
 function costliest(list){
  const p=highest(list,v=>v.usd)
  return p?[day(p.at),p.length,p.exact,p.usd,p.tokens]:null
 }
 return {hours,byHour,months,prompts:prompts.length,chars:sum(prompts.map(p=>p.length)),
  longestPrompt:longest?[longest.length,day(longest.at)]:null,counts:ranking(prompts.map(p=>p.topic)),
  sentences:ranking(prompts.map(p=>p.exact)).slice(0,8),phrases:ranking(prompts.flatMap(p=>p.phrases)).slice(0,9),
  confirmed:priced.length,expensive:costliest(priced),expensiveShort:costliest(priced.filter(p=>p.exact&&p.length===2))}
}

function summarizeProjects(map){
 const all=[...map.values()].filter(p=>p.inputs)
 const drafts=all.filter(p=>p.discussed||p.idea)
 const planning=drafts.filter(p=>!p.write)
 const launches=all.filter(p=>p.write>p.idea&&p.write-p.idea<=604800000)
  .map(p=>[p.write-p.idea,day(p.idea)]).sort((a,b)=>a[0]-b[0]).slice(0,1)
 return {total:all.length,active:all.filter(p=>p.write).length,drafts:drafts.length,planOnly:planning.length,
  newIdeas:all.filter(p=>p.idea).length,topics:ranking(planning.map(p=>ranking(p.topics)[0]?.[0]||'其他')),launches}
}

export function createYear(year){
 const start=Date.UTC(year,0,1)-shift,end=Date.UTC(year+1,0,1)-shift
 const events=new Map()
 function emit(e){
  if(!(e.at>=start&&e.at<end)||!e.session||!e.id)return
  const key=e.kind+'|'+e.id
  const r={session:e.session,at:e.at,kind:e.kind}
  switch(e.kind){
   case 'prompt':
    r.info=classify(e.text)
    r.project=e.project
    break
   case 'reply':r.length=Array.from(e.text||'').length;break
   case 'edit':r.project=e.project;break
   case 'span':
    if(!(e.start<e.at&&e.at-e.start<=86400000))return
    r.start=Math.max(start,e.start)
    break
   case 'usage':
    r.model=safeModel(e.model)
    r.amounts=[e.input,e.cache,e.write,e.output].map(n=>Number.isSafeInteger(n)&&n>0?n:0)
    if(!sum(r.amounts))return
    r.think=Number.isSafeInteger(e.think)?Math.min(r.amounts[3],Math.max(0,e.think)):0
    if(events.has(key)&&sum(events.get(key).amounts)>=sum(r.amounts))return
    break
   default:return
  }
  events.set(key,r)
 }
 function finish(){
  const sessions=Map.groupBy(events.values(),e=>e.session)
  const stats={input:0,cache:0,write:0,output:0,think:0,total:0,n:0,usd:0,unpriced:0,spend:zeros(4),daily:{},valid:0,usageSessions:0,exact:0,longest:0}
  const table=Object.create(null),pairs=[],intervals=[],dates=new Set(),prompts=[],shorts=[],convos=[],projects=new Map()
  for(const list of sessions.values()){
   if(!list.some(e=>e.kind==='reply'||e.kind==='usage'))continue
   stats.valid++
   list.sort((a,b)=>a.at-b.at)
   const spans=list.filter(e=>e.kind==='span').map(e=>[e.start,e.at])
   const measured=spans.length>0
   for(const [a,b] of spans){stats.exact++;stats.longest=Math.max(stats.longest,b-a)}
   intervals.push(spans)
   const used=new Set(),local=[]
   let previous,last,reply,hasUsage=false
   for(const e of list){
    const t=e.at
    if(e.kind==='span')continue
    if(e.kind==='usage'||e.kind==='reply')dates.add(day(t))
    if(!measured&&previous&&e.kind!=='prompt'&&t>previous&&t-previous<=300000)spans.push([previous,t])
    previous=t
    if(e.kind==='prompt'){
     last=null
     if(!e.info){reply=null;continue}
     last={...e.info,at:t,usd:0,tokens:0}
     if(reply&&last.exact&&last.length<=4&&reply.length>=150&&t-reply.at<=3600000)
      shorts.push([last.exact,reply.length,day(t)])
     reply=null
     prompts.push(last);local.push(t)
    }
    if(e.project&&(e.kind==='edit'||e.info)){
     const p=projects.get(e.project)||{inputs:0,topics:[]}
     if(e.kind==='edit')p.write=Math.min(t,p.write??t)
     else{
      p.inputs++;p.topics.push(e.info.topic)
      if(e.info.flags[3])p.idea=Math.min(t,p.idea??t)
      p.discussed||=e.info.flags[4]
     }
     projects.set(e.project,p)
    }
    if(e.kind==='reply'&&e.length)reply=e
    if(e.kind==='usage'){
     hasUsage=true
     const usd=countUsage(e,stats,table)
     if(e.model!=='unknown')used.add(e.model)
     if(last&&t-last.at<=86400000){
      last.incomplete||=usd===null
      last.usd+=usd||0;last.tokens+=sum(e.amounts)
     }
    }
   }
   if(hasUsage)stats.usageSessions++
   const names=[...used].sort()
   for(let i=0;i<names.length;i++)for(const next of names.slice(i+1))pairs.push(names[i]+' + '+next)
   if(local.length)convos.push([local.length,Math.floor((local.at(-1)-local[0])/86400000),day(local[0]),day(local.at(-1))])
  }
  if(!stats.valid)return null
  const models=Object.values(table).sort((a,b)=>b.n-a.n)
  const monthly=zeros(12).map((_,i)=>models.filter(m=>m.model!=='unknown'&&m.months[i])
    .map(m=>[m.model,m.months[i]]).sort((a,b)=>b[1]-a[1]).slice(0,3))
  const active=[...dates].sort()
  let run=0,streak=0,streakRange='',prev
  active.forEach((d,i)=>{
   const t=Date.parse(year+'-'+d)
   run=t-prev===86400000?run+1:1;prev=t
   if(run>streak){streak=run;streakRange=active[i-run+1]+'  →  '+d}
  })
  return {year,...stats,active,streak,streakRange,models,monthly,pairs:ranking(pairs).slice(0,3),
   ...summarizeTime(intervals),...summarizePrompts(prompts),shorts:shorts.sort((a,b)=>b[1]-a[1]).slice(0,1),
   convs:convos.length,turnMax:highest(convos,c=>c[0]),spanMax:highest(convos,c=>c[1]),project:summarizeProjects(projects)}
 }
 return {emit,finish}
}
