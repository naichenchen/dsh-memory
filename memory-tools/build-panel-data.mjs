/**
 * 生成记忆看板用的合并数据文件 panel-data.json
 *
 * 为什么需要它：client.js 只能通过 workspaceFiles.read 读文件，无法列目录。
 * 逐个读 173 篇 = 173 次 IO，打开面板要等好几秒。
 * 由 host 侧（index.js）在写入后触发本脚本，生成一份合并 JSON，客户端读一个文件即可。
 *
 * 用法：
 *   node build-panel-data.mjs
 */
import { readFileSync, readdirSync, writeFileSync, existsSync, renameSync, unlinkSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { join } from 'node:path';

const ROOT = process.env.DSH_MEMORY_ROOT ? path.resolve(process.env.DSH_MEMORY_ROOT) : join(os.homedir(), '.dsh', '.dsh-memory');
const NOTES = join(ROOT, 'notes');
const INDEX = join(ROOT, 'MEMORY.md');
const OUT = join(ROOT, 'panel-data.json');
const read = (name) => { try { return readFileSync(join(ROOT, name), 'utf8'); } catch (e) { if (e.code === 'ENOENT') return ''; throw e; } };
const stripTitle = (text) => text.replace(/^#[^\n]*\n/, '').trim().slice(0, 3000);
const PART = `${OUT}.${process.pid}.part`;
const rows = (await read('tail/session-tail.jsonl')).split(/\r?\n/).filter(Boolean);
const tail = rows.slice(-50).flatMap((row) => { try { const value = JSON.parse(row); return value && Number.isFinite(value.ts) ? [value] : []; } catch { return []; } });

const TRACK_COLOR = {
  '每次': '#C0553E', '生活': '#C98B3E', '编码': '#4A87A6',
  '排错': '#8E5A4C', '记忆': '#6B8A4F', '环境': '#7A6E9E', '评估': '#A66B7C',
  '未分类': '#8A8A8A',
};
const BODY_MAX = 900;      /* 详情栏够用，完整内容用 get */

function parseFront(raw) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return null;
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^(\w+):\s*(.*)$/);
    if (kv) meta[kv[1]] = kv[2].trim();
  }
  return { meta, body: raw.slice(raw.indexOf('---', 3) + 3).trim() };
}

/* ── 1. 读全部 notes ── */
const files = readdirSync(NOTES).filter((f) => f.endsWith('.md'));
const notes = [];
for (const f of files) {
  let raw;
  try { raw = readFileSync(join(NOTES, f), 'utf8'); } catch { continue; }
  const pf = parseFront(raw);
  if (!pf) continue;
  const { meta, body } = pf;
  const tags = (meta.tags || '').split(',').map((x) => x.trim()).filter(Boolean);
  const scenes = tags.filter((t) => t.startsWith('场合:')).map((t) => t.slice(3));
  const track = scenes[0] || '未分类';
  const links = (meta.links || '').split(',').map((x) => x.trim()).filter(Boolean);

  const categoryFile = `categories/${meta.type === 'feedback'
    ? (['pitfall', 'practice', 'tool'].includes(meta.subtype) ? `feedback-${meta.subtype}` : 'feedback-other')
    : ['project', 'reference'].includes(meta.type) ? meta.type : 'unknown'}.md`;

  notes.push({
    id: f,
    categoryFile,
    title: meta.name || f.replace(/\.md$/, ''),
    type: meta.type || 'reference',
    subtype: meta.subtype || '',
    imp: meta.importance || 'normal',
    trust: meta.trust || 'inferred',
    src: meta.src || 'legacy',
    created: meta.created || '',
    updated: meta.updated || meta.created || '',
    recorded: meta.recorded || '',
    chars: body.length,
    body: body.slice(0, BODY_MAX),
    truncated: body.length > BODY_MAX,
    tags,
    aka: (meta.aka || '').split(',').map((x) => x.trim()).filter(Boolean),
    links,
    expires: meta.expires || '',
    mood: meta.mood || '',
    layer: meta.layer || '',
    isMeta: String(meta.meta || '').toLowerCase() === 'true',
    track,
    trackColor: TRACK_COLOR[track] || TRACK_COLOR['未分类'],
  });
}

/* ── 2. 索引条目（用于核对哪些进了索引） ── */
let indexEntries = [];
let indexBytes = 0;
try {
  const idxText = readFileSync(INDEX, 'utf8');
  indexBytes = Buffer.byteLength(idxText, 'utf8');
  for (const line of idxText.split(/\r?\n/)) {
    const m = line.match(/^-\s+\[(.+?)\]\(notes\/([^)]+)\)/);
    if (m) indexEntries.push({ title: m[1], file: m[2] });
  }
} catch { /* 索引读不到也不影响面板 */ }
const indexSet = new Set(indexEntries.map((e) => e.file));

/* ── 3. 关联边（按标签重合推导，供星系视图用） ── */
const topicTags = notes.map((n) => new Set(n.tags.filter((t) => !t.startsWith('场合:'))));
const pairs = [];
for (let a = 0; a < notes.length; a++) {
  if (!topicTags[a].size) continue;
  for (let b = a + 1; b < notes.length; b++) {
    if (!topicTags[b].size) continue;
    let shared = 0;
    for (const t of topicTags[b]) if (topicTags[a].has(t)) shared++;
    if (shared >= 2) pairs.push([a, b, shared]);
  }
}
pairs.sort((x, y) => y[2] - x[2]);
const deg = new Array(notes.length).fill(0);
const edges = [];
for (const p of pairs) {
  if (deg[p[0]] >= 3 || deg[p[1]] >= 3) continue;
  deg[p[0]]++; deg[p[1]]++;
  edges.push(p);
  if (edges.length >= 220) break;
}

/* ── 4. 使用记录 + 强度（与 decay-memory.mjs 同一套公式） ──
   注意：只算 search/get，不算「被注入」。
   注入是把索引塞给模型看，不等于被使用；88 条索引每步都注入一遍，
   计入会让所有条目 hits 相同、强度拉满，失去区分度。 */
const usageHits = new Map();
let usageLines = 0;
try {
  const usagePath = join(ROOT, 'usage.jsonl');
  if (existsSync(usagePath)) {
    const lines = readFileSync(usagePath, 'utf8').split(/\r?\n/).filter(Boolean);
    usageLines = lines.length;
    for (const l of lines) {
      try {
        const o = JSON.parse(l);
        const w = o.action === 'get' ? 2.0 : 1.0;
        for (const f of (o.hits || [])) {
          usageHits.set(f, (usageHits.get(f) || 0) + w);
        }
      } catch { /* 单行损坏跳过 */ }
    }
  }
} catch { /* usage 读不到不影响 */ }

const IMP_W = { core: Infinity, high: 1.5, normal: 1.0, minor: 0.6 };
const HALF_LIFE = { core: Infinity, high: 120, normal: 60, minor: 30 };
/* 显示封顶：保证重要性能看出来，不能让所有新条目都 100 */
const IMP_CAP = { core: 100, high: 92, normal: 78, minor: 55 };
const NOW = Date.now();

function strengthOf(n) {
  const days = n.updated ? Math.max(0, (NOW - Date.parse(n.updated)) / 86400000) : 9999;
  const hl = HALF_LIFE[n.imp] ?? 60;
  const tf = hl === Infinity ? 1 : Math.pow(0.5, days / hl);
  const hits = usageHits.get(n.id) || 0;
  const boost = 1 + Math.log(1 + hits) * 0.3;
  const w = IMP_W[n.imp] ?? 1;
  const base = w === Infinity ? 1.5 : w * tf * boost;   /* 0 ~ 1.5 */
  const pct = Math.min(1, base / 1.5) * 100;
  const cap = IMP_CAP[n.imp] ?? 78;
  return {
    score: Math.min(cap, Math.round(pct)),
    days: Math.round(days),
    hits: Math.round(hits * 10) / 10,
  };
}

for (const n of notes) {
  const st = strengthOf(n);
  n.strength = st.score;
  n.daysSinceUpdate = st.days;
  n.hits = st.hits;
  n.expired = !!(n.expires && n.expires < new Date().toISOString().slice(0, 10));
}

/* ── 6. 统计 ── */
const byImp = { core: 0, high: 0, normal: 0, minor: 0 };
const byType = {};
const byTrack = {};
for (const n of notes) {
  byImp[n.imp] = (byImp[n.imp] || 0) + 1;
  byType[n.type] = (byType[n.type] || 0) + 1;
  byTrack[n.track] = (byTrack[n.track] || 0) + 1;
}
const days = [...new Set(notes.map((n) => n.created).filter(Boolean))].sort();
const tracks = Object.keys(byTrack)
  .filter((k) => byTrack[k] > 0)
  .map((k) => ({ name: k, accent: TRACK_COLOR[k] || '#8A8A8A', count: byTrack[k] }))
  .sort((a, b) => b.count - a.count);

const expiredCount = notes.filter((n) => n.expired).length;
const neverUsed = notes.filter((n) => !n.hits).length;

/* ── 7. 最近使用（可观测性：让你在界面上看见记忆被怎么用的）
   来源 usage.jsonl（memory search/recall/get 的每次调用）。
   只取最近 10 条，最新在前；hits 截前 3 个防体积膨胀。 */
let recentUsage = [];
try {
  const uf = join(ROOT, 'usage.jsonl');
  if (existsSync(uf)) {
    const ulines = readFileSync(uf, 'utf8').split('\n').filter(Boolean);
    recentUsage = ulines.slice(-10).map((l) => {
      try {
        const j = JSON.parse(l);
        return {
          ts: j.ts || '',
          action: j.action || '',
          query: String(j.query || '').slice(0, 60),
          hits: Array.isArray(j.hits) ? j.hits.slice(0, 3).map((h) => String(h).replace(/\.md$/, '')) : [],
          hitCount: Array.isArray(j.hits) ? j.hits.length : 0,
        };
      } catch { return null; }
    }).filter(Boolean).reverse();
  }
} catch { /* 读不到就当没有检索记录 */ }

const memoryContext = {
  rules: stripTitle(await read('RULES.md')),
  self: stripTitle(await read('SELF.md')),
  user: stripTitle(await read('USER.md')),
  current: stripTitle(await read('CURRENT.md')),
};
const refs = {};
for (const file of await readdir(join(ROOT, 'categories'), { withFileTypes: true }).catch(() => [])) {
  if (file.isFile() && file.name.endsWith('.md')) {
    const name = file.name.slice(0, -3);
    refs[name] = await read(join('categories', file.name));
  }
}
// Read the complete, documented markdown snapshots and JSON ledgers/tail (same paths the mirror exposes).
const markdown = [];
for (const f of await readdir(join(ROOT, 'threads'), { withFileTypes: true }).catch(() => [])) {
  if (f.isFile() && f.name.endsWith('.md') && f.name !== 'INDEX.md') {
    markdown.push({ file: f.name, text: stripTitle(await read(join('threads', f.name))) });
  }
}
const payload = {
  generated: new Date().toISOString(),
  version: 2,
  memoryContext,
  categories: refs,
  threads: markdown,
  sessionIndex: await read('sessions/INDEX.md'),
  summaryIndex: await read('summaries/INDEX.md'),
  tail,
  stats: {
    total: notes.length,
    indexCount: indexEntries.length,
    indexBytes,
    byImp,
    byType,
    byTrack,
    daysWithMemory: days.length,
    dateRange: [days[0] || '', days[days.length - 1] || ''],
    expiredCount,
    neverUsed,
    usageLines,
  },
  notes,
  tracks,
  edges,
  recentUsage,
};

let json = '';
const stable = (o) => {
  const { generated: ignored, ...rest } = o;
  return JSON.stringify(rest);
};
let unchanged = false;
let previous = null;
try {
  const raw = read('panel-data.json');
  previous = JSON.parse(raw);
  unchanged = previous && previous.version === 2 && previous.generated &&
    stable(previous) === stable(payload) && raw === JSON.stringify({ ...previous, generated: '' }).replace('"generated":""', `"generated":${JSON.stringify(previous.generated)}`);
} catch {}
json = unchanged ? read('panel-data.json') : JSON.stringify({ ...payload, generated: new Date().toISOString() });
if (!unchanged) {
  try { writeFileSync(PART, json, 'utf8'); renameSync(PART, OUT); }
  catch (e) { try { unlinkSync(PART); } catch {} throw e; }
}

console.log('✅ ' + OUT);
console.log('   记忆 ' + notes.length + ' 篇 · 索引 ' + indexEntries.length + ' 条 · 关联 ' + edges.length + ' 条');
console.log('   体积 ' + (json.length / 1024).toFixed(1) + ' KB');
const notIdx = notes.filter((n) => !indexSet.has(n.id)).length;
console.log('   未进索引 ' + notIdx + ' 篇');