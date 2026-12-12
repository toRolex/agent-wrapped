const tracks=['音乐 关','电子 HOUSE','木吉他','低保真','太空迪斯科','星际氛围']
const bpm=[0,96,72,82,114,74]
let audio,bus,playingNode,track=0,manual=false
const buffers=new Map()
async function compose(style,sr){
 const beat=60/bpm[style],len=Math.round(32*beat*sr),out=new Float32Array(len)
 const tau=Math.PI*2,sin=Math.sin,exp=Math.exp
 let seed=3701
 const noise=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2147483648)-1
 function voice(atBeat,dur,fn){
  const head=Math.floor(atBeat*beat*sr),n=Math.floor(dur*sr)
  for(let i=0;i<n;i++)out[(head+i)%len]+=fn(i/sr)*Math.min(1,(n-i)/380)
 }
 function note(a,midi,volume,dur,kind){
  const f=440*2**((midi-69)/12)*tau
  voice(a,dur,t=>{
   const x=f*t,v=volume*Math.min(t*(kind===3?16:180),1)
   if(kind===0)return v*(sin(x)+.26*sin(2*x)+.1*sin(3*x))*exp(-4*t/dur)
   if(kind===1)return v*(sin(x+.53*sin(2*x)*exp(-4*t))+.28*sin(2.005*x)+.22*sin(3*x)*exp(-5*t))*exp(-3.8*t/dur)
   if(kind===2)return v*(sin(x)+.55*sin(x*2.004)*exp(-5*t)+.23*sin(x*3)+.08*sin(x*5))*exp(-3.3*t/dur)
   return v*(sin(x)+.6*sin(1.003*x)+.11*sin(2*x))*exp(-2.6*t/dur)
  })
 }
 function kick(a,v){voice(a,.33,t=>v*sin(301*t+45*(1-exp(-24*t)))*exp(-13*t))}
 function tick(a,v,d){
  let prev=0
  voice(a,d,t=>{const z=noise(),s=z-prev;prev=z;return v*s*exp(-6*t/d)})
 }
 function clap(a,v){
  voice(a,.19,t=>v*(noise()*.8+sin(1240*t)*.33)*exp(-19*t))
  tick(a+.022,v*.37,.14)
 }
 const chordbook=[
  [],
  [[38,57,60,65,69],[34,53,57,62,65],[41,57,60,65,67],[36,55,59,62,64]],
  [[36,55,59,64,67],[43,55,59,62,69],[45,57,60,64,67],[41,53,57,60,64]],
  [[41,57,60,64,67],[40,55,59,62,67],[38,53,57,60,64],[43,53,57,59,64]]
 ]
 for(let bar=0;bar<8;bar++){
  await new Promise(resolve=>setTimeout(resolve,4))
  const [bass,...ch]=chordbook[style===4?1:style===5?3:style][bar%4],a=bar*4
  if(style===4){
   for(let j=0;j<4;j++){kick(a+j,.31);tick(a+j+.5,.06,.11);note(a+j,bass+(j%2?12:0),.18,.45,0)}
   ch.forEach((m,i)=>note(a+.07*i,m,.06,2.4,3))
   for(let j=0;j<8;j++)note(a+j*.5,ch[[0,2,1,3,2,0,3,1][j]]+(j%3===1?12:0),.07,.45,1)
  }else if(style===5){
   note(a,bass,.12,3.9,3)
   ch.forEach((m,i)=>{note(a+i*.19,m,.067,4.7,3);note(a+i,m+12,.045,2.8,1)})
  }else if(style===1){
   for(let j=0;j<4;j++){
    kick(a+j,.42);tick(a+j+.5,.064,.122);tick(a+j+.76,.022,.06)
    if(j%2)clap(a+j,.131)
    note(a+j+.45,bass,.225,.34,0)
   }
   for(let b of [0,.75,1.5,2.75,3.5])ch.forEach((m,i)=>note(a+b+i*.008,m,.049,.43,1))
   const lead=[[2,3,1],[3,2,0],[1,3,2],[1,0,1]][bar%4]
   lead.forEach((k,i)=>note(a+[.5,1.75,3][i],ch[k]+12,.058,.46,1))
  }else if(style===2){
   ;[0,2.5].forEach(j=>{note(a+j,bass,.155,1.35,2);kick(a+j,.17)})

   const pattern=bar%2?[0,2,3,1,2,3,0,1]:[0,1,2,3,1,2,3,2]
   pattern.forEach((k,i)=>{note(a+i*.5+(i%2?.038:0),ch[k],.107,1.32,2);tick(a+i*.5,.017,.076)})
   if(bar%2===1)ch.forEach((m,i)=>note(a+3.47+i*.031,m+12,.043,1,2))
  }else{
   for(let j=0;j<8;j++)tick(a+j*.5+(j%2?.092:0),j%2?.021:.033,.08)
   ;[0,1.65,2.44].forEach(j=>kick(a+j,.18));[1,3].forEach(j=>clap(a+j+.035,.083))
   ;[0,2.48].forEach(j=>note(a+j,bass,.205,1.31,0))
   ch.forEach((m,i)=>note(a+.01*i,m,.072,2.9,3))
   ;[2,1,3].forEach((k,i)=>note(a+[.54,1.81,3.2][i],ch[k]+(bar%2?0:12),.063,1.34,1))
  }
 }
 const mix=new Float32Array(len),delay=Math.round(beat*sr*.75)
 for(let i=0;i<len;i++)mix[i]=Math.tanh(1.33*(out[i]+.15*out[(len+i-delay)%len]+.05*out[(len+i-2*delay)%len]))
 return mix
}
function syncAudio(){
 if(!audio)return
 const quiet=paused||document.hidden||index===sets.length||!track
 bus.gain.cancelScheduledValues(audio.currentTime)
 bus.gain.setTargetAtTime(quiet?0:.46,audio.currentTime,.042)
}
async function selectTrack(which){
 track=which
 $('music').querySelector('span').textContent=tracks[track]
 $('music').setAttribute('aria-label',tracks[track]+'，点击切换')
 if(playingNode){playingNode.stop();playingNode=null}
 if(!track){syncAudio();return}
 try{
  if(!audio){audio=new AudioContext();bus=audio.createGain();bus.gain.value=0;bus.connect(audio.destination)}
  await audio.resume()
  if(track!==which)return
  if(!buffers.has(which)){
   const data=await compose(which,24000),buffer=audio.createBuffer(1,data.length,24000)
   buffer.copyToChannel(data,0);buffers.set(which,buffer)
  }
  if(track!==which||playingNode)return
  const node=audio.createBufferSource();node.buffer=buffers.get(which);node.loop=true
  node.connect(bus);node.start();playingNode=node;syncAudio()
 }catch{track=0;$('music').querySelector('span').textContent=tracks[0];toast('请在浏览器中打开 HTML 播放音乐')}
}
$('music').onclick=()=>{manual=true;selectTrack((track+1)%tracks.length);if(index===0)go(0)}
