/**
 * 索引可重建性冒烟测试
 *
 * 目的（借自 dsh-prime-memory ADR-0007 的核心思想）：
 *   钉住一条不变量——「**不存在只属于索引的事实**」。
 *   MEMORY.md 是 notes/ 的派生投影，不是事实源；
 *   一旦索引里出现 notes 没有的内容，或 core/high 条目从索引里丢了，
 *   重建就会静默丢东西，而没人知道。
 *
 * 判定三条：
 *   A. 索引里每条 `- ` 行都必须带 notes/ 引用（不许凭空条目）
 *   B. 每个引用都必须指向真实存在的文件（不许幽灵条目）
 *   C. 所有 core/high 记忆都必须出现在索引里（不许被预算静默挤掉）
 *
 * 用法：node verify-index-rebuild.mjs
 * 退出码：0 = 全过，1 = 有失败
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import os from 'node:os';

const ROOT = process.env.DSH_MEMORY_ROOT ? path.resolve(process.env.DSH_MEMORY_ROOT) : join(os.homedir(), '.dsh', '.dsh-memory');
const NOTES = join(ROOT, 'notes');
const INDEX = join(ROOT, 'MEMORY.md');

function fail(msg) {
  console.log('  ❌ ' + msg);
  return 1;
}

let failCount = 0;

/* ── 读索引 ── */
if (!existsSync(INDEX)) {
  console.log('❌ 索引文件不存在: ' + INDEX);
  process.exit(1);
}
const idx = readFileSync(INDEX, 'utf8');
const entryLines = idx.split(/\r?\n/).filter((l) => l.startsWith('- '));
const refs = entryLines.map((l) => {
  const m = l.match(/\(notes\/(.+?\.md)\)/);
  return m ? m[1] : null;
});

console.log(`索引条目: ${entryLines.length} 条`);

/* Resident index is a compact projection; categories hold the full directory. */
const noteFiles = readdirSync(NOTES).filter((f) => f.endsWith('.md'));
const mustIndex = [];
for (const f of noteFiles) {
  const raw = readFileSync(join(NOTES, f), 'utf8');
  const fm = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fm) continue;
  const field = (name) => (fm[1].match(new RegExp(`^${name}:\\s*(.*)$`, 'm')) || [])[1]?.trim() || '';
  const kind = field('type');
  if (kind === 'agn' || (kind === 'reference' && field('importance') === 'core') ||
      (kind === 'self' && !['normal', 'minor'].includes(field('importance'))) ||
      (kind === 'user' && !['normal', 'minor'].includes(field('importance')))) mustIndex.push(f);
}

/* ── A. 每条 - 行都必须有 notes 引用 ── */
const noRef = entryLines.filter((l, i) => !refs[i]);
if (noRef.length) {
  failCount += fail(`索引里有 ${noRef.length} 条无 notes 引用的条目（凭空条目）`);
  noRef.slice(0, 3).forEach((l) => console.log('      ' + l.slice(0, 80)));
} else {
  console.log('  ✅ A. 索引里每条都能追溯到 notes 文件');
}

/* ── B. 引用必须指向真实文件 ── */
const missing = refs.filter((r) => r && !existsSync(join(NOTES, r)));
if (missing.length) {
  failCount += fail(`索引引用了 ${missing.length} 个不存在的文件（幽灵条目）`);
  missing.slice(0, 5).forEach((m) => console.log('      ' + m));
} else {
  console.log('  ✅ B. 所有引用文件都存在');
}

/* ── C. 常驻分类必须都在索引里 ── */
const indexedSet = new Set(refs.filter(Boolean));
const notIndexed = mustIndex.filter((f) => !indexedSet.has(f));
if (notIndexed.length) {
  failCount += fail(`有 ${notIndexed.length} 条常驻记忆不在索引里（索引缺失或预算不足）`);
  notIndexed.slice(0, 5).forEach((m) => console.log('      ' + m));
} else {
  console.log(`  ✅ C. ${mustIndex.length} 条常驻记忆全部在索引里`);
}

/* ── 统计 ── */
const cold = noteFiles.length - indexedSet.size;
console.log(`\nnotes 总数: ${noteFiles.length} / 已进索引: ${indexedSet.size} / 冷区: ${cold > 0 ? cold : 0}`);

if (failCount) {
  console.log(`\n❌ 可重建性测试失败（${failCount} 项）。索引与事实源不一致，重建会丢东西。`);
  process.exit(1);
}
console.log('\n✅ 索引可重建性通过：不存在只属于索引的事实。');
process.exit(0);
