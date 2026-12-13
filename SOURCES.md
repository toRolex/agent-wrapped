# 日志与统计范围

默认从当前主目录读取以下日志。程序不访问线上账号、系统钥匙串和运行中的数据库。

| 来源 | 本地路径 | 支持范围 |
| --- | --- | --- |
| codex | `.codex/sessions`、`.codex/archived_sessions` | JSONL，含旧版和新版用量 |
| claude | `.claude/projects` | Claude Code 项目 JSONL |
| pi | `.pi/agent/sessions` | Pi 代理 JSONL |
| gemini | `.gemini/tmp/*/chats` | Gemini CLI 会话 JSON |
| cursor | `.cursor/exports`、`.cursor/agent-transcripts`、`.cursor/projects/*/agent-transcripts` | 有时间戳的 JSON 或 JSONL 部分格式 |
| opencode | `.local/share/opencode/storage`、`.local/share/opencode/exports` | 旧版分文件存储及部分 JSON 导出 |
| antigravity | `.gemini/antigravity/brain/*/.system_generated/logs`（及 `antigravity-cli`、`antigravity-ide`、`antigravity-acp`） | `transcript_full.jsonl` 优先，缺省读 `transcript.jsonl`，不读取数据库 |

codex、claude、pi 和 antigravity 支持 .jsonl.gz。读取 .jsonl.zst 需要 Node.js 自带 Zstandard 支持。建议使用 Node.js 24 或更高版本。程序跳过无法解压的文件和超过 256 MiB 的解压结果。

只用网页聊天、历史记录已删除、仅有 SQLite 或客户端尚未导出文件时，可能没有可读记录。暂不读取 ChatGPT 网页历史、数据库、屏幕或其他服务。文件格式、子会话和存档差异可能导致漏计或重计。工作目录名不会写入结果。

统计按北京时间划分自然年。Token 包括新输入、缓存读取、缓存写入和输出。推理计入输出。参考单价来自 2026 年 12 月 12 日的本地模型费率快照。assets/rates.json 中每个数组依次为上述四项每百万 Token 的美元价格，null 表示缺乏费率。费用是用量估值。缺少可用费率、记录或时间戳时跳过对应项目。各工具对缓存和模型标识的处理有差异。单句估价按同一会话中相邻用户输入切分，不代表用户实际付款。

统计页含模型名、按日用量、输入时间、词表命中和可能的自选昵称与寄语。请自行选择愿意公开的海报。没有单独选择导出的 JSON 时，只写入 report.html。
