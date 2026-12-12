// Export the actual settled story frame. The controls and animated states live outside the SVG.
const posters=sets.flatMap((_,i)=>quizzes.has(i)?[]:[i])
let format=0,posterBlob=null,revision=0,drag=null
async function rasterize(i){
 await fontsReady
 const img=new Image()
 img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(wrapPage(i,true))
 await img.decode()
 const canvas=document.createElement('canvas')
 canvas.width=1080;canvas.height=1440
 canvas.getContext('2d').drawImage(img,0,0,1080,1440)
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
 if(!blob)throw Error('PNG')
 return blob
}
async function showPoster(){
 const rev=++revision,i=posters[format]
 const card=$('card')
 $('caption').textContent=(format+1)+' / '+posters.length+'　'+(titles[i])
 posterBlob=null
 $('save').disabled=$('share').disabled=true
 card.style.visibility='hidden'
 try{
  const result=await rasterize(i)
  if(rev!==revision)return
  if(card.src)URL.revokeObjectURL(card.src)
  posterBlob=result
  card.src=URL.createObjectURL(result)
  card.alt=$('caption').textContent
  card.style.visibility='visible'
  $('save').disabled=$('share').disabled=false
 }catch{if(rev===revision)toast('图片生成失败，请在浏览器中重新打开。')}
}
function shift(by){format=(format+by+posters.length)%posters.length;return showPoster()}
$('older').onclick=()=>shift(-1)
$('newer').onclick=()=>shift(1)
$('rack').onpointerdown=e=>{drag=e.clientX}
$('rack').onpointerup=e=>{
 if(drag==null)return
 const dx=e.clientX-drag
 if(Math.abs(dx)>24)shift(dx<0?1:-1)
 drag=null
}
$('rack').onpointercancel=()=>drag=null
function download(){
 if(!posterBlob)return toast('海报正在生成')
 const a=document.createElement('a')
 a.download='Agent-Wrapped-'+F.year+'-'+style().name+'-'+(format+1)+'.png';a.href=$('card').src
 document.body.appendChild(a);a.click();a.remove()
}
$('save').onclick=download
$('share').onclick=async()=>{
 if(!posterBlob)return toast('海报正在生成')
 try{
  const file=new File([posterBlob],'Agent-Wrapped-'+F.year+'.png',{type:'image/png'})
  if(navigator.canShare?.({files:[file]})){
    await navigator.share({files:[file],title:'我的 '+F.year+' Agent 年度报告'});return
  }
  if(navigator.clipboard?.write&&window.ClipboardItem){
   await navigator.clipboard.write([new ClipboardItem({'image/png':posterBlob})])
   return toast('海报已复制，粘贴即可分享')
  }
 }catch(e){if(e.name==='AbortError')return}
 toast('可保存海报后分享，或长按图片')
}
