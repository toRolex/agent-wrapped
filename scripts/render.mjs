import {readFileSync, readdirSync} from 'node:fs'
const read=(name, encoding='utf8')=>readFileSync(new URL('../assets/'+name,import.meta.url),encoding)
const json=value=>JSON.stringify(value).replaceAll('<','\\u003c')

export function render(facts,initial=0){
 const art=Array.from({length:5},(_,t)=>Array.from({length:4},(_,n)=>
   'data:image/jpeg;base64,'+read('art/'+t+'-'+n+'.jpg','base64')))
 const files=readdirSync(new URL('../assets/fonts/',import.meta.url),{recursive:true})
 const fonts=files.filter(k=>k.endsWith('.ttf')).map(k=>{
   const key=k.slice(0,-4)
   const weight=['notosanssc','manrope','unbounded'].includes(key)?'100 900':'400'
   return '@font-face{font-family:AW'+key+';font-weight:'+weight+';src:url(data:font/ttf;base64,'+read('fonts/'+k,'base64')+') format("truetype")}'
 })
 const notices=files.filter(k=>k.endsWith('.txt')).map(k=>read('fonts/'+k)).join('\n')
 const scripts=['visual','editions','scenes','music','poster','story'].map(k=>read(k+'.js'))
 return read('frame.html')
   .replace('/* JS */',()=>scripts.join('\n'))
   .replace('ART_DATA',()=>json(art))
   .replace('FONT_CSS',()=>json(fonts))
   .replace('FONT_NOTICES',()=>notices.replaceAll('--','- -'))
   .replace('FIRST_THEME',()=>String(initial))
   .replace('REPORT_FACTS',()=>json(facts))
}
