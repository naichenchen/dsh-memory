/**
 * 记忆同步到外部中枢（可选功能）
 *
 * 用途：把 ~/.dsh/.dsh-memory/ 的 notes/ MEMORY.md SYSTEM.md 单向镜像到
 *       另一个目录（比如 外部 vault 里的子目录），方便用编辑器翻看/版本管理。
 *
 * 触发（对应 C+D）：
 *   C. 写入触发：memory 工具写完调用本脚本（异步，不阻塞）
 *   D. 注入兜底：每步注入前检查脏标记，超时则同步
 *
 * 配置：
 *   默认目标 = ~/.dsh/memory-hub（插件会先检查这个目录是否存在，不存在则不触发）。
 *   环境变量 DSH_HUB_DIR 可覆盖目标目录。
 *   目标目录不存在且未配置 → 本脚本直接退出（同步功能关闭，不影响记忆本体）。
 *
 * 用法：
 *   node sync-hub.mjs            # 立即同步
 *   node sync-hub.mjs --check    # 只看是否需要同步（输出 NEED_SYNC / CLEAN）
 *   node sync-hub.mjs --status   # 看同步状态
 */
import { readdirSync, readFileSync, writeFileSync, statSync, mkdirSync, existsSync, copyFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import os from 'node:os';

const SRC = join(os.homedir(), '.dsh', '.dsh-memory');
const DEST = process.env.DSH_HUB_DIR || join(os.homedir(), '.dsh', 'memory-hub');
const DEST_EXPLICIT = !!process.env.DSH_HUB_DIR;
const STAMP = join(SRC, '.hub-sync.json');

const args = process.argv.slice(2);

/* 未显式配置、且默认目录不存 → 同步功能未启用，直接退出（不自动建目录） */
if (!existsSync(DEST) && !DEST_EXPLICIT) {
  if (args.includes('--status')) console.log('中枢目录未配置（' + DEST + ' 不存在），同步功能关闭');
  else if (args.includes('--check')) console.log('CLEAN');
  process.exit(0);
}

function ensureDest() {
  if (!existsSync(DEST)) {
    mkdirSync(DEST, { recursive: true });
    mkdirSync(join(DEST, 'notes'), { recursive: true });
    console.log('创建中枢目录: ' + DEST);
  }
}

/* ── 状态 ── */
function readStamp() {
  try { return JSON.parse(readFileSync(STAMP, 'utf8')); } catch { return { lastSync: 0, dirty: true }; }
}
function writeStamp(o) {
  try { writeFileSync(STAMP, JSON.stringify(o, null, 2), 'utf8'); } catch {}
}

if (args.includes('--status')) {
  const s = readStamp();
  const ago = s.lastSync ? Math.round((Date.now() - s.lastSync) / 60000) : -1;
  console.log('上次同步: ' + (ago < 0 ? '从未' : ago + ' 分钟前'));
  console.log('脏标记: ' + (s.dirty ? '有变化未同步' : '已同步'));
  if (existsSync(DEST)) {
    const n = existsSync(join(DEST, 'notes')) ? readdirSync(join(DEST, 'notes')).length : 0;
    console.log('中枢 notes: ' + n + ' 个文件');
  } else {
    console.log('中枢目录不存在');
  }
  process.exit(0);
}

if (args.includes('--check')) {
  const s = readStamp();
  console.log(s.dirty ? 'NEED_SYNC' : 'CLEAN');
  process.exit(0);
}

/* ── 同步 ── */
ensureDest();

const stamp = readStamp();
const stat = { copied: 0, skipped: 0, deleted: 0, errors: 0 };

function syncDir(sub) {
  const srcDir = join(SRC, sub);
  const dstDir = join(DEST, sub);
  if (!existsSync(srcDir)) return;
  if (!existsSync(dstDir)) mkdirSync(dstDir, { recursive: true });

  const srcFiles = new Set(readdirSync(srcDir).filter((f) => f.endsWith('.md')));

  /* 1) 复制有变化的 */
  for (const f of srcFiles) {
    const s = join(srcDir, f);
    const d = join(dstDir, f);
    try {
      const ss = statSync(s);
      if (!existsSync(d) || statSync(d).mtimeMs < ss.mtimeMs) {
        copyFileSync(s, d);
        stat.copied++;
      } else {
        stat.skipped++;
      }
    } catch { stat.errors++; }
  }

  /* 2) 删除源里已不存在的（对应 remove/归档） */
  const dstFiles = readdirSync(dstDir).filter((f) => f.endsWith('.md'));
  for (const f of dstFiles) {
    if (!srcFiles.has(f)) {
      try { unlinkSync(join(dstDir, f)); stat.deleted++; } catch { stat.errors++; }
    }
  }
}

const t0 = Date.now();
syncDir('notes');

/* 同步索引和结构文档 */
for (const f of ['MEMORY.md', 'SYSTEM.md']) {
  const s = join(SRC, f);
  const d = join(DEST, f);
  if (existsSync(s)) {
    try { copyFileSync(s, d); stat.copied++; } catch { stat.errors++; }
  }
}

const ms = Date.now() - t0;
writeStamp({ lastSync: Date.now(), dirty: false });

console.log('同步完成: 复制 ' + stat.copied + ' 个, 删除 ' + stat.deleted + ' 个, 跳过 ' + stat.skipped + ' 个, 失败 ' + stat.errors + ' 个');
console.log('耗时 ' + ms + 'ms');
console.log('目标: ' + DEST);
