'use strict';

/** Rebuild the resident index and category files from front matter, without inferring classes. */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { oneLine, smartHook } = require('./hook-lib.cjs');

const WRITE = process.argv.includes('--write');
const PROJECT = process.argv.includes('--project');
const GLOBAL_ROOT = process.env.DSH_MEMORY_ROOT
  ? path.resolve(process.env.DSH_MEMORY_ROOT)
  : path.join(os.homedir(), '.dsh', '.dsh-memory');
const ROOT = PROJECT ? path.join(GLOBAL_ROOT, '.dsh-memory') : GLOBAL_ROOT;
const SOFT = 24 * 1024, HARD = 30 * 1024, MAX_LINES = 200;
const IMP_RANK = { core: 0, high: 1, normal: 2, minor: 3 };
const FIELDS = ['name', 'description', 'type', 'subtype', 'importance', 'tags'];

function frontmatter(file, raw) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!m) throw new Error(`${file}: missing front matter`);
  const meta = Object.fromEntries(FIELDS.map((k) => [k, '']));
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^(\w+):\s*(.*)$/);
    if (kv && FIELDS.includes(kv[1])) meta[kv[1]] = kv[2].trim();
  }
  if (!meta.name) meta.name = file.replace(/\.md$/i, '');
  return meta;
}

function category(info) {
  if (info.type === 'feedback' && ['pitfall', 'practice', 'tool'].includes(info.subtype)) return `feedback-${info.subtype}`;
  if (['project', 'reference'].includes(info.type)) return info.type;
  return info.type === 'feedback' ? 'feedback-other' : 'unknown';
}

function rank(info) {
  const type = ['agn', 'self', 'user'].includes(info.type);
  const rules = (info.type === 'reference' && info.importance === 'core') || (info.type === 'feedback' && info.importance === 'core');
  return rules ? 0 : type && info.importance !== 'minor' && info.importance !== 'normal' ? 1 : info.importance === 'core' ? 0 : 2;
}

function heading(info) {
  if (info.type === 'feedback') return `feedback · ${{ pitfall: '踩坑', practice: '技巧', tool: '工具' }[info.subtype] || '其他'}`;
  return { agn: '规则', self: '自我认知', user: '用户画像', project: '项目', reference: '参考', unknown: '未分类' }[info.type] || '未分类';
}

function link(file, info, max) {
  return `- [${info.name.replace(/[[\]()]/g, '').replace(/\s+/g, ' ').slice(0, 100)}](notes/${file}) — ${smartHook(info.description || info.name, max)}`;
}

const files = fs.readdirSync(path.join(ROOT, 'notes')).filter((f) => f.endsWith('.md')).sort();
const rows = files.map((file) => {
  const info = frontmatter(file, fs.readFileSync(path.join(ROOT, 'notes', file), 'utf8'));
  const cat = category(info);
  return { file, info, cat, tier: rank(info) };
});
const categories = [...new Set([...rows.map((r) => r.cat), ...files.length ? [] : ['unknown']])].sort();
const links = rows.map((r) => `- [${r.info.name.replace(/[[\]()]/g, '').replace(/\s+/g, ' ').slice(0, 100)}](notes/${r.file}) — ${smartHook(r.info.description || r.info.name, 110)}`);
const hints = categories.map((name) => {
  const tags = new Map();
  for (const r of rows.filter((e) => e.cat === name)) {
    for (const tag of r.info.tags.split(',').map((t) => t.trim()).filter((t) => t && !t.startsWith('场合:'))) tags.set(tag, (tags.get(tag) || 0) + 1);
  }
  const term = [...tags.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5).map(([t]) => t.split(':').pop()).join(' · ');
  return `- [${name}](categories/${name}.md) — ${term || '无标签'}`;
});

const resident = rows.filter((r) => r.tier < 2);
const grouped = new Map();
for (const row of resident) {
  const headingName = heading(row.info);
  if (!grouped.has(headingName)) grouped.set(headingName, []);
  grouped.get(headingName).push(row);
}
const groups = ['规则', '自我认知', '用户画像']
  .map((name) => ({ name, items: grouped.get(name) || [] })).filter((g) => g.items.length);
const indexText = (body, all, omitted) => [
  '# 记忆索引',
  '', '> 由 memory 维护；条目仅引用 notes/，分类详见 categories/。', '',
  ...(body ? [body.trim()] : [files.length ? '常驻条目已超出注入预算，请使用 memory search 或读取分类。' : '尚无记忆。']),
  '', '## 分类目录（按需读取）', '',
  ...(all ? hints : omitted.map((name) => `- [${name}](categories/${name}.md)`)),
  ...(all ? [] : ['', '当前预算内仅列出部分分类；完整目录可能超出注入上限。']),
  '',
].join('\n');

let residentLines = groups.flatMap((g) => [`## ${g.name}`, ...g.items.map((r) => link(r.file, r.info, 180))]);
let allInIndex = true;
while (Buffer.byteLength(indexText(residentLines.join('\n'), allInIndex), 'utf8') > 24 * 1024 || indexText(residentLines.join('\n'), allInIndex).split(/\r?\n/).length > MAX_LINES) {
  const candidate = residentLines.map((s, i) => ({ s, i })).reverse().find(({ s }) => s.startsWith('- '));
  if (!candidate) break;
  residentLines.splice(candidate.i, 1);
  allInIndex = false;
}
const output = new Map();
output.set(path.join(ROOT, 'MEMORY.md'), indexText(residentLines.join('\n'), allInIndex));
const categoryCounts = new Map();
const priorCategories = new Set(fs.existsSync(path.join(ROOT, 'categories')) ? fs.readdirSync(path.join(ROOT, 'categories')).filter((file) => file.endsWith('.md')).map((file) => file.slice(0, -3)) : []);
if (WRITE) for (const [file, text] of output) {
  if (path.dirname(file) === ROOT && !text.includes('categories/')) continue;
  for (const m of text.matchAll(/\(categories\/([^)]+)\.md\)/g)) priorCategories.add(m[1]);
}
const keptCategories = new Set(categories);
for (const name of priorCategories) keptCategories.add(name);
for (const name of categories) {
  const items = rows.filter((r) => r.cat === name);
  const headingNames = new Set(items.map((r) => heading(r.info)));
  const lines = [`# 分类 · ${name}`, '', `> 共 ${items.length} 条；按 ID 读取分类，再按需读取单篇。`, ''];
  if (!items.length) lines.push('（暂无条目）', '');
  for (const title of headingNames) {
    lines.push(`## ${title}`, '', ...items.filter((r) => heading(r.info) === title).map((r, i) => links[files.indexOf(r.file)]), '');
  }
  const catPath = path.join(ROOT, 'categories', `${name}.md`);
  output.set(catPath, lines.join('\n'));
  for (const m of lines.join('\n').matchAll(/\(notes\/(.+?\.md)\)/g)) categoryCounts.set(m[1], (categoryCounts.get(m[1]) || 0) + 1);
}
const selfLinks = output.get(path.join(ROOT, 'MEMORY.md')).match(/\(notes\/(.+?\.md)\)/g) || [];
for (const file of files) {
  if (!categoryCounts.has(file) || categoryCounts.get(file) !== 1) throw new Error(`category membership check failed: ${file}`);
  if (selfLinks.filter((s) => s === `(notes/${file})`).length > 1) throw new Error(`duplicate resident entry: ${file}`);
}
for (const [file, text] of output) {
  for (const m of text.matchAll(/\(notes\/(.+?\.md)\)/g)) {
    if (!files.includes(m[1])) throw new Error(`missing note: ${m[1]}`);
  }
}

const hash = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
console.log(`notes=${files.length} resident=${selfLinks.length} categories=${categories.length} mode=${WRITE ? 'write' : 'dry-run'}`);
for (const [file, text] of output) {
  let old = null;
  try { old = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  console.log(`${old === text ? 'unchanged' : WRITE ? 'write' : 'changes'} ${path.relative(ROOT, file)} ${Buffer.byteLength(text)}B sha256=${hash(text).slice(0, 12)}`);
  if (WRITE && old !== text) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, text, 'utf8');
    fs.renameSync(tmp, file);
  }
}
