const $=id=>document.getElementById(id)
const join=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('')
const num=n=>n.toLocaleString('en-US'),sum=a=>a.reduce((s,v)=>s+v,0)
const pct=(a,b=1)=>(a/b*100).toFixed(1)+'%'
const cash=n=>'$'+n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})
const h2=i=>String(i).padStart(2,'0')+':00'
const dateLabel=d=>+d.slice(0,2)+' 月 '+ +d.slice(3)+' 日'
const abbrev=n=>n>=1e8?(n/1e8).toFixed(2)+' 亿':n>=10000?(n/1e4).toFixed(2)+' 万':num(n)
const display=m=>m.replace(/^gpt-/,'GPT-').replace(/^glm-/,'GLM-').replace(/^gemini-/,'Gemini ').replace(/^claude-/,'Claude ').replace(/-20\d{6}$/,'')
const timeValue=t=>t<60000?'不到 1 分钟':t<3600000?Math.round(t/60000)+' 分钟':Math.floor(t/3600000)+' 小时 '+Math.floor(t/60000)%60+' 分'
const cn='system-ui,PingFang SC,Microsoft YaHei,sans-serif',mono='Consolas,Liberation Mono,monospace'
const editions=[
 {name:'梦核',bg:'#153359',fg:'#fffbe3',colors:['#fff57e','#fffbe3','#94ddff','#ffb76d','#b3ffda','#ffb7be','#bdc4ff'],font:'AWpixel',digits:'AWvt323',track:2},
 {name:'太空时代',bg:'#101e3c',fg:'#f5e5bf',colors:['#ffcd52','#ff7540','#76cfff','#ffae92','#ffeac7','#928dff','#52efd2'],font:'AWzcoolqingkehuangyou',digits:'AWaudiowide',track:4},
 {name:'高维美学',bg:'#05070d',fg:'#e4effb',colors:['#acd8fe','#ff874d','#78a1ff','#f2cc96','#e6eaff','#ed7a9e','#aca1ff'],font:'AWnotosanssc',digits:'AWmichroma',track:5},
 {name:'液态金属',bg:'#020203',fg:'#fff',colors:['#ffffff','#939ba8','#e1d4f2','#798099','#e4e6e8','#b2cadd','#aea0b2'],font:'AWzcoolxiaowei',digits:'AWunbounded',track:1},
 {name:'渐变美学',bg:'#f9f6f3',fg:'#170f1e',colors:['#bd0051','#52059c','#08629b','#a6331a','#140c24','#611999','#8a1568'],font:'AWnotosanssc',digits:'AWmanrope',track:3}
]
const fontSheet=document.createElement('style')
fontSheet.textContent=fontRules.join('\n')
document.head.appendChild(fontSheet)
const fontsReady=Promise.all([...document.fonts].filter(f=>f.family.startsWith('AW')).map(f=>f.load()))

const preferred=Number(location.hash.slice(1))||FIRST_THEME
let theme=Number.isInteger(preferred)&&preferred>=1&&preferred<=5?preferred-1:Math.floor(Math.random()*5)
const style=()=>editions[theme],color=(i=0)=>style().colors[i%7]
const box=(x,y,w,h,c,r=0)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}"/>`
const dot=(x,y,r,c)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`
const group=(attrs,s)=>'<g '+attrs+'>'+s+'</g>'
const at=(x,y,s)=>group('transform="translate('+x+' '+y+')"',s)
const fade=(alpha,s)=>group('opacity="'+alpha+'"',s)
const ani=(name,s,delay=0)=>group('class="'+name+'" style="animation-delay:'+delay+'s"',s)
const path=(d,c,w=0)=>`<path d="${d}" fill="${w?'none':c}" stroke="${c}" stroke-width="${w}"/>`
const trace=(d,c,w=1,delay=0)=>`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" class="trace" pathLength="1" style="animation-delay:${delay}s"/>`
const art=(variant=0)=>'<image width="360" height="480" href="'+images[theme][variant]+'"/>'
const measure=document.createElement('canvas').getContext('2d')
function label(x,y,value,size=15,fill=style().fg,align='middle',max=322,font=style().font,weight=theme===2?370:440,attrs=''){
 const v=String(value)
 font+=", "+style().font+", "+cn
 measure.font=weight+' '+size+'px '+font
 const width=measure.measureText(v).width
 const fit=width>max?' textLength="'+max+'" lengthAdjust="spacingAndGlyphs"':''
 return `<text x="${x}" y="${y}" font-family="${font}" font-size="${size}" fill="${fill}" font-weight="${weight}" text-anchor="${align}"${fit} ${attrs}>${v}</text>`
}
const left=(y,v,s,c,max,x=20)=>label(x,y,v,s,c,'start',max)
const right=(y,v,s,c,max,x=340)=>label(x,y,v,s,c,'end',max)
const mid=(y,v,s,c,max)=>label(180,y,v,s,c,'middle',max)
const head=(v,y=100,s=26)=>ani('up',theme===1||theme===4?left(y,v,s,undefined,307,25):mid(y,v,s))
function number(y,v,size=68,c=color(),max=315,x=180){
 if(theme===3&&size>=46&&/^[0-9,:.%$ h]+$/.test(String(v)))return chromeText(x,y-size*.35,typeof v==='number'?num(v):v,size,max)
 const attrs=Number.isInteger(v)?'data-num="'+v+'"':''
 const body=label(x,y,typeof v==='number'?num(v):v,theme===0?size*1.13:size,c,'middle',max,style().digits,[400,400,400,800,450][theme],attrs)
 return ani('lift',theme===1?group('transform="translate('+y*.19+' 0) skewX(-10.76)"',body):body,.08)
}
const foot=(a,b)=>ani('up',mid(b?397:416,a,15)+ (b?mid(423,b,12):''),.32)
const row=(y,k,v,i=0)=>ani('up',left(y,k,16,undefined,192)+right(y,v,17,color(i),120),.05*i)
const tau=Math.PI*2
const xy=(a,r)=>[Math.cos(a)*r,Math.sin(a)*r].join(' ')
const star=(x,y,s,c)=>at(x,y,path('M0 -'+s+' Q1 -1 '+s+' 0 Q1 1 0 '+s+' Q-1 1 -'+s+' 0 Q-1 -1 0 -'+s,c))
const stops=arr=>arr.map((c,i)=>'<stop offset="'+i/(arr.length-1)+'" stop-color="'+c+'"/>').join('')
function defs(){
 return '<defs><linearGradient id="metalColumn"><stop stop-color="#444"/><stop offset=".28" stop-color="white"/><stop offset=".45" stop-color="#262839"/><stop offset=".72" stop-color="#eee"/><stop offset="1" stop-color="#333"/></linearGradient><linearGradient id="metal" x2="0" y2="1">'+stops(['#636875','#fff','#868897','#282938','#fff','#a3b5c8','#fff','#373944','#eaeaff'])+
 '</linearGradient><linearGradient id="ink" x2="0" y2="1">'+stops(['#fe036c','#8e0058','#1b0a4c'])+
 '</linearGradient><linearGradient id="veil" x2="0" y2="1"><stop offset=".70" stop-opacity="0"/><stop offset="1" stop-opacity=".8"/></linearGradient></defs>'
}
function backdrop(hero){
 const kind=hero<3?hero:3
 let plate=art(kind)
 if(hero>=3&&theme===0)plate+=fade(.57,box(0,0,360,480,'#081624'))
 if(hero>=3&&theme===3)plate=fade(.34,plate)
 if(hero<3)plate=ani(['tape','launch','focusIn','silver','diffuse'][theme],plate)
 return plate
}
// Five distinct ways to accent a statistic, without an infinite animation loop.
function motif(y=239){
 const scale=theme===0?1.1:1
 const paint=[
 ()=>join(13,i=>group('transform="rotate('+((i-6)*3)+')"',trace('M'+(-118+i*7)+' 56v-'+(111-i*5)+'h'+(236-i*14)+'v'+(111-i*5),color(i%2),1,.05*i))),
 ()=>join(10,i=>group('transform="rotate(-16)"',`<ellipse rx="${158-i*2}" ry="${74-i*6}" stroke="${color(i%3)}" fill="none" pathLength="1" class="trace" style="animation-delay:${i*.05}s"/>`)),
 ()=>join(66,i=>trace('M'+xy(i*2.4,68+i%11*2)+'L'+xy(i*2.4,114+i%9*8),color(i),1+i%2,i*.016)),
 ()=>join(12,i=>trace('M-196 '+(-45+i*8)+' C-53 '+(-170+i*28)+' 49 '+(156-i*28)+' 196 '+(-37+i*6),'url(#metal)',3+i%3,.05*i)),
 ()=>join(17,i=>fade(.75-i*.035,group('transform="rotate('+i*4+')"',`<ellipse rx="${120+i*3}" ry="${51+i*3}" stroke="url(#ink)" fill="none" pathLength="1" class="trace" style="animation-delay:${i*.04}s"/>`)))
 ]
 return at(180,y,fade(.48,group('transform="scale('+scale+')"',paint[theme]())))
}
function ranking(rows,y=145,gap=43,format=num){
 return rows.map(([name,n],i)=>ani('up',
 label(19,y+i*gap,'0'+(i+1),12,color(i),'start',23,mono)+left(y+i*gap,name,17,undefined,183,51)+right(y+i*gap,format(n),17,undefined,101)+
 ani('row',box(20,y+i*gap+10,319*n/Math.max(1e-9,rows[0][1]),3,theme===3?'url(#metal)':color(i)),.06*i),i*.06)).join('')
}
