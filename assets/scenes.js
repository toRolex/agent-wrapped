const high=a=>a.indexOf(Math.max(...a))
const models=F.models.filter(m=>m.model!=='unknown')
const priced=models.filter(m=>m.usd>0).sort((a,b)=>b.usd-a.usd)
const months=F.months.filter(m=>m.n>=50).slice(-4),words=months.filter(m=>m.phrase)
const sentence=F.sentences[0],shortest=F.shorts[0],shortPrice=F.expensiveShort
const peakHour=high(F.hours),night=sum(F.hours.slice(0,6)),peakCell=high(F.byHour)
const weekday='周'+'一二三四五六日'[Math.floor(peakCell/24)]
const themesTotal=sum(F.counts.map(r=>r[1]))
const project=F.project,firstIdea=project.launches[0]
const handle=F.demo?'演示数据':F.name
const season=F.active[0].replace('-','.')+' 至 '+F.active.at(-1).replace('-','.')
const personal=F.title||(
 F.valid<2?'初次见面':F.peakN>=5?'并行调度员':F.streak>=30?'长跑选手':
 F.pairs.length>=3?'模型搭配师':F.prompts&&night>F.prompts*.3?'午夜探索者':
 F.counts.length?F.counts[0][0]+'探索者':'好奇心收藏家')
const sets=[],chapters=[],titles=[],duration=[],quizzes=new Map(),answers={}
function chapter(name){
 if(chapters.at(-1)?.[0]===sets.length)chapters.pop()
 chapters.push([sets.length,name])
}
function add(name,fn,seconds=7){sets.push(fn);titles.push(name);duration.push(seconds*1000)}
function question(title,query,choices,correct){
 const id=sets.length
 quizzes.set(id,{choices,correct})
 add('猜猜看 · '+title,()=>head('猜猜看',99,32)+mid(150,query,20)+
   choices.map((v,i)=>ani('up',left(218+i*65,'ABC'[i],18,color())+left(218+i*65,v,22,undefined,226,65)+right(218+i*65,'→',21)+
     fade(.48,box(20,235+i*65,320,1,style().fg)),.1*i)).join('')+foot('点一个答案，下一页揭晓。'),14)
 return ()=>answers[id]==null?'':answers[id]===correct?'猜对了！':'答案是'
}
function wrapPage(i,raw=false){
 const title=titles[i]
 const kind=['打开年度报告','年度 Token','年度原话','24 小时','口头禅 Top 6'].indexOf(title)
 const layer=kind<0?3:kind
 const css=raw?'<style>'+fontRules.filter(rule=>[style().font,style().digits].some(f=>rule.includes('family:'+f+';'))).join('')+'</style>':''
 return '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1440" viewBox="0 0 360 480" class="'+(raw?'still':'slide')+'" aria-label="'+title+'" xml:space="preserve">'+css+defs()+box(0,0,360,480,style().bg)+backdrop(layer)+sets[i]()+imprint(i)+'</svg>'
}
chapter('这一年')
add('打开年度报告',()=>feature(0),0)
add('重逢',()=>head(F.name==='我'?'你好。':'你好，'+F.name+'。',99,31)+motif(234)+
 number(251,dateLabel(F.active[0]),44,style().fg)+foot('今年的第一条 AI 回复。',F.valid>1?'后来的故事，从这天开始。':'故事从这天开始。'),5)
add('会话与消息',()=>head('你们聊了多少次？')+number(214,F.valid,91)+mid(252,'个会话',18)+
 trace('M20 294H340',color())+row(338,'你发出的消息',num(F.prompts)+' 条')+(F.prompts?foot('平均每个活跃日 '+num(Math.max(1,Math.round(F.prompts/F.active.length)))+' 条。'):''))
const active=new Set(F.active)
add('连续的日子',()=>head('最长的一段，连续聊了',90,21)+number(192,F.streak,89)+mid(223,'天',18)+
 join(53,i=>ani('bar',join(7,j=>{
   const day=new Date(Date.UTC(F.year,0,i*7+j+1)).toISOString()
   if(!day.startsWith(String(F.year)))return ''
   return fade(active.has(day.slice(5,10))?1:.18,box(21+6*i,265+10*j,4.7,8,color(),theme===0?2:0))
 }),.016*i))+left(354,'01 月',11)+right(354,'12 月',11)+foot(F.streakRange,'全年共活跃 '+F.active.length+' 天。'))
if(F.total){
 chapter('你的算力账单')
 const days=Object.entries(F.daily).sort(),peak=days.reduce((best,v)=>best[1]>v[1]?best:v)
 add('年度 Token',()=>feature(1))
 add('每一百个 Token',()=>head('每百个 Token 里',83)+mid(118,'约 '+Math.round(F.cache*100/F.total)+' 个来自缓存。',19)+
  join(100,i=>ani('scaleIn',box(24+i%10*16,160+Math.floor(i/10)*17,12,13,
    color(i<Math.round(F.cache*100/F.total)?0:i<Math.round((F.cache+F.input+F.write)*100/F.total)?1:2),theme===0?6:1),.014*i))+
  [['缓存读取',F.cache],['新输入与写入',F.input+F.write],['生成输出',F.output]].map(([name,v],i)=>
   left(181+i*61,name,14,color(i),141,206)+left(207+i*61,pct(v,F.total),21,color(i),134,206)).join('')+
   foot('新输入 '+abbrev(F.input)+'，生成输出 '+abbrev(F.output)+'。'))
 add('峰值日',()=>head(dateLabel(peak[0])+'这一天',82,21)+number(158,abbrev(peak[1]),56)+mid(191,'T O K E N S',15)+
   days.map(([,v],i)=>{const x=23+314*i/days.length;return trace('M'+x+' 357v-'+(1+136*v/peak[1]),v===peak[1]?color():color(i%4+1),Math.min(8,245/days.length),.8*i/days.length)}).join('')+
   foot('这一天占全年用量的 '+pct(peak[1],F.total)+'。'))
 if(F.usd){
  add('年度算力账单',()=>head('API 等价小票',87)+
    ['新输入','缓存读取','缓存写入','生成输出'].map((name,i)=>row(148+39*i,name,cash(F.spend[i]),i)).join('')+
    trace('M20 300H340',color())+number(361,cash(F.usd),52)+
    foot('平均每个活跃日 '+cash(F.usd/F.active.length)+'。'),9)
  if(priced.length)add('模型费用',()=>head('模型费用折算',86,24)+ranking(priced.slice(0,6).map(m=>[display(m.model),m.usd]),136,42,cash)+
    foot(display(priced[0].model)+' 占了总费用的 '+pct(priced[0].usd,F.usd)+'。'),9)
 }
 if(shortPrice&&shortPrice[3]>.02){
  const answer=question('两个字的价格','最贵的两字短句，折合多少钱？',[cash(shortPrice[3]/9),cash(shortPrice[3]),cash(shortPrice[3]*7)],1)
  add('两个字的价格',()=>theme===0?
   head(dateLabel(shortPrice[0])+'，你说了一句「'+shortPrice[2]+'」。',81,18)+number(160,cash(shortPrice[3]),70,style().fg)+
   mid(194,answer()||'两字短句最高估值',14)+foot('这一轮处理了 '+num(shortPrice[4])+' 个 Token。'):
   head(answer()+'「'+shortPrice[2]+'」',120,40)+motif(238)+number(259,cash(shortPrice[3]),69,style().fg)+
   foot(dateLabel(shortPrice[0])+'，这一轮处理了 '+num(shortPrice[4])+' 个 Token。'))
 }
 if(F.expensive)add('最贵的一句话',()=>head(dateLabel(F.expensive[0])+'，你发了一条',93,21)+number(202,F.expensive[1],86)+
  mid(240,'字的消息',23)+number(345,cash(F.expensive[3]),54)+
  foot('这一轮处理了 '+num(F.expensive[4])+' 个 Token。'))
}
chapter('分身与时间')
if(F.totalExec>=3600000)add('总工时',()=>head('AI 累计为你工作了',90,21)+motif()+
 number(258,num(Math.round(F.totalExec/3600000))+' h',74,style().fg)+
 (F.totalExec>=86400000?foot('按每天 8 小时算，相当于 '+num(Math.round(F.totalExec/28800000))+' 个工作日。'):''))
if(F.wall)add('并发与自然时长',()=>head('去掉重叠，一共陪了你',91,23)+number(178,timeValue(F.wall),50)+
 F.level.map((v,i)=>{const h=v/Math.max(1,...F.level)*93;return ani('bar',box(23+i*13.2,307-h,10,h,color(i%3)),i*.022)}).join('')+
 mid(330,'0 点到 23 点运行分布',12)+foot('平均 '+(F.totalExec/F.wall).toFixed(2)+' 个会话并行，最高 '+F.peakN+' 个。','峰值出现在 '+F.peakTime.replace('T','  ')+'。'),9)
if(F.longest)add('最长单轮',()=>head('耗时最长的一轮')+motif()+number(258,timeValue(F.longest),46,style().fg)+
 foot('共记录了 '+num(F.exact)+' 个完整轮次。'))
if(F.prompts){
 const answer=F.hours.filter(n=>n===F.hours[peakHour]).length===1?
  question('你的生物钟','你最常在几点找 AI？',[h2((peakHour+9)%24),h2((peakHour+5)%24),h2(peakHour)],2):()=>'并列高峰之一'
 add('24 小时',()=>clockPage(answer()))
 add('午夜之后',()=>head('凌晨 0 点到 6 点',92)+motif()+number(254,pct(night,F.prompts),68,style().fg)+
  foot(num(F.prompts)+' 条消息里，'+num(night)+' 条发在凌晨。',F.totalExec?'占全年运行时长的 '+pct(F.night,F.totalExec)+'。':undefined))
 add('一周指纹',()=>head('一周里的 168 个小时',78,22)+at(180,227,join(168,i=>{
   const w=Math.sqrt(F.byHour[i]/Math.max(1,F.byHour[peakCell])),d=Math.floor(i/24),r=43+13*d
   return group('transform="rotate('+i%24*15+')"',ani('scaleIn',box(-w*r*.115,-r,2*w*r*.115,11,color(d),2),i*.007))
 }))+join(7,i=>label(51+43*i,370,'周'+'一二三四五六日'[i],12,color(i)))+
 foot(weekday+' '+h2(peakCell%24)+' 最密集，共 '+num(F.byHour[peakCell])+' 条。','由内到外是周一到周日，正上方是零点。'),9)
 chapter('你是怎么说话的')
 add('你写了多少字',()=>head('你写给 AI 的话')+number(222,F.chars,80)+mid(261,'个字',18)+
  row(336,'平均每条',num(Math.round(F.chars/F.prompts))+' 字')+foot('最长一条有 '+num(F.longestPrompt[0])+' 字。',dateLabel(F.longestPrompt[1])+'，你还记得在聊什么吗？'))
 add('最长的对话',()=>head('最能聊的那场',86,23)+number(182,num(F.turnMax[0])+' 轮',70)+
  trace('M30 230H330',color())+mid(274,'首尾相隔最久的那场',20)+number(358,F.spanMax[1]?F.spanMax[1]+' 天':'不到一天',57)+
  foot(F.spanMax[2]+' 至 '+F.spanMax[3]+'，共 '+num(F.spanMax[0])+' 条消息。'))
 const wordAnswer=F.sentences.length>=3&&sentence[1]>F.sentences[1][1]?
  question('年度原话','只发一句，你最常说哪句？',[F.sentences[1][0],sentence[0],F.sentences[2][0]],1):()=>''
 if(sentence)add('年度原话',()=>feature(2,wordAnswer()))
 if(F.phrases.length)add('口头禅 Top 6',phrasePage,8)
 if(shortest)add('最短的接话',()=>head('AI 写了 '+num(shortest[1])+' 个字。',95,25)+mid(143,'你只说了',18)+
   (theme===3?chromeText(180,253,shortest[0],104,314):motif(260)+ani('silver',mid(293,shortest[0],92)))+
   foot(dateLabel(shortest[2])+'，只发了 '+Array.from(shortest[0]).length+' 个字符。'))
 if(months.length>=2)add('提示词的变化',()=>head('每句话有多长？',80)+mid(112,'每月提示词长度中位数',13)+
  months.map((m,i)=>left(157+i*38,+m.m+' 月',14)+ani('row',box(76,143+i*38,171*m.median/Math.max(...months.map(v=>v.median)),16,color(i)),i*.07)+right(157+i*38,m.median+' 字',15)).join('')+
  ['问句','交办','写明限制'].map((k,j)=>at(69+j*110,0,months.map((m,i)=>ani('bar',box(-40+i*21,354-m.flags[j]*74,16,m.flags[j]*74,color(i)),.09*i)).join('')+
   label(0,379,k+' '+pct(months.at(-1).flags[j]),12))).join('')+mid(424,+months.at(-1).m+' 月的表达风格占比',13),9)
 if(words.length>=2)add('每个月的高频词',()=>head('那时候，你总爱说……',90,23)+words.map((m,i)=>ani('up',
  left(151+i*62,+m.m+' 月',15)+left(151+i*62,m.phrase[0],23,color(i),164,89)+right(151+i*62,num(m.phrase[1])+' 次')+
  left(174+i*62,m.runners.map(v=>v.join('  ')).join('    '),12,undefined,249,89),i*.12)).join('')+
  foot('每个月说得最多的三个词。'))
}
chapter('模型与搭档')
if(models.length)add('模型榜',()=>head('最常接话的模型',86)+ranking(models.slice(0,5).map(m=>[display(m.model),m.n]),145,49)+
 foot('今年一共用过 '+models.length+' 个模型。'))
const leaders=F.monthly.flatMap((v,i)=>v.length?[[i,...v[0]]]:[])
if(leaders.length>=2)add('模型换班',()=>{
 const names=[...new Set(leaders.map(v=>v[1]))]
 return head('每月最常用模型',75,22)+names.map((name,i)=>{
  const model=models.find(m=>m.model===name)
  if(!model)return ''
  const points=leaders.map(([m,,n],j)=>[23+j*313/(leaders.length-1),181-78*model.months[m]/n])
  return trace('M'+points.map(p=>p.join(' ')).join('L'),color(i),2,i*.05)+points.map(([x,y])=>dot(x,y,3,color(i))).join('')
 }).join('')+leaders.map(([m,k,n],i)=>at(0,212+i*Math.min(32,190/leaders.length),
  left(0,m+1+' 月',12)+left(0,display(k),14,color(names.indexOf(k)),180,73)+right(0,num(n),13))).join('')+
  mid(431,'折线显示各模型每月的相对用量',12)
},10)
if(F.pairs.length)add('年度模型组合',()=>{
 const [a,b]=F.pairs[0][0].split(' + ').map(display)
 return head('你的年度模型组合',89)+motif()+mid(201,a,28)+mid(253,'×',32,color())+mid(302,b,28)+
  foot('在 '+num(F.pairs[0][1])+' 个会话里一起出场。')
})
chapter('想法与作品')
if(themesTotal)add('你的注意力',()=>{
 let start=-Math.PI/2
 return head('脑子里装了什么？',74,24)+at(180,189,F.counts.map(([,n],i)=>{
  const end=start+tau*n/themesTotal
  const arc=trace('M'+xy(start,78)+'A78 78 0 '+(end-start>Math.PI?1:0)+' 1 '+xy(end-.0001,78),color(i),27,i*.11)
  start=end;return arc
 }).join('')+label(0,0,pct(F.counts[0][1],themesTotal),24)+label(0,23,F.counts[0][0],14))+
 F.counts.map(([name,n],i)=>at(i%2*164,310+Math.floor(i/2)*24,left(0,name,13,color(i))+right(0,pct(n,themesTotal),13,undefined,69,172))).join('')+
 mid(426,'你今年最常聊起的话题是「'+F.counts[0][0]+'」',12)
},9)
if(project.total)add('从讨论到动手',()=>head('从讨论到动手',89)+
 [[project.total,'聊过的目录'],[project.active,'动过手写入'],[project.drafts,'聊过方案和想法'],[project.newIdeas,'提过新建项目']].map(([n,k],i)=>row(154+i*55,k,num(n)+' 个',i)).join('')+
 foot('其中 '+project.planOnly+' 个只聊过，还没动手。'))
if(project.planOnly)add('还在讨论的想法',()=>head('那些还在讨论的想法',95,23)+ranking(project.topics.slice(0,4),160,53)+
 foot('这些想法，今年还停留在讨论里。'))
if(firstIdea)add('最快的第一次动手',()=>head('从想法到第一次写入',90,23)+motif()+number(260,num(Math.ceil(firstIdea[0]/1000))+' 秒',64,style().fg)+
 foot(dateLabel(firstIdea[1])+'，提出想法后立刻动了手。'))
chapter('年度称号')
const observations=[
 F.peakN>1?'忙的时候，'+F.peakN+' 个会话一起跑。':'今年活跃了 '+F.active.length+' 天。',
 sentence?'你单独发了 '+sentence[1]+' 次「'+sentence[0]+'」。':'最长连续 '+F.streak+' 天都有回应。',
 F.counts.length?'你常问起「'+F.counts[0][0]+'」。':'这一年，留下 '+num(F.valid)+' 次会话。'
]
add('你的年度称号',()=>head(F.name==='我'?'今年的你是':F.name+'，今年的你是',89,21)+motif(205)+ani('lift',mid(222,personal,45,style().fg))+
 (F.note?F.note.match(/.{1,14}/gu):observations).map((s,i)=>ani('up',mid(327+30*i,s,17),i*.13)).join(''),9)
add('年度总览',()=>head(personal,91,31)+row(145,'会话总数',num(F.valid))+row(192,'活跃天数',F.active.length+' 天',1)+
 row(239,'最长连续',F.streak+' 天',2)+row(286,'发出消息',num(F.prompts)+' 条',3)+
 (F.total?row(333,'Token 用量',abbrev(F.total),4):'')+
 foot(models.length?'年度模型   '+display(models[0].model):season,sentence?'年度短句   「'+sentence[0]+'」 × '+sentence[1]:undefined),9)
