export function demo(emit,year){
 let seq=0
 const choices=['继续','帮我改一下布局','这段代码怎么测试？','不要改接口','我想做一个游戏','谢谢','确认','给我一个例子','检查论文证明','为什么要缓存？','好的','先不要执行','ok']
 for(let i=1;i<=254;i++){
  const base=Date.UTC(year,0,1+Math.floor(i/3),i<=9?6:i%5===0?18:i%3===0?6:(i*7)%24,i%47)
  const session='demo-'+i
  const send=(kind,at,data)=>emit({session,id:String(seq++),kind,at,...data})
  for(let j=0;j<3+i%6;j++){
   const at=base+j*180000
   const project='demo-work-'+(i%17)
   send('prompt',at,{text:i===1&&j===1?'ok':i<=15&&j===0?'继续':choices[(i*5+j*3)%choices.length],project})
   send('usage',at+30000,{model:i<94?'gpt-4o':i<180?'gpt-4.1':j===0?'gpt-4o':'gpt-4.1-mini',input:550+i*142,cache:400*j*j,output:780+i+j})
   if(i%3===0)send('edit',at+42000,{project})
   send('reply',at+77000,{text:'虚构回复'.repeat(i===1&&j===0?196:70)})
   send('span',at+77000,{start:at})
  }
 }
}
