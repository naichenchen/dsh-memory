/**
 * 索引优化（A 阶段）
 *
 * 原则：
 *   1. core / high 全部进索引
 *   2. normal 按预算逐条加入（按 created 倒序 + 类型优先级）
 *   3. 保持原有分组名不变（否则 memory.add 插入会找不到组）
 *   4. 控制在 22KB 以内
 *
 * 用法：
 *   node optimize-index.cjs          # dry-run
 *   node optimize-index.cjs --write  # 写盘
 */
/** Preview an index; use build-index.cjs --write for the resident/category layout. */
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = process.env.DSH_MEMORY_ROOT ? path.resolve(process.env.DSH_MEMORY_ROOT) : path.join(os.homedir(), '.dsh', '.dsh-memory');
const NOTES = path.join(ROOT, 'notes');
const INDEX = path.join(ROOT, 'MEMORY.md');
const WRITE = process.argv.includes('--write');
if (WRITE) {
  console.error('The resident index and category files are now derived from notes; use build-index.cjs --write.');
  process.exit(1);
}
const BUDGET = 18432;   /* 18KB：core/high 全进，normal 按新鲜度补 */

/* ── 读全部记忆 ── */
function splitFront(raw) {
  const lines = raw.split(/\r?\n/);
  if (!lines[0] || lines[0].trim() !== '---') return null;
  let end = -1;
  for (let i = 1; i < lines.length; i++) if (lines[i].trim() === '---') { end = i; break; }
  if (end < 0) return null;
  const fm = {};
  for (const l of lines.slice(1, end)) {
    const m = l.match(/^(\w+):\s*(.*)$/);
    if (m) fm[m[1]] = m[2].trim();
  }
  return { fm, body: lines.slice(end + 1).join('\n').trim() };
}

const files = fs.readdirSync(NOTES).filter((f) => f.endsWith('.md'));
const mem = [];
for (const f of files) {
  const sp = splitFront(fs.readFileSync(path.join(NOTES, f), 'utf8'));
  if (!sp) continue;
  const fm = sp.fm;
  mem.push({
    file: f,
    title: fm.name || f.replace(/\.md$/, ''),
    desc: fm.description || '',
    type: fm.type || 'reference',
    subtype: fm.subtype || '',
    importance: fm.importance || 'normal',
    trust: fm.trust || 'inferred',
    expires: fm.expires || '',
    recorded: fm.recorded || '',
    created: fm.created || '',
    updated: fm.updated || '',
  });
}
console.log('读到记忆: ' + mem.length + ' 篇');

/* ── 规则判定（type 是 reference，靠索引原分组识别）── */
const dshFiles = new Set();
try {
  const oldIdx = fs.readFileSync(INDEX, 'utf8');
  let inGroup = false;
  for (const line of oldIdx.split(/\r?\n/)) {
    if (/^##\s*规则/.test(line)) { inGroup = true; continue; }
    if (/^##\s/.test(line)) { inGroup = false; continue; }
    if (inGroup) { const m = line.match(/\(notes\/(.+?\.md)\)/); if (m) dshFiles.add(m[1]); }
  }
} catch (e) {}

/* ── 分组归属 ── */
function groupOf(m) {
  if (dshFiles.has(m.file)) return '规则 · AGENTS';
  if (m.type === 'agn') return '规则 · AGENTS';   /* agn 类型统一进规则组 */
  if (m.type === 'user') return 'user';
  if (m.type === 'self') return '自我认知';
  if (m.type === 'project') return 'project';
  if (m.type === 'feedback') {
    if (m.subtype === 'pitfall') return 'feedback · 踩坑';
    if (m.subtype === 'practice') return 'feedback · 技巧';
    if (m.subtype === 'tool') return 'feedback · 工具';
    return 'feedback · 其他';
  }
  return 'reference';
}

/* 分组用途说明（让索引从「清单」变成「导航」）*/
const GROUP_HINT = {
  '规则 · AGENTS': '不可违反的边界，任何时候都适用，不需要检索',
  '自我认知': '我是谁、我的判断、我的盲区',
  'user': '用户的偏好、习惯、沟通方式',
  'project': '当前在做的事、已定的决定、进展',
  'feedback · 踩坑': '踩过的错。动手前先扫一眼，避免重复',
  'feedback · 技巧': '有效方法、诀窍',
  'feedback · 工具': '工具链、安装、命令',
  'feedback · 其他': '其他经验',
  'reference': '资料位置、环境信息。需要时按关键词检索',
};

/* 分组展示顺序 */
const GROUP_ORDER = [
  '规则 · AGENTS', '自我认知', 'user', 'project',
  'feedback · 踩坑', 'feedback · 技巧', 'feedback · 工具', 'feedback · 其他', 'reference',
];

/* ── 排序：core > high > normal，同级按 created 倒序 ── */
const IMP_RANK = { core: 0, high: 1, normal: 2, minor: 3 };
mem.sort((a, b) => {
  const r = (IMP_RANK[a.importance] ?? 9) - (IMP_RANK[b.importance] ?? 9);
  if (r !== 0) return r;
  return String(b.created).localeCompare(String(a.created));
});

/* ── 逐条加入，直到预算用完 ── */
/* 分层钩子：重要的给完整上下文，一般的只要知道存在 */
const HOOK_LEN = { core: 200, high: 200, normal: 35, minor: 25 };

function lineOf(m) {
  const maxLen = HOOK_LEN[m.importance] || 80;
  let desc = m.desc.replace(/\s+/g, ' ');

  if (desc.length > maxLen) {
    /* 策略1：取完整的第一句（长度允许超 maxLen 的 40%）*/
    const sent = desc.match(/^(.{8,}?[。；！？])/);
    if (sent && sent[1].length <= maxLen * 1.4) {
      desc = sent[1];
    } else {
      /* 策略2：在标点处断 */
      const cut = desc.slice(0, maxLen);
      const puncts = ['。', '；', '，', '、', '—', ' ', '/'];
      let best = -1;
      for (const p of puncts) best = Math.max(best, cut.lastIndexOf(p));
      desc = best > maxLen * 0.5 ? cut.slice(0, best) : cut;
    }
  }

  /* 标记优先级：过期 > 待审 > 未验证 */
  const today = new Date().toISOString().slice(0, 10);
  const expired = m.expires && m.expires < today;
  const mark = expired ? '[已过期] '
             : m.trust === 'quarantine' ? '[⚠待审] '
             : m.trust === 'inferred' ? '[?] '
             : '';
  /* core/high 显示精确记录时间（normal 不显示，省体积）*/
  let timeTag = '';
  if (m.recorded && (m.importance === 'core' || m.importance === 'high')) {
    const rr = String(m.recorded);
    const mmdd = rr.slice(5, 10);       /* MM-DD */
    const hhmm = rr.slice(11, 16);      /* HH:MM */
    if (mmdd) timeTag = '[' + mmdd + ' ' + hhmm + '] ';
  }
  return '- [' + m.title + '](notes/' + m.file + ') — ' + timeTag + mark + desc;
}

const picked = [];
let used = 0;
const headerBytes = 600;   /* 预留头部说明 */
used += headerBytes;

for (const m of mem) {
  const ln = lineOf(m);
  const b = Buffer.byteLength(ln + '\n', 'utf8') + 24;  /* 24 ≈ 分组标题摊销 */
  if (used + b > BUDGET) {
    if (m.importance === 'core' || m.importance === 'high') {
      console.warn('!! 预算不足，重要条目被挤掉: ' + m.title + ' (' + m.importance + ')');
    }
    continue;
  }
  used += b;
  picked.push(m);
}

/* ── 按组输出 ── */
const byGroup = {};
for (const m of picked) {
  const g = groupOf(m);
  if (!byGroup[g]) byGroup[g] = [];
  byGroup[g].push(m);
}
/* 组内也按 importance 排序 */
for (const g of Object.keys(byGroup)) {
  byGroup[g].sort((a, b) => (IMP_RANK[a.importance] ?? 9) - (IMP_RANK[b.importance] ?? 9));
}

const omitted = mem.filter((m) => !picked.includes(m));

const out = [];
out.push('# 记忆索引');
out.push('');
out.push('> 硬上限 200 行 / 25 KB。超限必须先压缩再写。');
out.push('> 分组：规则 / 自我认知 / 用户画像 / 项目 / 踩坑 / 技巧 / 工具 / 参考');
out.push('> 未列出的 ' + omitted.length + ' 条不在索引里，用 memory.search（关键词）或 memory.recall（语义）检索，正文都在 notes/ 里。');
out.push('> 标记：[已过期]=过了 expires / [?]=我推断未验证 / [⚠待审]=可疑待核实 / 无标记=已确认');
/* 最近 7 天新增 */
const recent = mem.filter((m) => {
  const t = Date.parse(m.updated || m.created);
  return !isNaN(t) && (Date.now() - t) / 86400000 <= 7;
});
if (recent.length) out.push('> 最近 7 天更新 ' + recent.length + ' 条');
out.push('');

for (const g of GROUP_ORDER) {
  const list = byGroup[g];
  if (!list || !list.length) continue;
  out.push('## ' + g + '（' + list.length + ' 条）');
  if (GROUP_HINT[g]) out.push('> ' + GROUP_HINT[g]);
  for (const m of list) out.push(lineOf(m));
  out.push('');
}

const newIdx = out.join('\n').trimEnd() + '\n';
const newBytes = Buffer.byteLength(newIdx, 'utf8');
const oldBytes = Buffer.byteLength(fs.readFileSync(INDEX, 'utf8'), 'utf8');

console.log('');
console.log('=== 结果 ===');
console.log('总记忆: ' + mem.length);
console.log('进索引: ' + picked.length + ' 条');
console.log('移出索引: ' + omitted.length + ' 条（仍可 search / recall）');
console.log('');
console.log('体积: ' + (oldBytes / 1024).toFixed(1) + ' KB → ' + (newBytes / 1024).toFixed(1) + ' KB');
console.log('行数: ' + newIdx.split(/\r?\n/).length);
console.log('');
console.log('=== 各组条数 ===');
for (const g of GROUP_ORDER) {
  if (byGroup[g]) console.log('  ' + g + ': ' + byGroup[g].length);
}
console.log('');
console.log('=== importance 覆盖 ===');
const cnt = {};
for (const m of picked) cnt[m.importance] = (cnt[m.importance] || 0) + 1;
for (const k of ['core', 'high', 'normal', 'minor']) if (cnt[k]) console.log('  ' + k + ': ' + cnt[k]);
console.log('');
console.log('=== 被移出的前 10 条 ===');
omitted.slice(0, 10).forEach((m) => console.log('  [' + m.importance + '] ' + m.title));

if (WRITE) {
  fs.writeFileSync(INDEX, newIdx, 'utf8');
  console.log('\n✅ 已写盘');
} else {
  console.log('\n（dry-run，未写盘）');
}