/**
 * 衰减评估
 *
 * 算法：
 *   衰减分 = 重要性权重 × 时间衰减 × 使用加成
 *   - 重要性权重：core 永不衰减，high 1.5，normal 1.0，minor 0.6
 *   - 时间衰减：0.5 ^ (距今天数 / 半衰期)，半衰期 high 120天 / normal 60天 / minor 30天
 *   - 使用加成：1 + ln(1+被检索次数) × 0.3（usage.jsonl 存在时才算）
 *
 * 决策：
 *   - 分数 < 0.35 且非 core → 建议降级
 *   - 分数 < 0.15 且非 core → 建议归档
 *
 * 用法：
 *   node decay-memory.mjs           # 只报告
 *   node decay-memory.mjs --apply   # 执行降级（改 importance）
 *   node decay-memory.mjs --archive # 执行归档（移到 archive/）
 */
import { readdirSync, readFileSync, writeFileSync, existsSync, mkdirSync, renameSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { join } from 'node:path';

const ROOT = process.env.DSH_MEMORY_ROOT ? path.resolve(process.env.DSH_MEMORY_ROOT) : path.join(os.homedir(), '.dsh', '.dsh-memory');
const NOTES = join(ROOT, 'notes');
const ARCHIVE = join(ROOT, 'archive');
const USAGE = join(ROOT, 'usage.jsonl');

const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const ARCHIVE_MODE = args.includes('--archive');

/* ── 使用权重：三种信号强度不同 ──
   注入(展示) = 0.1  —— 91 条同时注入，几乎没区分度
   检索命中    = 1.0  —— 主动找的，说明真需要
   get 读全文  = 2.0  —— 最强烈的信号，说明要用它 */
const W_INJECT = 0.1, W_SEARCH = 1.0, W_GET = 2.0;
const usageCount = new Map();
/* 「真实检索命中」单独记：只算 usage.jsonl 的 search/get，不算注入。
   冷区判据用它（命中 0）——注入把每个条目都刷成几百次，拿注入判冷区没人合格。 */
const searchHits = new Map();

const INJECT = join(ROOT, 'usage-inject.json');
if (existsSync(INJECT)) {
  try {
    const inj = JSON.parse(readFileSync(INJECT, 'utf8'));
    let total = 0;
    for (const [f, n] of Object.entries(inj)) {
      usageCount.set(f, (usageCount.get(f) || 0) + n * W_INJECT);
      total += n;
    }
    console.log('注入计数: ' + Object.keys(inj).length + ' 个文件, 累计 ' + total + ' 次 (权重 ' + W_INJECT + ')');
  } catch (e) { console.log('读 usage-inject 失败: ' + e.message); }
} else {
  console.log('usage-inject.json 不存在（重启后开始累积）');
}

if (existsSync(USAGE)) {
  try {
    const lines = readFileSync(USAGE, 'utf8').split(/\r?\n/).filter(Boolean);
    for (const l of lines) {
      try {
        const o = JSON.parse(l);
        const w = o.action === 'get' ? W_GET : W_SEARCH;
      for (const f of (o.hits || [])) { usageCount.set(f, (usageCount.get(f) || 0) + w); searchHits.set(f, (searchHits.get(f) || 0) + 1); }
      } catch {}
    }
    console.log('usage 记录: ' + lines.length + ' 条, 覆盖 ' + usageCount.size + ' 个文件');
  } catch {}
} else {
  console.log('usage.jsonl 不存在，使用加成按 1.0 计算');
}

/* ── 参数 ── */
const IMP_WEIGHT = { core: Infinity, high: 1.5, normal: 1.0, minor: 0.6 };
const HALF_LIFE = { core: Infinity, high: 120, normal: 60, minor: 30 };
const DOWNGRADE_AT = 0.35;
const ARCHIVE_AT = 0.15;

function daysSince(dateStr) {
  if (!dateStr) return 9999;
  const t = Date.parse(dateStr);
  if (isNaN(t)) return 9999;
  return Math.max(0, (Date.now() - t) / 86400000);
}

function readFm(raw) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return null;
  const fm = {};
  for (const l of m[1].split(/\r?\n/)) {
    const kv = l.match(/^(\w+):\s*(.*)$/);
    if (kv) fm[kv[1]] = kv[2].trim();
  }
  return fm;
}

/* ── 评估 ── */
const files = readdirSync(NOTES).filter((f) => f.endsWith('.md'));
const rows = [];

for (const f of files) {
  const raw = readFileSync(join(NOTES, f), 'utf8');
  const fm = readFm(raw);
  if (!fm) continue;
  const imp = fm.importance || 'normal';
  const expires = fm.expires || '';
  const updated = fm.updated || fm.created || '';
  const days = daysSince(updated);
  const hl = HALF_LIFE[imp] ?? 60;
  const timeFactor = hl === Infinity ? 1 : Math.pow(0.5, days / hl);
  const hits = usageCount.get(f) || 0;
  const usageBoost = 1 + Math.log(1 + hits) * 0.3;
  const w = IMP_WEIGHT[imp] ?? 1;
  const score = w === Infinity ? Infinity : w * timeFactor * usageBoost;
  rows.push({ f, name: fm.name || f, imp, expires, days: Math.round(days), hits, score });
}

rows.sort((a, b) => a.score - b.score);

/* ── 分类 ── */
const downgrade = rows.filter((r) => r.imp !== 'core' && r.score < DOWNGRADE_AT && r.score >= ARCHIVE_AT);
const archive = rows.filter((r) => r.imp !== 'core' && r.score < ARCHIVE_AT);

/* 过期检查：expires 已过期的，强制建议归档 */
const nowDate = new Date().toISOString().slice(0, 10);
const expired = rows.filter((r) => r.expires && r.expires < nowDate);
const soonExpire = rows.filter((r) => r.expires && r.expires >= nowDate &&
  (Date.parse(r.expires) - Date.now()) < 7 * 86400000);

const byImp = {};
for (const r of rows) byImp[r.imp] = (byImp[r.imp] || 0) + 1;

/* ── 冷区自动降级：
   索引快满的解法：不重要的从索引摘掉、仍可 search 找回（冷区），不是删。
   条件：normal/minor · 真实检索命中 0 · 30 天没更新 · 还在索引里。
   只收 normal/minor：high 是教训/铁律，30 天没查 != 不重要，不动。 */
const COLD_DAYS = 30;
const INDEX_FILE = join(ROOT, 'MEMORY.md');
const indexText = existsSync(INDEX_FILE) ? readFileSync(INDEX_FILE, 'utf8') : '';
const inIndex = (f) => indexText.includes('(notes/' + f + ')') || indexText.includes('(' + f + ')');
const coldInIndex = rows.filter((r) => (r.imp === 'normal' || r.imp === 'minor') && (searchHits.get(r.f) || 0) === 0 && r.days > COLD_DAYS && inIndex(r.f));

console.log('');
console.log('=== 记忆衰减评估 ===');
console.log('总记忆: ' + rows.length);
console.log('有使用记录的: ' + rows.filter((r) => r.hits > 0).length);
for (const k of ['core', 'high', 'normal', 'minor']) {
  if (byImp[k]) console.log('  ' + k + ': ' + byImp[k]);
}
console.log('');
console.log('【已过期】' + expired.length + ' 条（expires 已过）');
expired.forEach((r) => console.log('  ⚠ ' + r.name.slice(0, 36) + '  (到期 ' + r.expires + ')'));
console.log('【7 天内到期】' + soonExpire.length + ' 条');
soonExpire.forEach((r) => console.log('  · ' + r.name.slice(0, 36) + '  (到期 ' + r.expires + ')'));
console.log('');
console.log('建议降级（分数 ' + ARCHIVE_AT + '~' + DOWNGRADE_AT + '）: ' + downgrade.length + ' 条');
downgrade.slice(0, 15).forEach((r) => {
  console.log('  [' + r.imp + '→' + (r.imp === 'high' ? 'normal' : 'minor') + '] ' + r.name.slice(0, 34) + '  (' + r.days + '天未更新, 分数' + r.score.toFixed(2) + ')');
});
if (downgrade.length > 15) console.log('  …还有 ' + (downgrade.length - 15) + ' 条');

console.log('');
console.log('建议归档（分数 < ' + ARCHIVE_AT + '）: ' + archive.length + ' 条');
archive.slice(0, 15).forEach((r) => {
  console.log('  [' + r.imp + '] ' + r.name.slice(0, 34) + '  (' + r.days + '天未更新, 分数' + r.score.toFixed(3) + ')');
});
if (archive.length > 15) console.log('  …还有 ' + (archive.length - 15) + ' 条');

console.log('');
console.log('=== 冷区候选（normal/minor · ' + COLD_DAYS + ' 天没被检索 · 仍在索引）: ' + coldInIndex.length + ' 条 ===');
coldInIndex.slice(0, 15).forEach((r) => {
  console.log('  [' + r.imp + '] ' + r.name.slice(0, 34) + '  (' + r.days + '天, 0 命中)');
});
if (coldInIndex.length > 15) console.log('  …还有 ' + (coldInIndex.length - 15) + ' 条');

console.log('');
console.log('=== 最新/最活跃（分数最高 5 条）===');
rows.slice(-5).reverse().forEach((r) => {
  console.log('  [' + r.imp + '] ' + r.name.slice(0, 34) + '  (' + r.days + '天, 使用' + r.hits + '次, 分数' + (r.score === Infinity ? '∞' : r.score.toFixed(2)) + ')');
});

/* ── 执行 ── */
if (APPLY && downgrade.length) {
  console.log('\n执行降级...');
  let n = 0;
  for (const r of downgrade) {
    const fp = join(NOTES, r.f);
    let raw = readFileSync(fp, 'utf8');
    const next = r.imp === 'high' ? 'normal' : r.imp === 'normal' ? 'minor' : 'minor';
    raw = raw.replace(/^(importance:\s*).+$/m, '$1' + next);
    writeFileSync(fp, raw, 'utf8');
    n++;
  }
  console.log('✅ 降级 ' + n + ' 条');
}

if (ARCHIVE_MODE && archive.length) {
  if (!existsSync(ARCHIVE)) mkdirSync(ARCHIVE, { recursive: true });
  console.log('\n执行归档...');
  let n = 0;
  for (const r of archive) {
    const from = join(NOTES, r.f);
    const to = join(ARCHIVE, Date.now() + '-' + r.f);
    try { renameSync(from, to); n++; } catch {}
  }
  console.log('✅ 归档 ' + n + ' 条（移到 archive/，索引需重建）');
}

const COLD_MODE = args.includes('--cold');
if (COLD_MODE && coldInIndex.length) {
  /* 从索引摘掉指定条目（笔记留在 notes/，仍可 search 找回） */
  let idxText = readFileSync(INDEX_FILE, 'utf8');
  let n = 0;
  for (const r of coldInIndex) {
    const before = idxText.split('\n').length;
    idxText = idxText.split('\n').filter((line) => !line.includes(r.f)).join('\n');
    if (idxText.split('\n').length < before) n++;
  }
  writeFileSync(INDEX_FILE, idxText, 'utf8');
  console.log('✅ 冷区 ' + n + ' 条（已从索引摘掉，笔记留在 notes/，仍可 search）');
}

if (!APPLY && !ARCHIVE_MODE && !COLD_MODE) {
  console.log('\n（仅报告。加 --apply 降级，--archive 归档，--cold 从索引摘掉冷区）');
}