#!/usr/bin/env node
import {homedir} from 'node:os'
import {writeFileSync,mkdirSync,mkdtempSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {parseArgs} from 'node:util'
import {createYear} from './year.mjs'
import {collect} from './read.mjs'
import {demo} from './sample.mjs'
import {render} from './render.mjs'

const help=`Agent Wrapped · 本地 AI 年度报告
node scripts/main.mjs [--year 2026] [--name 昵称] [--out 目录]
  --demo           只用内置虚构数据，不读取日志
  --source codex   只读指定来源。多个来源用英文逗号分隔
  --home 目录      改用指定的主目录或本地备份。可重复，按事件去重
  --summary        另存仅含统计的 JSON，供本机复核
  --title 称号     自选年度称号，最多 8 字
  --note 寄语      自选年度寄语，最多 30 字，会在报告中显示
  --help           查看用法
默认在当前目录下新建文件夹。统计以北京时间划分年份。`

function label(value,size){
 if(value===undefined)return ''
 if(!/^[\p{L}\p{N} _，。！？、·.-]+$/u.test(value)||!value.trim()||Array.from(value).length>size)
  throw new Error('昵称、称号或寄语为空、过长或含特殊字符。请使用文字、数字和常用中文标点。')
 return value.trim()
}
async function main(){
 const str={type:'string'},flag={type:'boolean'}
 let args
 try{
  args=parseArgs({options:{year:str,name:str,source:str,home:{...str,multiple:true},out:str,title:str,note:str,summary:flag,demo:flag,help:flag}}).values
 }catch{throw new Error('参数有误。用 --help 查看用法。')}
 if(args.help){console.log(help);return}
 const current=new Date(Date.now()+28800000).getUTCFullYear()
 const year=Number(args.year??current)
 if(!Number.isInteger(year)||year<2000||year>2100)throw new Error('请用四位数字指定年份。')
 const name=label(args.name,12)||(args.demo?'演示用户':'我')
 const title=label(args.title,8),note=label(args.note,30)
 const sources=args.source?.split(',')
 if(sources?.some(s=>!['codex','claude','pi','gemini','opencode','cursor'].includes(s)))throw new Error('未知来源。请用 codex,claude,pi,gemini,opencode,cursor 中的名称。')
 const [home,...roots]=(args.home??[homedir()]).map(dir=>resolve(dir))
 const stats=createYear(year)
 if(args.demo)demo(stats.emit,year)
 else{
  const status=await collect({home,roots,sources,emit:stats.emit})
  console.log('已读取 '+status.files+' 个文件，跳过 '+status.skipped+'，格式异常 '+status.malformed+'。')
 }
 const facts=stats.finish()
 if(!facts)throw new Error('这一年没有找到可统计的模型回复。检查年份与日志来源，或用 --demo 查看示例。')
 const report={...facts,name,title,note,demo:!!args.demo}
 const html=render(report)
 const parent=resolve(args.out||'.')
 mkdirSync(parent,{recursive:true})
 const folder=mkdtempSync(join(parent,'agent-wrapped-'+year+'-'))
 const output=join(folder,'report.html')
 writeFileSync(output,html,{flag:'wx',mode:0o600})
 if(args.summary)writeFileSync(join(folder,'summary.json'),JSON.stringify(report,null,2),{flag:'wx',mode:0o600})
 console.log((args.demo?'演示数据 · ':'')+year+' 年 · '+facts.valid+' 个会话 · '+facts.active.length+' 个活跃日')
 console.log('报告已生成。请用浏览器打开，公开分享建议只选末页海报。')
 console.log(output)
}
main().catch(e=>{
 console.error(e.code?'读取或写入失败，请检查目录权限和可用空间。':e instanceof SyntaxError?'文件格式异常。':e.message)
 process.exitCode=1
})
