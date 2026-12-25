/**
 * One-way local mirror. Explicit DSH_HUB_DIR, or ~/.dsh/memory-hub when present.
 * Markdown: notes, categories, optional profiles/task/threads and compacted summaries.
 * JSON: session/summary ledger snapshots and bounded recent-dialog snapshot.
 * Prune only owned collection files whose bytes match the last successful write.
 * Unrelated files and files independently changed at the destination are preserved.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, mkdirSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = process.env.DSH_MEMORY_ROOT ? path.resolve(process.env.DSH_MEMORY_ROOT) : path.join(os.homedir(), '.dsh', '.dsh-memory');
const HUB = process.env.DSH_HUB_DIR ? path.resolve(process.env.DSH_HUB_DIR) : path.join(os.homedir(), '.dsh', 'memory-hub');
const explicit = Boolean(process.env.DSH_HUB_DIR);
if (!explicit && !existsSync(HUB)) process.exit(0);
const norm = (p) => p.toLowerCase().replace(/\//g, '\\').replace(/\\+$/, '');
const within = (child, parent) => {
  const c = norm(child), p = norm(parent);
  return c === p || c.startsWith(p + '\\');
};
if (within(ROOT, HUB)) {
  process.stderr.write('Destination must be separate from, and must not contain, the memory root.\n');
  process.exit(2);
}
const args = new Set(process.argv.slice(2));
if (args.has('--check') || args.has('--status')) {
  if (!existsSync(HUB)) { console.log(args.has('--check') ? 'NEED_SYNC' : 'enabled=false'); process.exit(0); }
  const mf = path.join(HUB, '.dsh-memory-mirror.json');
  let s = null;
  try { s = JSON.parse(readFileSync(mf, 'utf8')); } catch {}
  const stampValue = (() => { try { return JSON.parse(readFileSync(path.join(ROOT, '.hub-sync.json'), 'utf8')).lastSync || 0; } catch { return 0; } })();
  const dirFresh = (dir) => {
    try { return readdirSync(path.join(ROOT, dir)).every((name) => {
      const s = existsSync(path.join(HUB, dir, name)) ? readFileSync(path.join(HUB, dir, name), 'utf8') : null;
      const r = readFileSync(path.join(ROOT, dir, name), 'utf8');
      return s !== null && (s === r || s.replace(/\r\n/g, '\n') === r.replace(/\r\n/g, '\n'));
    }); } catch (e) { if (e.code === 'ENOENT') return true; return false; }
  };
  const ready = s && s.format === 'dsh-memory-mirror' && Array.isArray(s.managed) && stampValue > 0 && ['notes', 'categories', 'threads', 'compactions'].every(dirFresh);
  console.log(args.has('--check') ? (ready ? 'CLEAN' : 'NEED_SYNC') : `enabled=true destination=${HUB}`);
  process.exit(0);
}
const digest = (text) => createHash('sha256').update(text, 'utf8').digest('hex');
const read = (file) => { try { return readFileSync(file, 'utf8'); } catch (error) { if (error.code === 'ENOENT') return null; throw error; } };
const posixFile = (name) => /^[A-Za-z0-9_.\-\u4e00-\u9fa5]+$/u.test(name) && name !== '.' && name !== '..' && !name.startsWith('.');
const ownedPath = (name) => /^(notes|categories|threads|compactions|sessions|summaries)\/[A-Za-z0-9_.\-\u4e00-\u9fa5]+$/u.test(name) && posixFile(name.split('/')[1]);
const generated = new Set(['sessions/INDEX.json', 'summaries/INDEX.json', 'tail/session-tail.json']);
const sources = new Map();
for (const name of ['MEMORY.md', 'SYSTEM.md', 'RULES.md', 'SELF.md', 'USER.md', 'CURRENT.md']) {
  const text = read(path.join(ROOT, name));
  if (text !== null) sources.set(name, text);
}
const markdownRows = (dir, filter = (s) => s.endsWith('.md')) => {
  let entries = [];
  try { entries = readdirSync(path.join(ROOT, dir), { withFileTypes: true }); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  for (const entry of entries) {
    if (!entry.isFile() || !posixFile(entry.name) || !filter(entry.name)) continue;
    const name = `${dir}/${entry.name}`;
    sources.set(name, readFileSync(path.join(ROOT, name), 'utf8'));
  }
};
for (const dir of ['notes', 'categories', 'threads', 'compactions']) markdownRows(dir);
markdownRows('sessions', (s) => s.endsWith('.md'));
markdownRows('summaries', (s) => s.toLowerCase() === 'index.md');
const split = (line) => {
  const t = line.trim();
  if (!t.startsWith('|') || !t.endsWith('|')) return [];
  return t.slice(1, -1).split('|').map((s) => s.trim());
};
const sourceMarkdown = (wanted) => {
  const key = [...sources.keys()].find((name) => name.toLowerCase() === wanted);
  return key === undefined ? null : sources.get(key);
};
const sessionIndex = sourceMarkdown('sessions/index.md');
if (sessionIndex !== null) {
  const rows = sessionIndex.split(/\r?\n/).map(split).filter((r) => r.length === 6).slice(1);
  sources.set('sessions/INDEX.json', JSON.stringify(rows.map(([sessionId, start, status, topic, oneLiner, summaryCount], position) => ({ sessionId, start, status, topic, oneLiner, summaryCount, position })), null, 2) + '\n');
}
const summaryIndex = sourceMarkdown('summaries/index.md');
if (summaryIndex !== null) {
  const rows = summaryIndex.split(/\r?\n/).map(split).filter((r) => /^s-\w+$/.test(r[0] || ''));
  sources.set('summaries/INDEX.json', JSON.stringify(rows.map(([id, cls, src, oneLiner], position) => ({ id, cls, src, oneLiner, position })), null, 2) + '\n');
}
const traffic = read(path.join(ROOT, 'tail', 'session-tail.jsonl'));
if (traffic !== null) {
  const rows = traffic.split(/\r?\n/).filter(Boolean).flatMap((line) => { try { const x = JSON.parse(line); return x && Number.isFinite(x.ts) ? [x] : []; } catch { return []; } });
  if (rows.length) sources.set('tail/session-tail.json', JSON.stringify(rows, null, 2) + '\n');
}
const stateFile = path.join(HUB, '.dsh-memory-mirror.json');
let priorState = {};
try { priorState = JSON.parse(readFileSync(stateFile, 'utf8')); } catch {}
const owned = new Map();
if (priorState.format === 'dsh-memory-mirror' && Array.isArray(priorState.managed)) {
  for (const entry of priorState.managed) {
    if (entry && typeof entry.path === 'string' && ownedPath(entry.path) && typeof entry.sha256 === 'string' && /^[a-f0-9]{64}$/i.test(entry.sha256)) owned.set(entry.path, entry.sha256.toLowerCase());
  }
}
mkdirSync(HUB, { recursive: true });
const sameText = (a, b) => a === b || (a.includes('\r\n') && a.replace(/\r\n/g, '\n') === b.replace(/\r\n/g, '\n'));
const writes = [];
const manifestTodo = [];
for (const [name, raw] of sources) {
  const value = name.endsWith('.md') ? raw.replace(/\r\n/g, '\n') : raw;
  const target = path.join(HUB, name);
  const existing = read(target);
  if (existing !== null && sameText(existing, value)) {
    if (ownedPath(name)) manifestTodo.push(name);
    continue;
  }
  if (existing !== null && ownedPath(name)) {
    if (priorState.format !== 'dsh-memory-mirror' || owned.get(name) !== digest(existing)) continue;
  }
  writes.push({ name, target, value });
}
for (const { name, target, value } of writes) {
  mkdirSync(path.dirname(target), { recursive: true });
  const tmp = path.join(path.dirname(target), `.${path.basename(target)}.${process.pid}.tmp`);
  try {
    writeFileSync(tmp, value, { encoding: 'utf8', flag: 'wx' });
    renameSync(tmp, target);
  } finally { try { unlinkSync(tmp); } catch {} }
  if (ownedPath(name)) manifestTodo.push(name);
}
for (const [name, previous] of [...owned]) {
  if (!['notes/', 'categories/', 'threads/', 'compactions/'].some((prefix) => name.startsWith(prefix))) continue;
  if (sources.has(name)) continue;
  const file = path.join(HUB, name);
  const existing = read(file);
  if (existing !== null && digest(existing) === previous) rmSync(file);
}
const final = [...new Set(manifestTodo)].sort().map((name) => {
  const text = read(path.join(HUB, name));
  return text === null ? null : { path: name, sha256: digest(text) };
}).filter(Boolean);
const state = { format: 'dsh-memory-mirror', version: 3, managed: final, files: [...sources.keys()].sort(), lastSync: new Date().toISOString() };
const pending = `${stateFile}.${process.pid}.tmp`;
try { writeFileSync(pending, JSON.stringify(state, null, 2) + '\n', 'utf8'); renameSync(pending, stateFile); } finally { try { unlinkSync(pending); } catch {} }
const stamp = path.join(ROOT, '.hub-sync.json');
const previousStamp = read(stamp);
try {
  mkdirSync(path.dirname(stamp), { recursive: true });
  writeFileSync(stamp, JSON.stringify({ lastSync: Date.now(), dirty: false }), 'utf8');
} catch (error) { if (previousStamp === null) throw error; }
console.log(`Mirrored ${sources.size} snapshots to ${HUB}`);
