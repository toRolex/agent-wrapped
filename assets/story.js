let index=0,paused=false,frame=0,elapsed=0,last=0,notice,dragStart,hold
const finish=sets.length,reduced=matchMedia('(prefers-reduced-motion: reduce)')
const view=$('view'),stage=$('stage')
$('progress').innerHTML=join(finish+1,i=>'<button aria-label="跳至第 '+(i+1)+' 页"><i></i></button>')
const segments=Array.from($('progress').children)
segments.forEach((el,i)=>{el.onclick=()=>go(i,true)})
function toast(msg){
 clearTimeout(notice);$('msg').hidden=false;$('msg').textContent=msg
 notice=setTimeout(()=>$('msg').hidden=true,2300)
}
function pause(set){
 paused=set
 if(set)for(const el of view.querySelectorAll("[data-num]")){el.textContent=num(Number(el.dataset.num));el.dataset.static="1"}
 if(set)stage.classList.add('settled')
 $('pause').innerHTML='<svg viewBox="0 0 16 16"><path d="'+(set?'M3 1L15 8 3 15Z':'M2 1H6V15H2ZM10 1H14V15H10Z')+'"/></svg>'
 $('pause').setAttribute('aria-label',set?'继续播放':'暂停')
 cancelAnimationFrame(frame)
 last=performance.now();syncAudio()
 if(index>0&&index<finish&&!set&&!document.hidden)frame=requestAnimationFrame(tick)
}
function tick(now){
 if(paused||index===finish||!index)return
 elapsed+=Math.max(0,now-last);last=now
 const p=Math.min(1,elapsed/duration[index])
 segments[index].firstChild.style.transform='scaleX('+p+')'
 for(const number of view.querySelectorAll('text[data-num]:not([data-static])'))
 if(!reduced.matches){
  const v=Number(number.dataset.num),scale=Math.min(1,Math.max(0,(elapsed-135)/1100))
  number.textContent=num(Math.round(v*(1-(1-scale)**3)))
  if(scale===1)number.dataset.static="1"
 }
 if(p>=1)go(index+1)
 else frame=requestAnimationFrame(tick)
}
function go(next,gesture=false){
 clearTimeout(hold);dragStart=null
 if(next<0||next>finish)return
 if(gesture&&!index&&next&&next!==finish&&!manual&&track!==style().track)selectTrack(style().track)
 stage.classList.remove('settled')
 index=next;elapsed=0
 const end=index===finish
 $('msg').hidden=true;$('details').hidden=true
 $('prev').disabled=!index;$('next').disabled=end
 $('choose').textContent=style().name+' ⌄'
 $('back').hidden=$('forward').hidden=$('current').hidden=!index
 $('open').hidden=!!index
 $('open').textContent=manual&&!track?'点击开始 →':'点击有声播放 →'
 $('current').textContent=(index+1)+' / '+(finish+1)
 $('progress').hidden=$('status').hidden=end
 $('top').hidden=end;$('pause').hidden=!index||end
 $('summary').hidden=!end;view.hidden=end
 view.replaceChildren()
 segments.forEach((s,i)=>{s.firstChild.style.transform='scaleX('+(end||i<index?1:i===index?.12:0)+')';s.setAttribute('aria-current',i===index?'step':'false')})
 if(end){
   Array.from($('themes').children).forEach((b,i)=>b.setAttribute('aria-pressed',i===theme))
   format=0
   showPoster()
 }else{
  view.innerHTML=wrapPage(index)
  if(quizzes.has(index)){
   quizzes.get(index).choices.forEach((t,i)=>{
    const b=document.createElement('button')
    b.setAttribute('aria-label','选 '+t);b.style.cssText='position:absolute;left:6%;width:88%;height:12%;top:'+((184+65*i)/4.8)+'%'
    b.onclick=e=>{e.stopPropagation();answers[index]=i;go(index+1,true)}
    view.appendChild(b)
   })
  }
  view.setAttribute('aria-label',(index+1)+' / '+(finish+1)+' '+Array.from(view.querySelectorAll('text,image[aria-label]')).filter(el=>!el.closest('.move')).map(el=>el.getAttribute('aria-label')||el.textContent).join(' '))
 }
 pause(false)
}
$('pause').onclick=()=>pause(!paused)
$('prev').onclick=()=>go(index-1,true)
$('next').onclick=()=>go(index+1,true)
$('return').onclick=()=>go(finish-1,true)
$('open').onclick=()=>go(1,true)
$('back').onclick=()=>$('prev').click()
$('forward').onclick=()=>$('next').click()
function restart(t){
 theme=t
 for(const id of quizzes.keys())delete answers[id]
 go(0)
 if(!manual)selectTrack(0)
}
$('replay').onclick=()=>{restart(theme);go(1,true)}
$('choose').onclick=()=>{
 panel('<h2>换个风格</h2>'+editions.map((e,i)=>'<button class="jump" data-theme="'+i+'"><b>0'+(i+1)+'</b>'+e.name+(i===theme?'　✓':'')+'</button>').join(''))
 for(const b of $('body').querySelectorAll('[data-theme]'))b.onclick=()=>{
   theme=Number(b.dataset.theme)
   if(!manual)selectTrack(index?style().track:0)
   go(index);pause(wasPaused)
 }
}
for(const [i,edition] of editions.entries()){
 const button=document.createElement('button')
 button.innerHTML='<img alt="" src="'+images[i][0]+'">'+edition.name
 button.onclick=()=>restart(i)
 $('themes').appendChild(button)
}
view.onpointerdown=e=>{
 if(e.button!==0||e.target!==view)return
 view.setPointerCapture(e.pointerId)
 dragStart={x:e.clientX,held:false}
 if(index&&!paused)hold=setTimeout(()=>{if(dragStart){dragStart.held=true;pause(true)}},230)
}
view.onpointercancel=()=>{clearTimeout(hold);if(dragStart?.held)pause(false);dragStart=null}
view.onpointerup=e=>{
 if(!dragStart)return
 const {x,held}=dragStart,dx=e.clientX-x,box=view.getBoundingClientRect()
 clearTimeout(hold);dragStart=null
 if(held){pause(false);return}
 const back=Math.abs(dx)>28?dx>0:(x-box.left)/box.width<.29
 go(index+(back&&index?-1:1),true)
}
view.onclick=e=>{if(e.detail===0&&e.target===view)go(index+1,true)}
document.addEventListener('keydown',e=>{
 if(!$('details').hidden){if(e.key==='Escape')$('close').click();return}
 if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
  const d=e.key==='ArrowRight'?1:-1
  if(index===finish)shift(d);else go(index+d,true)
  e.preventDefault()
 }
 if(e.key==='Escape'&&index===finish)go(finish-1)
 if(e.target.tagName==='BUTTON'&&e.target.offsetParent)return
 if((e.key===' '||e.key==='Enter')&&index!==finish){
  e.preventDefault()
  if(index&&e.key===' ')pause(!paused);else go(index+1,true)
 }
})
document.addEventListener('visibilitychange',()=>{
 if(document.hidden)cancelAnimationFrame(frame)
 else pause(paused)
 syncAudio()
})
let wasPaused=false
function panel(html){
 wasPaused=paused;pause(true)
 $('body').innerHTML=html
 $('details').hidden=false;$('details').scrollTop=0;$('close').focus()
}
$('chapters').onclick=()=>{
 panel('<h2>选一段回看</h2>'+chapters.map(([i,n])=>'<button class="jump" data-page="'+i+'"><b>'+String(i+1).padStart(2,'0')+'</b>'+n+'</button>').join('')+'<button class="jump" data-page="'+finish+'"><b>✦</b>保存原页与换版</button><button class="jump" id="ledger">数据明细与模型账单 →</button>')
 $('body').querySelectorAll('.jump[data-page]').forEach(b=>b.onclick=()=>go(+b.dataset.page,true))
 $('ledger').onclick=()=>{const a=wasPaused;details();wasPaused=a}
}
function details(){
 const table=F.models.map(m=>'<tr><td>'+display(m.model)+'</td><td>'+num(m.n)+'</td><td>'+(m.usd?cash(m.usd)+(m.missing?'*':''):'未计价')+'</td></tr>').join('')
 panel(`<h2>数据明细</h2>
 <p><b>${F.year} 年 · 北京时间</b>${F.range?' · '+F.range:''}<br>共统计 ${num(F.valid)} 个会话，${num(F.convs)} 个对话，${num(F.prompts)} 条用户输入。</p>
 <p><b>Token 明细</b><br>新输入 ${num(F.input)}<br>缓存读取 ${num(F.cache)}<br>缓存写入 ${num(F.write)}<br>输出 ${num(F.output)}，含推理 ${num(F.think)}<br>总计 ${num(F.total)}</p>
 <p><b>各模型费用 · 美元</b><br>按标准 API 单价计算${F.unpriced?'，另有 '+num(F.unpriced)+' 个未定价 Token 未计入':''}。星号表示该模型部分记录未定价。</p>
 <table><tr><td>模型</td><td>响应</td><td>费用</td></tr>${table}</table>
 <p><b>统计方式</b><br>时间按执行轮次和相邻活动间隔汇总，并发按全局时间轴重叠计算，凌晨为 0 至 6 点。短句与兴趣按词表匹配，已过滤系统注入和超长粘贴。工作目录按写入调用区分讨论与动手。</p>
 <p>本文件仅含统计数字、昵称与寄语，不含原始对话日志。</p>`)
}
$('source').onclick=details
$('close').onclick=()=>{$('details').hidden=true;pause(wasPaused)}
go(0)
fontsReady.then(()=>{if(index===0){chromeCache.clear();go(0)}}).catch(()=>toast('字体加载失败，已使用系统字体'))
