const words='继续|好的|帮我|你觉得|你看看|可以|先不要|为什么|你确定|直接|谢谢|没问题|试一下|不要|继续推进|好的继续|继续吧|好|对|嗯|行|是的|没错|是|好啊|ok|yes|go|确认|全部|都要|都做|执行|开始|提交|合并|检查一下|怎么回事|看看|继续执行|不用|可以的|还有呢|对的|好吧|完成了吗|然后呢|继续做|没有|继续下一步|按照你的建议|听你的|你来决定|全做|继续完成|继续工作|你自己决定|可以继续|按你说的做|都可以|好了吗|搞定了吗|现在呢|没问题继续|明白了|继续吧|好呀|还有吗|算了|同意|全部执行|开始吧|是的继续|继续下去|跳过|允许|继续运行|好嘞|继续帮我|继续处理|继续跑|那就这样|你去看看|你先|我想|我觉得|能不能|是不是|我们|应该|这个|然后|怎么|你认为|看一下|我的意思|需要|你可以|能否|有没有|你去|帮我看看|再看看|给我|我希望|现在|不用了'.split('|')
const groups=[/论文|研究|数学|定理|证明|实验|算法|训练|arxiv|research|benchmark|math|dataset|推导/i,/游戏|视频|美术|动画|剪辑|小红书|抖音|音乐|画风|素材|文案|字体|海报|设计|样式|布局|界面|\bui\b/i,/创业|付费|产品|商业|客户|需求|定价|赚钱|市场|销售|用户|推广|运营|推广|流量|定价/i,/模型|agent|codex|claude|gemini|大模型|提示词|\bai\b|skill|workflow|token|机器人|prompt|自动化|工作流/i,/服务器|网络|ssh|配置|代理|安装|部署|升级|更新|机器|电脑|系统|端口|容器|终端|linux|同步|环境/i,/代码|开发|功能|报错|实现|修复|仓库|文件|调试|测试|bug|git|\bpr\b|api|项目|脚本|重构|编译|提交|分支|合并/i,/生活|学校|旅行|身体|医院|健康|安排|日程|手机|上课|考试|签证|机票|饮食|运动|课程|周末/]
export function classify(raw){
 if(!raw||raw.length>50000)return
 let v=String(raw).trim()
 if(/^\[T3 Code:|^# 任务\s*\n|^Act as the .{0,80}sub-agent\b/i.test(v))return
 if(/^(# AGENTS.md|<environment_context|<turn_aborted|<system|<SYSTEM|<local-command|<command-|<task-notification|<subagent|<permissions|<developer|<instructions|<INSTRUCTIONS|<skill|<user_instructions|<collaboration|<context|<message|<notification|<team|<teammate|<tool_|\[Request interrupted|This session is being continued|You are (an? |the )|Delegated task |Message Type: |You are working|You are running|You are Codex|Caveat:|Base directory for this skill|\[Automated|\[System|\[Subagent|\[subagent)/i.test(v))return
 v=v.replace(/<t3_context[\s\S]*$/i,'').replace(/<assistant_citations>[\s\S]*$/i,'').replace(/\[Attached (image|file)[\s\S]*$/,'').replace(/\[Image:[^\]]*\]/g,'').replace(/\[assistant-quote-\d+\]/g,'').replace(/<system-reminder>[\s\S]*?<\/system-reminder>/ig,'').trim()
 if(!v||v.length>10000||v.includes('<environment_context>')||v.includes('AGENTS.md instructions for')||v.includes('<runtime_info>')||v.includes('<user_request>')||/^<[a-zA-Z_-]+>/.test(v))return
 if(/data:image\/[^;]+;base64,|[A-Za-z0-9+/]{2048}/.test(v))return
 const short=v.toLowerCase().replace(/[\s,.!。！？、，？?~～]/g,'')
 const counts=groups.map(re=>(v.match(new RegExp(re.source,'gi'))||[]).length)
 const cat=counts.some(Boolean)?counts.indexOf(Math.max(...counts)):-1
 const hits=words.flatMap((w,i)=>v.toLowerCase().includes(w)?[i]:[])
 const flag=[/[?？]|如何|怎么|为什么|能否|是否|哪个|什么|可不可以/.test(v),/帮我|你去|请你|直接|实现|完成|执行|给我|做一个|修复|改成|改为|修改|你来|你自己/.test(v),/不要|禁止|必须|要求|约束|限制|验收|确保|只允许|不能/.test(v),/创建.{0,15}(项目|仓库)|新建.{0,12}(项目|仓库)|从零|从0|从 0|做一[个款]|开发一[个款]|想做|想开发|写一[个款]|搭建一[个套]/.test(v),/需求|产品|创业|想法|idea|可行性|能不能做|能否做|想做|方案|讨论|设计一个|构思|brainstorm/i.test(v)]
 return {length:Array.from(v).length,exact:words.find(w=>short===w&&w.length>=2),
   phrases:[...new Set(hits.map(i=>words[i]).filter(w=>w.length>=2&&!stop.has(w)))],
   topic:categories[cat],flags:flag}
}
const categories=['科研学习','内容设计','产品商业','AI 工具','系统运维','编程开发','日常生活']
const stop=new Set('这个 我们 应该 可以 现在 需要 然后 什么 没有 直接 怎么 开始 看看 提交 执行 全部 确认 ok go 跳过 允许'.split(' '))
