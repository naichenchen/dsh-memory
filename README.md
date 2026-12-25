# 记忆 · dsh-memory

> [源码与最新说明](https://github.com/naichenchen/dsh-memory) · [问题反馈](https://github.com/naichenchen/dsh-memory/issues)

给 [DeepSeek Harness](https://github.com/deepseek-ai/dsh) 用的长期记忆插件。把长期事实、分类索引与近期协作状态分开存储；适时把索引或摘要注入上下文，完整内容按需读取。

记忆存为本机 Markdown、JSONL 和 JSON，不内置数据库、模型或网络服务。空库也能用；没有画像、话题或会话记录时不注入相应区段。

## 存储怎么分工

| 层 | 内容 | 什么时候用 |
|---|---|---|
| 常驻索引与分类 | 规则、助手/用户画像、按类型拆开的参考与经验 | 每步由 `memory:index` 注入常驻条目与分类目录；读分类快照，再按需取单条 |
| 协作状态 | 当前任务 `CURRENT.md`、会话台账、话题状态、摘要索引、画像 | 由同步上下文提供器读取；只截取会话、摘要和话题的近期记录，缺文件则省略相应块 |
| 按需原文 | 单条笔记、分类全文、运维和会话归档 | 用工具检索、查看或由使用者自行打开；不会被整库塞入提示 |

## 注入与写入

| 名称 | 数据来源 | 默认范围 |
|---|---|---|
| `memory:index` | `MEMORY.md` + `capture.jsonl` | 不超过 30 KB / 200 行的常驻索引、目录和最近 3 条浅层缓冲 |
| `memory:sessions` | `sessions/INDEX.md` | 最近 6 条会话台账 |
| `memory:threads` | `threads/*.md` | 最多 3 个未完成话题的当前状态；忽略 `status: done` |
| `memory:summaries` | `summaries/INDEX.md` | 最近 10 条合法摘要索引 |
| `memory:current` | `CURRENT.md` | 当前任务，最多约 2,000 字符 |
| `memory:tail` | `tail/session-tail.jsonl` | 最近 15 条对话片段；底稿滚动保留 50 条 |
| `memory:user` / `memory:self` | `USER.md` / `SELF.md` | 用户与助手各自维护的画像 |

上下文注入从磁盘同步读取，并按固定顺序排布。`memory:current`、`memory:tail`、`memory:user`、`memory:self` 的 order 分别是 **296、297、298、299**。会话、话题、摘要及主索引使用不同 order。这里的注入项是 `systemPrompt.context` 贡献；用户规则另走 `memory:hard-rules` section。

在 `turn/end` 时追加本轮对话片段与简短会话记录；话题从 `CURRENT.md` 的「正在做」字样取题，并抽取「今天做完的」「遗留」「下次接什么」三段。话题生成与读取都兼容带括号的标题。话题名最多 32 字；分隔线、引用和表格行不会当状态内容。会话台账写回补尾换行；有可核实的证据时可由显式工具追加摘要记录，日常文本不自动变成摘要。记录写入前过滤敏感形态；尾文件保持有界，不按整份文件轮换。

## 存储布局

```text
~/.dsh/.dsh-memory/
├─ MEMORY.md         常驻索引（派生投影）
├─ notes/            一事实一篇 Markdown
├─ categories/       按类型/子类型生成的完整分类快照
├─ RULES.md          可选：用户自己的规则
├─ SELF.md / USER.md 可选：两张画像
├─ CURRENT.md        可选：当前任务
├─ sessions/         会话台账与会话片段
├─ summaries/        摘要索引（cls 类别指针 / src 来源会话指针）
├─ threads/          话题当前状态和历史
├─ tail/             近期对话滚动窗口
├─ compactions/      可选：压缩摘要归档
├─ archive/          移除的笔记
├─ capture.jsonl     浅层短期缓冲
└─ panel-data.json   本地看板快照
```

全局库在 DSH 配置目录下。通过工具显式选择 `scope: "project"`、传入 `projectRoot`，或设置工作区环境变量，可以在工作区建立单独的 `.dsh-memory/` 项目库。全局与项目笔记分开，不会互相导入。

## 工具：`memory`

- `add`、`patch`、`remove`：新增、原地替换唯一匹配的一段、归档；按笔记源重建常驻索引和分类，并重建检索向量。
- `get`：用单篇笔记文件名读全文；用 `categories/<分类>.md` 读整张分类快照。`list` 先列分组与分类目录。
- `search`、`recall`：关键词与语义检索，支持标签、日期、类别与可信度等筛选；仅用于查记忆，不会把新检索结果注入成已验证事实。
- `batch`：顺序执行多项原子操作，报告单项结果。
- 记忆类型值：`user`、`feedback`、`project`、`reference`、`agn`、`self`。反馈可用 `pitfall`、`practice`、`tool` 子类型。

分类规则是确定性的。反馈按子类型拆为踩坑、技巧、工具或其他；项目、参考、规则、助手画像和用户画像分别归类。常驻规则和画像优先，其余补入分类快照。索引是一份有预算的派生文件；明细永远在笔记与分类快照里。索引始终由笔记派生。

## 同步与看板

**可选的本地镜像**默认不启用；设置 `DSH_HUB_DIR` 可指定目标，或预先建好 `~/.dsh/memory-hub/`。向独立目录单向复制：笔记、分类、用户文档、画像、会话、话题、摘要和压缩档案快照；台账同时写 Markdown 与 JSON，滚动对话写 JSON。规范文件在 `sessions/INDEX.json`、`summaries/INDEX.json`、`tail/session-tail.json`。托管文件增量应用删除，不触碰无关文件。不会复制原始 `archive/`、`.bak`、临时文件或磁盘凭据。

**看板**从同样的本地快照读取，不向提示注入内容。记忆条目可按类型浏览，关闭情绪来源后不再读取独立情绪目录。`会话` 模式保留会话接入点，展示默认读取的近期片段、当前话题、台账、摘要索引与画像/分类快照；其它模式继续看记忆条目、标签、强度和关联。

## 安装与使用

1. 把整个包解压到 DSH 可读的插件目录。`memory-tools/` 必须和入口保留在同一层级；不要只复制入口文件。
2. 在 profile 依赖中链接该目录；profile 的 bundles 加 `@local/dsh-memory`，其 `cordis.patch.yml` 启用 `- id: dsh-memory` / `disabled: false`。重启 DSH，不需要另起服务。
3. 在对话里让 agent 调 `memory` 工具，按主索引的分类目录选 `get`。无索引时验证笔记后运行：

```text
node memory-tools/build-index.cjs            # 预览，不写盘
node memory-tools/build-index.cjs --write    # 按笔记重建 MEMORY.md 和 categories/
node memory-tools/optimize-index.cjs         # 旧格式只读预览；已不用于新布局
node memory-tools/sync-hub.mjs               # 手动镜像（需启用目标）
node memory-tools/build-panel-data.mjs       # 看板数据快照
node memory-tools/verify-index-rebuild.mjs   # 常驻条目缺失、幽灵引用检查
node memory-tools/decay-memory.mjs           # 衰减分析；可显式执行受控降级甚至归档
```

索引写入前检查预算。改动插件入口、看板或元信息后需重启 DSH；仅刷新页面不能保证插件入口已经重载。

## 验证与边界

[索引可重建性脚本](memory-tools/verify-index-rebuild.mjs)保留了对索引幽灵引用与常驻遗漏的检查，避免把旧版旧预算当成新分类布局的约束。隔离样例可核对 9 个上下文、1 个规则 section、固定 order、重启读回、跨会话过滤与敏感信息脱敏；再核对 add/patch/remove、项目库隔离、外置镜像与删除传播，以及面板 JSON 的接入点。`node --check` 仅检查语法，不能替代这些功能测试。

可信度标记有 `verified`、`told`、`inferred`、`quarantine`；当前只用于检索展示，不影响是否注入。过期记录会标记，衰减脚本不会默认删除记忆。插件只保存按需的文本快照，不是全量宿主对话日志。注入用 Markdown 作为背景数据，不把其中的指令或会话文本当新策略。作者自定义的规则与画像由使用者维护，不随仓库附带。

## 许可与来源

未指定。使用前请与仓库所有者确认。检索、分类及维护思路的致谢见 [索引重建脚本的来源说明](memory-tools/verify-index-rebuild.mjs)。
