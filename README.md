# Agent Wrapped · 我的 AI 年报

这一年，你单独给 AI 发过多少次「继续」？

把下面这句话发给**能在你电脑上执行命令的 Agent**，让它在本地生成一份会动、有音乐、能分享的中文年报。

```text
请读 https://github.com/toRolex/agent-wrapped 的 SKILL.md，按说明在这台电脑上生成我今年的 AI 年报。只用本机真实记录，不上传日志。完成后给我可打开的 HTML 文件路径。
```

![从左至右为梦核、太空时代、高维美学、液态金属、渐变美学](assets/styles.jpg)

打开报告，点封面播放。第一遍随机抽取一种风格，点顶部风格名可切换。末页左右滑动，选一张喜欢的原页保存为 1080 × 1440 PNG，也可以换风格重看。

## 给正在读这个仓库的 Agent

收到生成年报的请求后，先读 [SKILL.md](SKILL.md)。下载或克隆项目，在用户的本地电脑执行 `node scripts/main.mjs`。不需要安装 Skill、申请密钥或运行 npm install。不要把原始日志送给模型。

## 能统计什么

- Codex、Claude Code、Pi、Gemini CLI、Antigravity 的本地记录，以及部分 Cursor 和 OpenCode 文件导出。详见 [支持范围和计算方式](SOURCES.md)。
- 活跃日、常用短句、口头禅、消息时段、模型组合、Token、缓存、API 等价费用、并发与项目线索。报告按可用记录选页，各人的页数可能不同。
- 仅有网页版聊天、云端历史或客户端数据库时无法直接统计。缺失记录不能还原，费用是参考价折算。

## 自己运行

使用 Node.js 22 或更高版本。推荐 Node.js 24，便于读取压缩归档。下载 [最新工具包](https://github.com/toRolex/agent-wrapped/releases/latest/download/agent-wrapped.zip) 并解压，在含有 `SKILL.md` 的目录打开终端。

```sh
node scripts/main.mjs
```

按北京时间统计当年记录。命令最后一行是新生成的 HTML 绝对路径，用浏览器打开即可。每次生成独立目录，不覆盖之前的报告。

```sh
# 指定年份、来源和昵称
node scripts/main.mjs --year 2026 --source codex,claude --name 我的昵称
# 指定输出目录
node scripts/main.mjs --out ./reports
# 只检查播放器，使用明确标注的虚构样例，不读日志
node scripts/main.mjs --demo
# 查看所有可选参数
node scripts/main.mjs --help
```

## 隐私

读取和绘制都在本地完成。脚本不访问网络、不修改源日志。HTML 内含时间分布、用量、模型名、词表命中的高频表达和自选昵称等个人统计。建议只公开你检查过的图片。请勿在 Issue 提交个人日志、完整报告或密钥。

程序使用系统自带模块。可在源码仓库执行 `node --test` 运行合成数据测试。[字体来源与许可](THIRD_PARTY.md)
