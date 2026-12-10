# 记忆 · dsh-memory

> **源码 / 最新版**：https://github.com/naichenchen/dsh-memory
> 问题反馈：https://github.com/naichenchen/dsh-memory/issues
>
> 如果你是**从 zip、网盘或别人转发的包里**拿到这份代码的，去上面那个地址能看到最新版本、更新记录和已知问题——zip 不会自己更新，GitHub 会。

给 [DeepSeek Harness](https://github.com/deepseek-ai/dsh) 用的**长期记忆插件**。

每步对话前把记忆索引注入上下文，需要细节时按需读全文——**不把整个记忆库塞进 prompt**。

---

## 它解决什么

| 问题 | 做法 |
|---|---|
| 换个会话就忘了你说过什么 | 记忆存在磁盘上，跨会话共用 |
| 上下文装不下几十万字历史 | 只注入索引（约 18–25 KB），全文按需 `get` |
| 记了一堆，想不起来放哪 | 关键词检索 + 语义检索双通道 |
| 记太多会把上下文撑爆 | 分层压缩：重要的进索引，一般的留检索 |
| 改错了没法退 | 一文件一事实，归档不删除，纯 Markdown 可直接编辑 |

## 它长什么样

全部是**纯 Markdown + YAML frontmatter**，不是数据库。任何编辑器都能打开、直接改、直接删。

```
~/.dsh/.dsh-memory/
├─ MEMORY.md          索引（每轮注入，硬上限 200 行 / 25 KB）
├─ SYSTEM.md          结构规范（不进索引）
├─ notes/             一条记忆一个 .md 文件
├─ archive/           归档（移除的记忆移动到这里，不是真删）
├─ vectors.json       检索索引（词频 + IDF）
└─ usage*.json        使用轨迹（喂给衰减评估）
```

## 能力

- **一文件一事实**：单条增删改不影响整体，可版本管理、可备份、可回退。
- **每步注入索引**：注入作为 `systemPrompt.context`，不进工具调用，不打断缓存。
- **双通道检索**：
  - `search`：分词 + IDF 打分 + 同义词/别名扩展，口语问句也能捞到；
  - `recall`：基于 `vectors.json` 的相似度检索。
- **分层压缩**（`memory-tools/optimize-index.cjs`）：
  - `core` / `high` 全部进索引；
  - `normal` 按预算逐条补（按新鲜度），`minor` 不进索引；
  - 钩子长度分级：`core/high` 给完整句，`normal` 只留 35 字符——重要的说全，一般的只留存在感。
- **衰减评估**（`memory-tools/decay-memory.mjs`）：
  - 衰减分 = 重要性权重 × 时间衰减 × 检索使用加成；
  - 分数低的建议降级 / 归档，`core` 永不衰减。
- **写入守卫**：索引超 25 KB / 200 行时拦截写入，但**压缩型写入放行**（内容不增就不拦），防止死锁。
- **审计轨迹**：`audit.jsonl`（注入/检查点）、`usage.jsonl`（每次检索）、`usage-inject.json`（每个文件的注入次数）。
- **前端看板**：三种模式（**星系** / 清单 / 时间），`client.js` 提供。
  - **星系**：记忆节点按场合分色、强度定大小、关联画成连线；悬停看标题、点击看详情
  - **清单**：玻璃卡片流，按重要性/强度排序，支持搜索与筛选
  - **时间**：按日期串成时间轴，底部有全局时间带
  - 详情为居中模态，点空白处或右上角关闭。

## 安装

> 假设你已装好 DSH（`dsh web` 能跑起来）。以下以 Web profile 为例。

1. **放插件**：把本仓库目录放到任意位置，例如 `~/.dsh/plugins/dsh-memory`。

2. **放脚本**：把 `memory-tools/` 里的文件复制到 `~/.dsh/memory-tools/`（目录不存在就新建）。
   插件会从 `~/.dsh/memory-tools/` 调用这些脚本：
   - `build-panel-data.mjs` —— 看板数据（必需）
   - `optimize-index.cjs` —— 索引分层压缩（重建索引时用）
   - `decay-memory.mjs` —— 衰减评估
   - `sync-hub.mjs` —— 可选：镜像到外部目录

3. **注册到 profile**：编辑 `~/.dsh/profiles/web/package.json`
   ```jsonc
   {
     "dsh": { "profile": { "bundles": ["@local/dsh-memory"] } },
     "dependencies": { "@local/dsh-memory": "link:C:/Users/<you>/.dsh/plugins/dsh-memory" }
   }
   ```

4. **装依赖**：在 `~/.dsh/profiles/web` 下执行 `corepack pnpm install`。

5. **打补丁**：编辑 `~/.dsh/profiles/web/cordis.patch.yml`，末尾加
   ```yaml
   - id: dsh-memory
     disabled: false
   ```

6. **重启 DSH**（完全重启进程，刷新页面不够）。首次启动会自动创建 `~/.dsh/.dsh-memory/`。

## 用法

对话里让 agent 调 `memory` 工具：

| action | 用途 |
|---|---|
| `add` | 新增一条记忆 |
| `patch` | 改指定段落（留演进痕迹） |
| `remove` | 归档（进 `archive/`，可恢复） |
| `get` | 读全文 |
| `search` | 关键词检索，支持 `tag:` / `imp:` / `layer:` / `time:` 特殊语法 |
| `recall` | 语义检索 |
| `list` | 列分组 |
| `batch` | 批量原子操作 |

字段：`importance`（core/high/normal/minor）、`voice`（fact/self/micro）、`trust`（verified/told/inferred/quarantine）、`expires`、`tags`、`aka`（别名，参与检索）、`links`。

## 浅层缓冲（抓取层）

记忆的增长不只靠「当下判断」，还靠「回看补记」——这层就是为此准备的。

- **抓什么**：用户消息前 60 字；助手回复**只取首句**前 60 字（首句通常是结论）
- **在哪**：`~/.dsh/.dsh-memory/capture.jsonl`——不进 `notes/`、不进索引、不占索引预算
- **滚动**：最近 30 条，7 天自动过期
- **注入**：每轮给最近 3 条（12 小时内的）

**双判断**：

| 层 | 时机 | 动作 |
|---|---|---|
| 第一层（当下） | 实时 | 觉得值得 → 立刻 `memory add` 进深层 |
| 第二层（回看） | 之后 | 12 小时内可补记；不值得就不动，过了窗口自动沉底 |

判断权始终在 agent 手上。缓冲只负责「别漏」，不负责「替它决定」。

> 空库（新装的插件）也会注入判断说明——否则新用户永远不知道 agent 可以自己记。

## 可选功能

- **外部镜像**：设置环境变量 `DSH_HUB_DIR=<目标目录>`（或创建 `~/.dsh/memory-hub/`），
  插件的写后同步会把记忆单向镜像过去，方便用外部编辑器翻看。
  不配置 → 功能关闭，不影响记忆本体。
- **索引重建**：索引接近上限时跑
  ```bash
  node ~/.dsh/memory-tools/optimize-index.cjs          # 先 dry-run 看会裁哪些
  node ~/.dsh/memory-tools/optimize-index.cjs --write  # 确认后写盘
  ```
- **遗忘评估**：
  ```bash
  node ~/.dsh/memory-tools/decay-memory.mjs            # 只报告
  node ~/.dsh/memory-tools/decay-memory.mjs --apply    # 执行降级
  ```

## 验证脚本

装好后可以随时自检（退出码 0 = 通过）：

```bash
node ~/.dsh/memory-tools/verify-index-rebuild.mjs   # 索引可重建性
node ~/.dsh/memory-tools/verify-pure-parity.mjs     # 两版一致性（仅开发者用）
```

**`verify-index-rebuild.mjs` 钉住了一条不变量：「不存在只属于索引的事实」**

| 断言 | 抓什么 |
|---|---|
| A | 索引里每条都必须带 `notes/` 引用（凭空条目） |
| B | 每个引用都必须指向真实文件（幽灵条目） |
| C | 所有 `core`/`high` 记忆都必须在索引里（被预算静默挤掉） |

为什么需要它：`MEMORY.md` 是 `notes/` 的**派生投影**，不是事实源。一旦索引里出现
notes 没有的内容、或重要条目悄悄掉出索引，`optimize-index.cjs` 重建时就会静默丢东西，
而没人知道。**可重建性只能靠测试钉住，靠自觉必然腐烂。**

## 设计与取舍

- **为什么不存数据库**：纯 Markdown 可读、可编辑、可 git、可备份；出问题能人肉修。
- **为什么索引有硬上限**：注入的每一 KB 都在每次对话里花钱。上限是纪律，压缩机制是配的出口。
- **为什么分 `voice`**：区分「客观事实」和「我自己的判断」，检索时能分开取用。
- **为什么 `trust` 不参与排除**：宁可带 `[?]` 标记把未验证的记忆带进来，也不让记忆消失。
- **已知限制**：冷区记忆只能靠检索命中，检索不到就相当于想不起来——这是检索式记忆的共同弱点。

## 许可

未指定。使用前请与作者确认。
