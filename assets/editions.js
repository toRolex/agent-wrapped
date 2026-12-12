// Render the numeral itself into a height map, then sample a studio light strip.
// Keep the result for both the story and offline PNG export.
const chromeCache=new Map()
function chromeText(x,y,value,size,max){
 const key=[value,size,max].join('/')
 const width=Math.ceil(max*3),height=Math.ceil(size*3.1)
 if(!chromeCache.has(key)){
  const make=()=>{
   const canvas=document.createElement('canvas')
   canvas.width=width;canvas.height=height
   return canvas.getContext('2d',{willReadFrequently:true})
  }
  const ctx=make(),blur=make()
  ctx.font='860 '+size*3+'px AWunbounded, AWzcoolxiaowei, sans-serif'
  const bounds=ctx.measureText(value)
  ctx.textAlign='center'
  ctx.fillText(value,width/2,(height+bounds.actualBoundingBoxAscent-bounds.actualBoundingBoxDescent)/2,width-10)
  const surface=ctx.getImageData(0,0,width,height),pixels=surface.data
  blur.filter='blur('+Math.max(3,size*.16)+'px)'
  blur.drawImage(ctx.canvas,0,0)
  const soft=blur.getImageData(0,0,width,height).data
  const lights=[18,53,247,254,16,45,202,12,8,143,255,250,42,12,15,194,255,34,123]
  for(let k=width+1;k<width*(height-1);k++){
   const i=k*4
   if(!pixels[i+3])continue
   const u=k%width,v=Math.floor(k/width)
   const dx=(soft[i+7]-soft[i-1])*.095+.41*Math.sin(u/29+v/43)
   const dy=(soft[i+width*4+3]-soft[i-width*4+3])*.095+.43*Math.cos(u/37-v/21)
   const pos=9+8.94*Math.sin((.52*dx+1.27*dy+.84)/(dx*dx+dy*dy+1)*2.8)
   const a=Math.floor(pos),light=lights[a]+(pos-a)*(lights[a+1]-lights[a])
   const rim=Math.max(0,1-Math.abs(soft[i+3]-128)/35)*128
   pixels[i]=light+rim;pixels[i+1]=light+rim+2;pixels[i+2]=light+rim+10
  }
  ctx.putImageData(surface,0,0)
  chromeCache.set(key,ctx.canvas.toDataURL())
 }
 return ani('shine','<image aria-label="'+value+'" x="'+(x-width/6)+'" y="'+(y-height/6)+'" width="'+width/3+'" height="'+height/3+'" href="'+chromeCache.get(key)+'"/>')
}
const digits=(x,y,v,s,max=312,align='middle',fill=style().fg,weight=450)=>
 label(x,y,v,s,fill,align,max,style().digits,weight)
function imprint(i){
 const p=String(i+1).padStart(2,'0'),yr=String(F.year),period=F.range||season
 switch(theme){
  case 0:return digits(32,28,'PLAY',16,90,'start')+digits(340,28,'SP   '+yr,16,110,'end')+
   left(460,handle,14,undefined,125)+digits(340,460,period,15,184,'end')
  case 1:return digits(25,34,'AW   /   '+yr,10,124,'start')+right(34,handle+'     '+p,12,undefined,175,333)
  case 2:return digits(180,27,'A W    /    '+yr+'    +    '+p,9)+mid(459,handle+'     /     '+period,10)
  case 3:return digits(17,17,'AW   '+yr,9,146,'start')+digits(343,17,p+' / '+sets.length,9,132,'end')+
   left(472,handle,10,undefined,117,17)+digits(343,472,period,8,179,'end')
  case 4:return digits(17,27,'Agent Wrapped',11,165,'start',undefined,650)+digits(343,27,yr+'  /  '+p,11,144,'end')+
   left(465,handle,11,undefined,120,17)+right(465,period,11,undefined,194,343)
 }
}
function feature(kind,answer=''){
 const cover=kind===0,usage=kind===1
 const word=sentence?.[0],count=sentence?.[1]
 const unit=F.total>=1e8?'亿':F.total>=1e4?'万':''
 const value=cover?String(F.year):usage?abbrev(F.total).split(' ')[0]:num(count)
 const caption=cover?'我的 AI 年报':usage?'全年处理量':answer+'单独发出「'+word+'」'
 const desc=cover?F.active.length+' 个活跃日':usage?unit+'  TOKEN':'次'
 const cache=pct(F.cache,F.total)+' 来自缓存读取'
 const second=F.sentences[1],other=second?'「'+second[0]+'」单独发了 '+num(second[1])+' 次':'年度短句'
 const detail=cover?num(F.valid)+' 个会话':usage?cache:other
 switch(theme){
  case 0:return head(cover?caption:usage?'这一年，AI 为你处理了':answer+'你对 AI 说了',106,cover?33:18)+
   (kind===2?ani('lift',mid(159,'「'+word+'」',59)):number(191,value,cover?104:92,style().fg,291))+
   mid(222,cover?'还记得第一次见面吗？':usage?desc:'单独发了 '+value+' 次',cover?15:21)+
   foot(cover?dateLabel(F.active[0])+'，今年的第一条回复':detail)
  case 1:return left(87,kind===2?answer+'你单独发了':caption,26,undefined,301,25)+
   number(186,value,cover?88:72,color(),295)+right(228,kind===2?'次「'+word+'」':cover?'年度航行记录':desc,26,undefined,295,328)+
   left(454,cover?desc:usage?'缓存读取 '+pct(F.cache,F.total):'年度短句',16,'#101e3c',156)+
   right(454,usage?num(F.total):detail,15,'#101e3c',150)
  case 2:return head(caption,86,18)+number(158,value,55,style().fg,303)+mid(195,desc,15,color())+
   ani('rise',star(180,270,kind===1?4:10,style().fg))+foot(detail)
  case 3:return head(caption,142,22)+chromeText(180,239,value,kind===2?135:98,344)+mid(342,desc,21)+mid(376,detail,14)
  case 4:return left(78,kind===2?answer+'你常发的短句':caption,23)+
   (cover?number(264,value,56,style().fg,152):usage?number(273,value,89,'white',322):
    ani('lift',mid(258,word,71,'white',246))+digits(19,430,value,63,181,'start'))+
   (usage?left(429,'缓存读取 '+pct(F.cache,F.total),13):'')+
   right(432,cover?desc+'，'+detail:usage?unit+' Token':'次单独发送',cover?16:22,undefined,cover?315:137)
 }
}
function clockPage(answer){
 const h=F.hours,max=h[peakHour],time=h2(peakHour),note=num(max)+' 条消息'
 const name=answer+'消息高峰'
 if(theme===2){
  return head(name,77,18)+at(180,240,h.map((v,i)=>{
   const angle=i*tau/24-Math.PI/2
   return group('transform="rotate('+i*15+')"',ani('scaleIn',join(Math.round(v/max*34),k=>box(-3,-67-k*2.14,6,1.47,i===peakHour?'#ff874d':'#e4effb')),i*.025))+
    digits(148*Math.cos(angle),148*Math.sin(angle)+3,String(i).padStart(2,'0'),7.5)
  }).join(''))+digits(180,242,time,19)+mid(264,note,13,color(1))+mid(421,'一天的 24 个时段',13)
 }
 if(theme===4){
  const points=h.map((v,i)=>[23+i*13.6,258-v/max*104])
  const curve='M'+points.map(p=>p.join(' ')).join('L')
  return left(78,name,22)+
   '<defs><filter id="bleed" x="-40%" y="-70%" width="180%" height="240%"><feGaussianBlur stdDeviation="15"/></filter></defs>'+
   group('filter="url(#bleed)"',path(curve,'#ff026a',39)+at(0,19,path(curve,'#481ab1',25)))+
   trace(curve,'white',1.6)+points.map(([x,y],i)=>dot(x,y,i===peakHour?4:2,i===peakHour?'#ffd982':'white')).join('')+
   hourTicks(308)+digits(17,400,time,80,308,'start')+right(430,note,17)
 }
 const bottom=theme===1?375:350
 const bars=h.map((v,i)=>{
  const height=137*v/max,c=i===peakHour?color():style().fg
  const bar=theme===0?join(Math.round(height/7.6),k=>box(-4.5,-6-k*7.6,9,5.8,c)):
   theme===1?path('M-4.3 0v-'+Math.max(0,height-4)+'l4.3 -4 4.3 4V0Z',i===peakHour?'#ff6440':c):
   box(-4.5,-height,9,height,'url(#metalColumn)',4)
  return v?at(26+13.35*i,bottom,ani('bar',bar,i*.035)):''
 }).join('')
 return head(name,80,22)+number(175,time,66)+bars+hourTicks(bottom+22)+
   star(26+13.35*peakHour,bottom-145,7,style().fg)+mid(423,note,17)
}
function hourTicks(y){
 return [0,4,8,12,16,20,23].map(i=>digits(26+i*13.35,y,String(i).padStart(2,'0'),theme===0?14:9,29)).join('')
}
function phrasePage(){
 const rows=F.phrases.slice(0,6),[first,max]=rows[0]
 if(theme===2){
  const step=320/rows.length
  return head('你的高频表达',79,20)+number(145,max,45,style().fg)+mid(181,'条消息里有「'+first+'」',16)+
   rows.map(([word,v],i)=>at(20+step*(i+.5),0,ani('bar',join(52,k=>box(-18,362-k*2.8,36,1.65,k<Math.round(52*v/max)?i?'#dae6f0':'#ff874d':'#212632')),i*.06)+
    label(0,392,word,13,undefined,'middle',step-5)+digits(0,412,num(v),9,step-5))).join('')
 }
 if(theme===3||theme===4){
  const chrome=theme===3
  return (chrome?head('年度口头禅',85,18)+chromeText(180,149,num(max),77,307)+mid(220,'条消息里，你说过「'+first+'」。',17):
   left(80,'你的口头禅',22)+ani('lift',left(160,first,61))+digits(340,221,num(max),56,300,'end',color()))+
   rows.slice(chrome?0:1).map(([word,v],i)=>{
    const y=chrome?261+i*29:259+i*39
    return ani('up',left(y,word,chrome?16:19,undefined,175,25)+digits(334,y,num(v),chrome?17:21,123,'end',undefined,chrome?760:400)+
      fade(.36,box(24,y+11,311,.6,style().fg)),i*.07)
   }).join('')
 }
 return head('你的口头禅',85,26)+rows.map(([word,v],i)=>{
  const y=theme===0?145+i*48:134+i*55
  const c=theme===0&&!i?color():style().fg
  return ani('up',(theme===0?digits(32,y,'0'+(i+1),20,32,'start',c):'')+
   left(y,word,theme===0?21:20,c,156,theme===0?77:28)+
   digits(328,y,num(v),theme===0?26:17,112,'end',theme===1?color():c)+
   (theme===0?fade(.6,join(60,k=>box(32+k*5,y+16,2,1,c))):
    ani('row',path('M28 '+(y+11)+'h'+(296*v/max)+'l-4 8H28Z',i?'#5184b7':'#cf4022')+box(28,y+18,296*v/max,1,'#fff2ce'),.1*i)),i*.06)
 }).join('')
}
