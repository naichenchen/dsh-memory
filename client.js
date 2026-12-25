/**
 * dsh-memory · 记忆看板
 *
 * 顶栏：会话、星系、清单、时间。
 * 数据：会话接续、分类和画像快照；记忆按重要性和强度展示。
 *
 * 数据：host 侧 build-panel-data.mjs 生成的 panel-data.json
 * 原则：client 端只读，不改记忆
 */

window.__ModuleLoader__.load({
  id: '@local/dsh-memory',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const PANEL_ID = 'memory-sea';
    /* 数据路径：client 端拿不到 homedir，用 workspace 相对路径 + 多级回退。
       workspace 深度不确定（用户主目录下若干层皆有可能），逐个试，第一个读到的就用。 */
    const MEM_CANDIDATES = [
      '..\\.dsh\\.dsh-memory\\panel-data.json',
      '..\\..\\.dsh\\.dsh-memory\\panel-data.json',
      '..\\..\\..\\.dsh\\.dsh-memory\\panel-data.json',
    ];
    const CSS_ID = 'dsh-mem-space-css-v4';

    /* ══════════════════ CSS（深空 + 玻璃） ══════════════════ */
    const CSS = `
.dmi-root{
  position:relative;display:flex;flex-direction:column;height:100%;min-height:100%;width:100%;
  overflow:hidden;font:13px/1.6 system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;
  -webkit-font-smoothing:antialiased;
  --dmi-void:#07080c;--dmi-void2:#0c0e14;
  --dmi-glass:rgba(18,21,30,.72);--dmi-glass2:rgba(24,28,38,.88);
  --dmi-ink:#eef1f7;--dmi-ink2:#b6bed0;--dmi-muted:#7b8496;--dmi-faint:#4e5666;
  --dmi-line:rgba(255,255,255,.07);--dmi-line2:rgba(255,255,255,.13);
  --dmi-nebula:#6d5cff;--dmi-nebula2:#22d3ee;--dmi-warm:#fbbf24;--dmi-rose:#fb7185;--dmi-mint:#34d399;
  --dmi-mono:ui-monospace,"Cascadia Code",Consolas,monospace;
  background:var(--dmi-void);color:var(--dmi-ink);
}
@media (prefers-color-scheme:light){
  .dmi-root{
    --dmi-void:#f4f6fb;--dmi-void2:#eaeef7;
    --dmi-glass:rgba(255,255,255,.8);--dmi-glass2:rgba(255,255,255,.92);
    --dmi-ink:#12141a;--dmi-ink2:#454c5c;--dmi-muted:#79818f;--dmi-faint:#aab2c0;
    --dmi-line:rgba(16,20,30,.08);--dmi-line2:rgba(16,20,30,.15);
    --dmi-nebula:#5b4bf0;--dmi-nebula2:#0ea5b7;--dmi-warm:#d97706;--dmi-rose:#e11d48;--dmi-mint:#059669;
    background:var(--dmi-void);color:var(--dmi-ink);
  }
}
.dmi-root *{box-sizing:border-box}
.dmi-root button{font:inherit;color:inherit;background:none;border:0;cursor:pointer}
.dmi-root input{font:inherit;color:inherit}

/* 背景极光 */
.dmi-root::before{content:'';position:absolute;inset:0;pointer-events:none;
  background:
    radial-gradient(circle at 18% 12%,rgba(109,92,255,.16),transparent 42%),
    radial-gradient(circle at 82% 78%,rgba(34,211,238,.11),transparent 46%),
    radial-gradient(circle at 55% 50%,rgba(109,92,255,.07),transparent 62%);}
@media (prefers-color-scheme:light){
  .dmi-root::before{background:
    radial-gradient(circle at 18% 12%,rgba(91,75,240,.10),transparent 42%),
    radial-gradient(circle at 82% 78%,rgba(14,165,183,.08),transparent 46%);}
}

/* ── 顶栏 ── */
.dmi-hud-top{position:relative;z-index:30;height:60px;flex:0 0 60px;display:flex;align-items:center;
  gap:13px;padding:0 20px}
.dmi-mark{width:28px;height:28px;border-radius:8px;display:grid;place-items:center;font-size:12px;
  font-weight:700;color:#fff;background:linear-gradient(135deg,var(--dmi-nebula),var(--dmi-nebula2));
  box-shadow:0 0 20px rgba(109,92,255,.5);flex:0 0 28px}
.dmi-wordmark{font-size:14.5px;font-weight:620;letter-spacing:-.02em;white-space:nowrap}
.dmi-wordmark small{font:10px/1 var(--dmi-mono);color:var(--dmi-faint);margin-left:6px;font-weight:400}
.dmi-search{flex:1;max-width:420px;margin:0 auto;position:relative}
.dmi-search input{width:100%;height:34px;border-radius:17px;padding:0 38px 0 14px;
  background:var(--dmi-glass);border:1px solid var(--dmi-line2);color:var(--dmi-ink);font-size:13px;
  backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);outline:none}
.dmi-search input:focus{border-color:var(--dmi-nebula);box-shadow:0 0 0 3px rgba(109,92,255,.16)}
.dmi-search input::placeholder{color:var(--dmi-faint)}
.dmi-search .k{position:absolute;right:12px;top:50%;transform:translateY(-50%);
  font:10px/1 var(--dmi-mono);color:var(--dmi-faint);border:1px solid var(--dmi-line2);
  border-radius:4px;padding:2px 5px}
.dmi-modes{display:flex;gap:2px;padding:3px;border-radius:11px;background:var(--dmi-glass);
  border:1px solid var(--dmi-line);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px)}
.dmi-modes button{height:27px;padding:0 11px;border-radius:8px;font-size:12px;color:var(--dmi-muted)}
.dmi-modes button.on{background:rgba(109,92,255,.18);color:var(--dmi-ink);
  box-shadow:inset 0 0 0 1px rgba(109,92,255,.36)}
.dmi-icon{width:32px;height:32px;border-radius:9px;display:grid;place-items:center;
  color:var(--dmi-muted);border:1px solid var(--dmi-line);background:var(--dmi-glass)}
.dmi-icon:hover{color:var(--dmi-ink);border-color:var(--dmi-line2)}

/* ── 主舞台 ── */
.dmi-stage{position:relative;flex:1;min-height:0;overflow:hidden;display:grid;place-items:center}
.dmi-stage svg{width:100%;height:100%;display:block}

/* 星尘（纯 CSS 圆点，用 box-shadow 批量） */
.dmi-dust{position:absolute;inset:0;pointer-events:none;opacity:.5;
  background-image:
    radial-gradient(1.5px 1.5px at 12% 22%,rgba(255,255,255,.5),transparent),
    radial-gradient(1px 1px at 34% 68%,rgba(255,255,255,.35),transparent),
    radial-gradient(1.5px 1.5px at 68% 16%,rgba(255,255,255,.4),transparent),
    radial-gradient(1px 1px at 82% 62%,rgba(255,255,255,.3),transparent),
    radial-gradient(1.5px 1.5px at 24% 84%,rgba(255,255,255,.35),transparent),
    radial-gradient(1px 1px at 92% 34%,rgba(255,255,255,.3),transparent);}

/* ── 清单 / 时间视图 ── */
.dmi-listview,.dmi-timeview{position:absolute;top:62px;left:20px;right:20px;bottom:92px;z-index:10;display:none;flex-direction:column;gap:10px;overflow:auto;padding:6px 0}
.dmi-listview.on,.dmi-timeview.on{display:flex}
.dmi-lcard{background:var(--dmi-glass);border:1px solid var(--dmi-line);border-radius:14px;
  padding:15px 17px;backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);
  cursor:pointer;transition:border-color .16s,transform .16s,background .16s}
.dmi-lcard:hover{border-color:var(--dmi-line2);transform:translateX(2px);background:var(--dmi-glass2)}
.dmi-lcard-top{display:flex;align-items:flex-start;gap:11px}
.dmi-lcard h3{margin:0;font-size:14.5px;font-weight:620;letter-spacing:-.015em;flex:1;line-height:1.4}
.dmi-lcard .desc{font-size:12.5px;color:var(--dmi-muted);margin-top:7px;line-height:1.65;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.dmi-lcard-foot{display:flex;align-items:center;gap:7px;margin-top:11px}
.dmi-lcard-foot .sp{flex:1}
.dmi-tchip{font:10px/1 var(--dmi-mono);padding:4px 7px;border-radius:6px;
  border:1px solid var(--dmi-line2);color:var(--dmi-ink2);white-space:nowrap}
.dmi-tchip.core{border-color:var(--dmi-nebula);color:#c7bfff;background:rgba(109,92,255,.14)}
.dmi-tchip.high{border-color:rgba(251,191,36,.45);color:var(--dmi-warm)}
.dmi-strength{display:flex;align-items:center;gap:6px}
.dmi-strength .t{width:50px;height:4px;border-radius:2px;background:rgba(255,255,255,.1);overflow:hidden}
.dmi-strength .t i{display:block;height:100%;border-radius:2px;
  background:linear-gradient(90deg,var(--dmi-nebula),var(--dmi-nebula2))}
.dmi-strength em{font:normal 10px/1 var(--dmi-mono);color:var(--dmi-faint);font-style:normal}

/* 时间视图 */
.dmi-tday{display:flex;gap:20px;padding:16px 4px;border-bottom:1px solid var(--dmi-line)}
.dmi-tday:last-child{border-bottom:0}
.dmi-tdate{flex:0 0 92px;font:11px/1.6 var(--dmi-mono);color:var(--dmi-nebula2);letter-spacing:.03em}
.dmi-titems{flex:1;display:flex;flex-direction:column;gap:6px;min-width:0}
.dmi-titem{display:flex;align-items:baseline;gap:9px;font-size:13px;color:var(--dmi-ink2);
  padding:8px 13px;border-radius:8px;background:var(--dmi-glass);border:1px solid var(--dmi-line);
  cursor:pointer;transition:border-color .14s}
.dmi-titem:hover{border-color:var(--dmi-line2);color:var(--dmi-ink)}
.dmi-titem .star{color:var(--dmi-warm);flex:0 0 11px;font-size:10px}
.dmi-titem .x{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}

/* ── 详情浮窗 ── */
.dmi-detail{position:absolute;left:50%;top:50%;width:min(560px,calc(100% - 48px));max-height:calc(100% - 100px);
  background:var(--dmi-glass2);border:1px solid var(--dmi-line2);border-radius:20px;
  backdrop-filter:blur(28px);-webkit-backdrop-filter:blur(28px);
  box-shadow:0 24px 70px rgba(0,0,0,.5),inset 0 0 0 1px rgba(255,255,255,.04);
  z-index:15;display:flex;flex-direction:column;overflow:hidden;
  transform:translate(-50%,-48%) scale(.98);opacity:0;pointer-events:none;transition:transform .2s,opacity .2s}
.dmi-detail.on{transform:translate(-50%,-50%) scale(1);opacity:1;pointer-events:auto}
.dmi-detail-h{padding:18px 20px 14px;border-bottom:1px solid var(--dmi-line);position:relative}
.dmi-detail-path{font:10px/1.7 var(--dmi-mono);color:var(--dmi-faint);margin-bottom:9px;word-break:break-all}
.dmi-detail-h h2{margin:0 0 10px;font-size:17px;font-weight:640;letter-spacing:-.02em;line-height:1.35}
.dmi-detail-chips{display:flex;gap:5px;flex-wrap:wrap}
.dmi-detail-b{padding:18px 20px;overflow:auto;font-size:13px;line-height:1.8;color:var(--dmi-ink2);flex:1}
.dmi-detail-b p{margin:0 0 12px}
.dmi-detail-b p:first-child{color:var(--dmi-ink)}
.dmi-detail-f{padding:12px 20px;border-top:1px solid var(--dmi-line);display:flex;gap:7px}
.dmi-detail-x{position:absolute;top:12px;right:12px;width:34px;height:34px;border-radius:9px;display:grid;place-items:center;color:var(--dmi-muted);font-size:15px;z-index:2;cursor:pointer;background:rgba(255,255,255,.06)}
.dmi-detail-x:hover{background:rgba(255,255,255,.07);color:var(--dmi-ink)}

/* ── 左下状态浮窗 ── */
.dmi-hud-left{position:absolute;left:20px;bottom:72px;display:flex;flex-direction:column;gap:9px;z-index:12;max-height:calc(100% - 150px);overflow:hidden}
.dmi-statuscard{display:flex;align-items:stretch;gap:14px;padding:12px 16px}
.dmi-status-col{display:flex;flex-direction:column;gap:6px;min-width:0}
.dmi-status-sep{width:1px;background:var(--dmi-line2);flex:0 0 1px}
.dmi-glasscard{background:var(--dmi-glass2);border:1px solid var(--dmi-line);border-radius:13px;
  backdrop-filter:blur(22px);-webkit-backdrop-filter:blur(22px);padding:13px 15px;
  box-shadow:0 10px 30px rgba(0,0,0,.35)}
.dmi-glasscard .h{font-size:10px;color:var(--dmi-faint);letter-spacing:.06em;text-transform:uppercase;
  margin-bottom:9px}
.dmi-mood-row{display:flex;align-items:center;gap:8px}
.dmi-mood-dot{width:8px;height:8px;border-radius:50%;background:var(--dmi-nebula);flex:0 0 8px;
  box-shadow:0 0 12px var(--dmi-nebula)}
.dmi-mood-name{font-size:14px;font-weight:620}
.dmi-mood-sub{font-size:11px;color:var(--dmi-muted)}
.dmi-mood-kv{margin-top:9px;font:10.5px/1.7 var(--dmi-mono);color:var(--dmi-muted)}
.dmi-mood-kv b{color:var(--dmi-ink2);font-weight:500}
.dmi-health{display:flex;align-items:center;gap:11px}
.dmi-health-kv{display:flex;flex-direction:column;gap:4px;font:10.5px/1.5 var(--dmi-mono);
  color:var(--dmi-muted)}
.dmi-health-kv b{color:var(--dmi-ink2);font-weight:500}

/* ── 底部时间带 ── */
.dmi-band{position:absolute;left:20px;right:20px;bottom:16px;height:42px;z-index:12;
  display:flex;align-items:center;gap:12px;padding:0 16px;border-radius:13px;
  background:var(--dmi-glass);border:1px solid var(--dmi-line);
  backdrop-filter:blur(22px);-webkit-backdrop-filter:blur(22px);
  box-shadow:0 -8px 28px rgba(0,0,0,.28)}
.dmi-band .lab{font:10px/1 var(--dmi-mono);color:var(--dmi-faint);flex:0 0 auto;letter-spacing:.05em}
.dmi-band .track{flex:1;height:7px;border-radius:4px;position:relative;
  background:linear-gradient(90deg,rgba(109,92,255,.10),rgba(34,211,238,.10))}
.dmi-band .seg{position:absolute;top:0;bottom:0;border-radius:4px;
  background:linear-gradient(90deg,var(--dmi-nebula),var(--dmi-nebula2));opacity:.85}
.dmi-band .seg.dim{opacity:.28}
.dmi-band .now{position:absolute;top:-4px;bottom:-4px;width:2px;background:#fff;
  box-shadow:0 0 10px #fff;border-radius:1px}

/* 状态 */
.dmi-loading,.dmi-err{padding:40px;text-align:center;color:var(--dmi-muted);font-size:13px}
.dmi-err{color:var(--dmi-rose)}
.dmi-empty{padding:48px 20px;text-align:center;color:var(--dmi-muted);font-size:13px;line-height:1.9}
@media (prefers-color-scheme:light){
  .dmi-glasscard{background:#ffffff !important;border-color:rgba(16,20,30,.10) !important;
    box-shadow:0 2px 6px rgba(16,20,30,.06),0 8px 24px rgba(16,20,30,.06) !important;
    backdrop-filter:none !important;-webkit-backdrop-filter:none !important}
  .dmi-hud-top{background:rgba(255,255,255,.7);backdrop-filter:blur(12px)}
  .dmi-band{background:rgba(255,255,255,.85);backdrop-filter:blur(12px)}
  .dmi-listview .dmi-lcard,.dmi-timeview .dmi-titem{background:#ffffff;border-color:rgba(16,20,30,.08)}
  .dmi-listview .dmi-lcard:hover,.dmi-timeview .dmi-titem:hover{border-color:rgba(16,20,30,.16)}
}
`;
    function ensureCSS() {
      /* 先清掉历史版本的 style（dsh-mem-* 前缀），避免旧 CSS 残留导致新规则不生效 */
      document.querySelectorAll('style[id^="dsh-mem-"]').forEach((el) => {
        if (el.id !== CSS_ID) el.remove();
      });
      if (!document.getElementById(CSS_ID)) {
        const s = document.createElement('style');
        s.id = CSS_ID;
        s.textContent = CSS;
        document.head.appendChild(s);
      }
    }

    /* ══════════════════ 数据加载 ══════════════════ */

    /** 按候选路径逐个试读，返回第一个非空文本 */
    async function tryRead(remote, sessionId, paths) {
      const signal = new AbortController().signal;
      let lastErr = null;
      for (const p of paths) {
        try {
          const chunks = [];
          for (let offset = 1, pages = 0; ; pages++) {
            if (pages >= 256) throw new Error('快照超过读取页数上限');
            // Use the host's default line window, not a guessed maxLines configuration.
            const r = await remote.workspaceFiles.read(sessionId, p, { offset }, signal);
            if (r && r.ok === false) throw new Error('读取失败: ' + JSON.stringify(r.error));
            const v = r && r.ok === true && r.value ? r.value : r;
            if (!v || typeof v.text !== 'string' || !Number.isInteger(v.lines) || v.lines < 0 || v.lines > 5000 || typeof v.eof !== 'boolean') throw new Error('文件读取结果不完整');
            chunks.push(v.text);
            if (v.eof) return chunks.join('\n');
            if (!v.lines) throw new Error('文件读取未到末尾且没有进展');
            offset += v.lines;
          }
        } catch (e) { lastErr = e; }
      }
      throw lastErr || new Error('读不到文件');
    }

    async function loadPanelData(remote, sessionId) {
      const text = await tryRead(remote, sessionId, MEM_CANDIDATES);
      if (!text) throw new Error('panel-data.json 为空。可能是 host 侧还没生成——写入一次记忆后会自动重建。');
      return JSON.parse(text);
    }

    /* ══════════════════ 会话作用域 ══════════════════
       问题：记忆面板是无会话依赖的顶层视图，打开它时可能没有「当前会话」，
       而 workspaceFiles.read 需要一个 SessionId 作为文件权限作用域。
       解法：面板自己找 —— props 里没有就问 ctx.sessions.list，再退到上次用过的。
       （read 的 scopeId 只要求会话存在，不要求它是活跃的。） */
    function pickScopeId(ctx, fromProps) {
      try {
        if (fromProps) {
          try { localStorage.setItem('dsh-mem-scope', String(fromProps)); } catch {}
          return String(fromProps);
        }
      } catch {}
      try {
        const list = ctx && ctx.sessions && ctx.sessions.list;
        const snap = list && typeof list.getSnapshot === 'function' ? list.getSnapshot() : null;
        const ids = snap && Array.isArray(snap.ids) ? snap.ids : [];
        if (ids.length) {
          const id = String(ids[0]);
          try { localStorage.setItem('dsh-mem-scope', id); } catch {}
          return id;
        }
      } catch {}
      try { return localStorage.getItem('dsh-mem-scope') || null; } catch {}
      return null;
    }

    /* ══════════════════ 工具 ══════════════════ */
    const TRACK_LABEL = { '每次': '每次', '生活': '生活', '编码': '编码', '排错': '排错', '记忆': '记忆', '环境': '环境', '评估': '评估' };
    const IMP_RANK = { core: 0, high: 1, normal: 2, minor: 3 };

    function fmtDay(s) {
      if (!s) return '—';
      const d = String(s).slice(0, 10).split('-');
      return d.length === 3 ? d[1] + '-' + d[2] : String(s).slice(0, 10);
    }

    /* 星系布局 v2：最保守的圆盘 —— 均匀角度 + 分层半径。
       经历过两次跑偏（簇布局溢出、盘状也不可见），这次只用最简单确定的算法，
       并保证：所有坐标落在 viewBox 内、节点半径有上界。 */
    function buildGalaxy(data) {
      const notes = data.notes || [];
      const edges = data.edges || [];
      const n = Math.max(1, notes.length);
      const W = 1000, H = 620, CX = W / 2, CY = H / 2;
      const trackNames = [...new Set(notes.map((x) => x.track || '未分类'))];

      const nodes = notes.map((note, i) => {
        const tier = note.imp === 'core' ? 0 : note.imp === 'high' ? 1 : note.imp === 'minor' ? 3 : 2;
        const baseR = 55 + tier * 52;                 /* 55 / 107 / 159 / 211 */
        const ang = (i / n) * Math.PI * 2;            /* 均匀铺满一圈 */
        const rr = baseR + (i % 7) * 4;               /* 轻微错位，避免整齐成线 */
        const s = Math.max(0, Math.min(100, Number(note.strength) || 40));
        return {
          x: CX + Math.cos(ang) * rr,
          y: CY + Math.sin(ang) * rr * 0.66,          /* 压扁成椭圆盘 */
          r: 2.2 + s / 38,                            /* 2.2 ~ 4.8 */
          color: ((data.tracks || []).find((t) => t.name === (note.track || '未分类')) || {}).accent || '#6d5cff',
          note,
          idx: i,
        };
      });
      return { nodes, edges, tracks: trackNames };
    }

    /* ══════════════════ 星系视图 ══════════════════ */
    function GalaxyView(props) {
      const { data, onSelect } = props;
      const gal = React.useMemo(() => buildGalaxy(data), [data]);
      const [hover, setHover] = React.useState(null);

      const lineEls = [];
      gal.edges.forEach((e, i) => {
        const [a, b, w] = e;
        const n1 = gal.nodes[a], n2 = gal.nodes[b];
        if (!n1 || !n2) return;
        const hi = hover === a || hover === b;
        lineEls.push(h('line', {
          key: 'l' + i,
          x1: n1.x, y1: n1.y, x2: n2.x, y2: n2.y,
          stroke: hi ? 'rgba(109,92,255,.6)' : 'rgba(150,165,205,.2)',
          strokeWidth: Math.max(0.5, ((w || 1) / 2)).toFixed(2),
        }));
      });

      const nodeEls = gal.nodes.map((n, i) => h('g', {
        key: 'n' + i,
        style: { cursor: 'pointer' },
        onMouseEnter: () => setHover(i),
        onMouseLeave: () => setHover(null),
        onClick: () => onSelect(n.note),
      },
        h('circle', { cx: n.x, cy: n.y, r: n.r * 4.4, fill: n.color, opacity: 0.07 }),
        h('circle', { cx: n.x, cy: n.y, r: n.r * 2.2, fill: n.color, opacity: 0.16 }),
        h('circle', { cx: n.x, cy: n.y, r: n.r, fill: n.color, opacity: 0.92 }),
        h('circle', { cx: n.x, cy: n.y, r: Math.max(1, n.r * 0.42), fill: '#fff', opacity: 0.5 })));

      const hovered = hover != null ? gal.nodes[hover] : null;

      return h('div', { className: 'dmi-stage' },
        h('div', { className: 'dmi-dust' }),
        /* 调试计数（节点数为 0 说明数据没进来） */
        h('div', {
          style: {
            position: 'absolute', left: 10, top: 6, zIndex: 3,
            font: '9.5px/1.4 var(--dmi-mono)', color: 'var(--dmi-faint)',
            pointerEvents: 'none',
          },
        }, 'nodes ' + gal.nodes.length + ' · edges ' + (gal.edges || []).length),
        h('svg', { viewBox: '0 0 1000 620', preserveAspectRatio: 'xMidYMid meet' },
          lineEls, nodeEls),
        /* 图例 */
        h('div', {
          style: {
            position: 'absolute', right: 20, top: 8, background: 'var(--dmi-glass)',
            border: '1px solid var(--dmi-line)', borderRadius: 14, padding: '13px 15px',
            fontSize: 11.5, color: 'var(--dmi-muted)', display: 'flex', flexDirection: 'column',
            gap: 7, backdropFilter: 'blur(20px)',
          },
        },
          ...gal.tracks.slice(0, 8).map((t, i) => {
            const acc = ((data.tracks || []).find((x) => x.name === t) || {}).accent || '#6d5cff';
            const cnt = (data.notes || []).filter((n) => (n.track || '未分类') === t).length;
            return h('div', { key: i, style: { display: 'flex', alignItems: 'center', gap: 8 } },
              h('i', { style: { width: 8, height: 8, borderRadius: '50%', background: acc, display: 'block' } }),
              t + ' · ' + cnt);
          }),
          h('div', {
            style: { borderTop: '1px solid var(--dmi-line)', paddingTop: 8, marginTop: 1, fontSize: 10, color: 'var(--dmi-faint)' },
          }, '大小 = 强度 · 线 = 关联')),
        /* 悬停提示 */
        hovered ? h('div', {
          style: {
            position: 'absolute', left: 20, bottom: 215, background: 'var(--dmi-glass2)',
            border: '1px solid var(--dmi-line2)', borderRadius: 12, padding: '11px 13px',
            fontSize: 12, maxWidth: 300, lineHeight: 1.6, backdropFilter: 'blur(24px)',
            boxShadow: '0 12px 40px rgba(0,0,0,.45)',
          },
        },
          h('b', { style: { color: 'var(--dmi-ink)' } }, hovered.note.title),
          h('div', { style: { color: 'var(--dmi-muted)', fontSize: 10.5, marginTop: 4, fontFamily: 'var(--dmi-mono)' } },
            (hovered.note.imp || 'normal') + ' · 强度 ' + (hovered.note.strength || 0))) : null);
    }

    /* ══════════════════ 清单视图 ══════════════════ */
    function ListView(props) {
      const { data, onSelect } = props;
      const [q, setQ] = React.useState('');
      const [filter, setFilter] = React.useState('all');

      const list = React.useMemo(() => {
        let arr = (data.notes || []).slice().sort((a, b) =>
          (IMP_RANK[a.imp] ?? 9) - (IMP_RANK[b.imp] ?? 9) || (b.strength || 0) - (a.strength || 0));
        if (filter !== 'all') arr = arr.filter((n) => n.imp === filter || n.type === filter);
        if (q.trim()) {
          const s = q.trim().toLowerCase();
          arr = arr.filter((n) => (n.title + ' ' + (n.body || '') + ' ' + (n.tags || []).join(' ')).toLowerCase().includes(s));
        }
        return arr.slice(0, 200);
      }, [data, q, filter]);

      return h('div', { className: 'dmi-listview on' },
        h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', marginBottom: 4 } },
          h('input', {
            className: 'dmi-search-input', placeholder: '搜索标题、正文、标签…',
            value: q, onChange: (e) => setQ(e.target.value),
            style: {
              flex: 1, height: 34, borderRadius: 10, padding: '0 12px', fontSize: 13,
              background: 'var(--dmi-glass)', border: '1px solid var(--dmi-line2)',
              color: 'var(--dmi-ink)', outline: 'none',
            },
          }),
          ...['all', 'core', 'high'].map((f) => h('button', {
            key: f,
            onClick: () => setFilter(f),
            style: {
              height: 30, padding: '0 11px', borderRadius: 8, fontSize: 12,
              border: '1px solid ' + (filter === f ? 'var(--dmi-nebula)' : 'var(--dmi-line2)'),
              color: filter === f ? 'var(--dmi-ink)' : 'var(--dmi-muted)',
              background: filter === f ? 'rgba(109,92,255,.16)' : 'transparent',
            },
          }, f === 'all' ? '全部' : f))),
        ...list.map((n) => h('div', {
          key: n.id, className: 'dmi-lcard', onClick: () => onSelect(n),
        },
          h('div', { className: 'dmi-lcard-top' },
            h('h3', null, n.title),
            h('span', { className: 'dmi-tchip ' + (n.imp === 'core' ? 'core' : n.imp === 'high' ? 'high' : '') },
              n.imp || 'normal')),
          n.body ? h('div', { className: 'desc' }, String(n.body).slice(0, 180)) : null,
          h('div', { className: 'dmi-lcard-foot' },
            h('span', { className: 'dmi-tchip' }, n.track || '未分类'),
            h('span', { className: 'dmi-tchip' }, fmtDay(n.created)),
            h('span', { className: 'sp', style: { flex: 1 } }),
            h('div', { className: 'dmi-strength' },
              h('span', { className: 't' }, h('i', { style: { width: Math.max(3, n.strength || 0) + '%' } })),
              h('em', null, String(n.strength || 0)))))),
        !list.length ? h('div', { className: 'dmi-empty' }, '没有匹配的记忆') : null);
    }

    /* ══════════════════ 时间视图 ══════════════════ */
    function TimeView(props) {
      const { data, onSelect } = props;
      const byDate = React.useMemo(() => {
        const m = new Map();
        (data.notes || []).forEach((n) => {
          const k = String(n.created || '').slice(0, 10) || '未知';
          if (!m.has(k)) m.set(k, []);
          m.get(k).push(n);
        });
        return [...m.entries()].sort((a, b) => String(b[0]).localeCompare(String(a[0])));
      }, [data]);

      return h('div', { className: 'dmi-timeview on' },
        ...byDate.map(([date, list]) => h('div', { key: date, className: 'dmi-tday' },
          h('div', { className: 'dmi-tdate' }, date),
          h('div', { className: 'dmi-titems' },
            ...list.map((n) => h('div', {
              key: n.id, className: 'dmi-titem', onClick: () => onSelect(n),
            },
              h('span', { className: 'star' }, n.imp === 'core' ? '★' : '·'),
              h('span', { className: 'x' }, n.title),
              h('span', { className: 'dmi-tchip' }, n.track || '—')))))),
        !byDate.length ? h('div', { className: 'dmi-empty' }, '还没有记忆') : null);
    }

        function DetailPanel(props) {
      const { note, onClose } = props;
      if (!note) return null;
      return h('div', {
        className: 'dmi-detail-scrim',
        onClick: onClose,
        style: { position: 'absolute', inset: 0, zIndex: 14, background: 'rgba(8,10,16,.28)', backdropFilter: 'blur(2px)' },
      },
        h('div', {
          className: 'dmi-detail on',
          onClick: (e) => e.stopPropagation(),
        },
          h('button', { className: 'dmi-detail-x', onClick: onClose }, '✕'),
          h('div', { className: 'dmi-detail-h' },
            h('div', { className: 'dmi-detail-path' }, 'notes/' + note.id),
            h('h2', null, note.title),
            h('div', { className: 'dmi-detail-chips' },
              h('span', { className: 'dmi-tchip ' + (note.imp === 'core' ? 'core' : note.imp === 'high' ? 'high' : '') }, note.imp || 'normal'),
              h('span', { className: 'dmi-tchip' }, note.type || '—'),
              note.categoryFile ? h('span', { className: 'dmi-tchip' }, note.categoryFile) : null,
              h('span', { className: 'dmi-tchip' }, note.track || '—'),
              h('span', { className: 'dmi-tchip' }, fmtDay(note.created)))),
          h('div', { className: 'dmi-detail-b' },
            h('p', null, note.body ? String(note.body).slice(0, 900) : '（无正文）'),
            note.truncated ? h('p', { style: { color: 'var(--dmi-faint)', fontSize: 11.5 } },
              '…（已截断，完整内容用 memory get 读）') : null),
          h('div', { className: 'dmi-detail-f' },
            h('span', { className: 'dmi-tchip' }, '强度 ' + (note.strength || 0)),
            h('span', { className: 'dmi-tchip' }, '命中 ' + (note.hits || 0) + ' 次'),
            h('span', { style: { flex: 1 } }),
            /* 双保险：X 点不动时用这个 */
            h('button', {
              onClick: onClose,
              style: {
                height: 30, padding: '0 14px', borderRadius: 9, fontSize: 12.5,
                border: '1px solid var(--dmi-line2)', color: 'var(--dmi-ink2)',
                background: 'transparent', cursor: 'pointer',
              },
            }, '关闭'))));
    }

    /* ══════════════════ 左下状态（合并成一张卡，减少视觉噪音） ══════════════════ */
    function StatusHud(props) {
      const { data } = props;
      const s = data.stats || {};
      const used = Math.max(0, (s.total || 0) - (s.neverUsed || 0));
      const pct = s.total ? Math.round(used / s.total * 100) : 0;
      const dash = 132;
      const off = dash - (dash * pct / 100);

      return h('div', { className: 'dmi-hud-left' },
        h('div', { className: 'dmi-glasscard dmi-statuscard' },
          /* 记忆检索覆盖情况 */
          h('div', { className: 'dmi-status-col' },
            h('div', { className: 'h' }, '健康度'),
            h('div', { className: 'dmi-health' },
              h('svg', { viewBox: '0 0 54 54', width: 46, height: 46 },
                h('circle', { cx: 27, cy: 27, r: 21, fill: 'none', stroke: 'var(--dmi-line2)', strokeWidth: 5 }),
                h('circle', {
                  cx: 27, cy: 27, r: 21, fill: 'none', stroke: 'url(#dmgrad)', strokeWidth: 5,
                  strokeLinecap: 'round', strokeDasharray: dash, strokeDashoffset: off,
                  transform: 'rotate(-90 27 27)',
                }),
                h('defs', null,
                  h('linearGradient', { id: 'dmgrad' },
                    h('stop', { offset: '0%', stopColor: '#6d5cff' }),
                    h('stop', { offset: '100%', stopColor: '#22d3ee' }))),
                h('text', {
                  x: 27, y: 30, textAnchor: 'middle', fontSize: 11,
                  fontFamily: 'var(--dmi-mono)', fill: 'var(--dmi-ink)', fontWeight: 600,
                }, pct + '%')),
              h('div', { className: 'dmi-health-kv' },
                h('span', null, '使用过 ', h('b', null, String(used))),
                h('span', null, '未检索 ', h('b', null, String(s.neverUsed || 0))))))));
    }

    /* ══════════════════ 底部时间带 ══════════════════ */
    function TimeBand(props) {
      const { data } = props;
      const notes = data.notes || [];
      const dates = [...new Set(notes.map((n) => String(n.created || '').slice(0, 10)).filter(Boolean))].sort();
      if (!dates.length) return null;
      const t0 = new Date(dates[0]).getTime();
      const t1 = new Date(dates[dates.length - 1]).getTime();
      const span = Math.max(1, t1 - t0);
      const segs = [];
      let prev = null;
      let count = 0;
      notes.forEach((n) => {
        const d = String(n.created || '').slice(0, 10);
        if (!d) return;
        if (prev && d !== prev) { segs.push({ d: prev, count }); count = 0; }
        prev = d; count++;
      });
      if (prev) segs.push({ d: prev, count });

      const maxCount = Math.max(...segs.map((s) => s.count), 1);
      return h('div', { className: 'dmi-band' },
        h('span', { className: 'lab' }, fmtDay(dates[0])),
        h('div', { className: 'track' },
          ...segs.map((s, i) => {
            const pos = ((new Date(s.d).getTime() - t0) / span) * 92 + 2;
            const w = Math.max(1.2, (s.count / maxCount) * 6);
            return h('div', {
              key: i, className: 'seg' + (s.count < 2 ? ' dim' : ''),
              style: { left: pos + '%', width: w + '%' },
            });
          }),
          h('div', { className: 'now', style: { left: '96%' } })),
        h('span', { className: 'lab' }, fmtDay(dates[dates.length - 1])),
        h('span', { className: 'lab', style: { color: 'var(--dmi-ink2)' } },
          (data.stats && data.stats.total) || 0, ' 条 · ', dates.length, ' 天'));
    }

    function MemoryOverview(props) {
      const data = props.data || {};
      const ctxData = data.memoryContext || {};
      const entries = (data.notes || []).map((note) => Object.assign({}, note, { key: note.id, label: note.title }));
      const categoryRows = Object.keys(data.categories || {}).map((name) => ({
        key: 'category:' + name, label: name,
        text: data.categories[name], badge: '分类',
        file: 'categories/' + name + '.md',
      }));
      const contextBlocks = [
        ['rules', '规则'], ['self', '助手画像'], ['user', '用户画像'], ['current', '当前任务'],
      ].filter(([key]) => ctxData[key]).map(([key, title]) => ({
        key: 'context:' + key, label: title, badge: '上下文', text: ctxData[key],
        file: { self: 'SELF.md', user: 'USER.md', rules: 'RULES.md', current: 'CURRENT.md' }[key],
      }));
      const trail = (data.tail || []).slice(-15).map((row, i) => ({
        key: 'tail:' + (row.ts || i) + ':' + i, label: '最近的对话',
        text: (row.u || '') + '\n\n' + (row.a || ''),
      }));
      const topics = (data.threads || []).map((row) => ({
        key: 'topic:' + row.file, label: row.file.replace(/\.md$/, ''), text: row.text, badge: '话题',
      }));
      const ledger = (text, cls, src) => text.split(/\r?\n/).map((line) => line.trim()).filter((s) => cls
        ? /^\|\s*s-\w+\s*\|/.test(s) : s.startsWith('|') && !/^\|[\s:\-|]+$/.test(s))
        .map((s) => ({ label: cls || '会话', text: s, badge: src || '索引' })).reverse();
      const blocks = [
        ...trail, ...topics, ...ledger(data.summaryIndex || '', true, ''),
        ...ledger(data.sessionIndex || '', false, '来源'), ...contextBlocks, ...categoryRows,
      ];
      const [query, setQuery] = React.useState('');
      const [open, setOpen] = React.useState(null);
      const Q = query.trim().toLowerCase();
      const match = entries.concat(blocks).filter((row) => !Q || (row.label + ' ' + (row.text || '')).toLowerCase().includes(Q));
      return h('div', { className: 'dmi-listview on', style: { display: 'block' } },
        h('h2', null, '会话接续'),
        h('p', null, trail.length ? '最近 ' + trail.length + ' 条片段；只显示本机记录。' : '暂无对话片段。'),
        h('details', null, h('summary', null, '会话台账'), h('pre', { style: { whiteSpace: 'pre-wrap' } }, data.sessionIndex || '尚无会话记录。')),
        h('details', null, h('summary', null, '话题进展'), ...topics.map((row) => h('article', { key: row.key },
          h('h3', null, row.label), h('pre', { style: { whiteSpace: 'pre-wrap' } }, row.text || '（空）')))),
        h('details', null, h('summary', null, '摘要索引'), h('pre', { style: { whiteSpace: 'pre-wrap' } }, data.summaryIndex || '尚无摘要。')),
        blocks.length ? h('div', null,
          h('p', null, '上下文快照与分类快照一样由本机生成，编辑原文后的下一次构建会同步。'),
          h('input', { 'aria-label': '筛选已保存的上下文', placeholder: '筛选已保存的会话片段、话题、画像与分类…',
            value: query, onChange: (e) => setQuery(e.target.value) }),
          ...match.slice(0, 30).map((row) => h('div', { key: row.key },
            h('button', { type: 'button', onClick: () => setOpen(row) }, (row.badge || '记忆') + ' · ' + row.label),
            row.text ? h('p', null, String(row.text).slice(0, 180)) : null)),
          open ? h('div', null, h('h3', null, open.label || '详情'),
            open.file && /\.((md)|(json))$/.test(open.file) ? h('button', { type: 'button', onClick: () => props.onSelect({ title: open.file, id: open.file,
              body: open.text, type: 'reference', imp: 'normal' }) }, '打开全文') : null,
            h('pre', { style: { whiteSpace: 'pre-wrap' } }, open.text || '无正文'),
            h('button', { type: 'button', onClick: () => setOpen(null) }, '收起')) : null,
        ) : null);
    }

    /* ══════════════════ 主面板 ══════════════════ */
    function InstrumentPanel(props) {
      const ctx = props.ctx;
      /* 会话作用域：props 没有就自己找（见 pickScopeId 的注释） */
      const sessionId = React.useMemo(
        () => pickScopeId(ctx, props.sessionId),
        [ctx, props.sessionId],
      );

      const [mode, setMode] = React.useState('context');
      const [data, setData] = React.useState(null);
      const [selected, setSelected] = React.useState(null);
      const [loading, setLoading] = React.useState(true);
      const [err, setErr] = React.useState(null);
      const [stamp, setStamp] = React.useState(null);

        const refresh = React.useCallback(async () => {
        if (!sessionId) { setLoading(false); setErr('还没有打开任何会话。开一个会话后再回来。'); return; }
        setLoading(true); setErr(null);
        try {
          const d = await loadPanelData(ctx.remote, sessionId);
          setData(d); setStamp(new Date()); setLoading(false);
        } catch (e) {
          setLoading(false); setErr(String((e && e.message) || e));
        }
      }, [sessionId, ctx]);

      React.useEffect(() => { refresh(); }, [refresh]);

      /* 每 12 秒拉一次（数据变了就更新） */
      React.useEffect(() => {
        if (!sessionId) return;
        let cancelled = false;
        const t = setInterval(async () => {
          if (cancelled) return;
          try {
            const d = await loadPanelData(ctx.remote, sessionId);
            if (!cancelled && d.generated !== (data && data.generated)) setData(d);
          } catch { /* 静默 */ }
        }, 12000);
        return () => { cancelled = true; clearInterval(t); };
      }, [sessionId, ctx, data]);

      if (loading) return h('div', { className: 'dmi-root' }, h('div', { className: 'dmi-loading' }, '正在读取记忆库…'));
      if (data && !data.notes && !data.stats) data.stats = { total: 0, indexCount: 0 };
      /* 没有活跃会话：仍然渲染完整界面（空壳），而不是一行红字。
         为什么：面板可能在没有会话时被打开，用户要看到「这里是什么」，
         而不是一个错误 —— 空态本身也是界面的一部分。 */
      if (err || !data) {
        const msg = err && String(err).includes('还没有打开')
          ? '打开一个会话，这里就会亮起来'
          : (err ? String(err) : '无数据');
        return h('div', { className: 'dmi-root' },
          h('header', { className: 'dmi-hud-top' },
            h('div', { className: 'dmi-mark' }, '记'),
            h('div', { className: 'dmi-wordmark' }, '记忆', h('small', null, '等待数据')),
            h('div', { className: 'dmi-search' }, h('input', { placeholder: '随手找一条记忆…', disabled: true })),
            h('div', { className: 'dmi-modes' },
              ...['context', 'galaxy', 'list', 'time'].map((m) => h('button', { key: m, className: m === 'context' ? 'on' : '' },
                { context: '会话', galaxy: '星系', list: '清单', time: '时间' }[m]))),
            h('button', { className: 'dmi-icon', onClick: refresh, title: '重试' }, '↻')),
          h('div', { className: 'dmi-stage' },
            h('div', { className: 'dmi-dust' }),
            h('div', {
              style: {
                position: 'absolute', inset: 0, display: 'grid', placeItems: 'center',
                color: 'var(--dmi-muted)', fontSize: 13.5, textAlign: 'center', lineHeight: 2,
              },
            },
              h('div', null,
                h('div', { style: { fontSize: 26, marginBottom: 14, opacity: .5 } }, '✦'),
                h('b', { style: { display: 'block', color: 'var(--dmi-ink2)', fontSize: 15, marginBottom: 6, fontWeight: 600 } }, msg),
                h('span', { style: { fontSize: 12, color: 'var(--dmi-faint)' } }, '记忆看板需要挂在会话上才能读文件')))),
          h('div', { className: 'dmi-band' },
            h('span', { className: 'lab' }, '—'),
            h('div', { className: 'track' }),
            h('span', { className: 'lab' }, '—'),
            h('span', { className: 'lab', style: { color: 'var(--dmi-ink2)' } }, '0 条')));
      }

      const onSelect = (n) => setSelected(n);

      return h('div', { className: 'dmi-root' },
        /* ── 顶栏 ── */
        h('header', { className: 'dmi-hud-top' },
          h('div', { className: 'dmi-mark' }, '记'),
          h('div', { className: 'dmi-wordmark' }, '记忆',
            h('small', null, '' + (data.stats.total || 0) + ' 条 · ' + (data.stats.indexCount || 0) + ' 索引')),
          h('div', { className: 'dmi-search' },
            h('input', { placeholder: '随手找一条记忆…' }),
            h('span', { className: 'k' }, '⌘K')),
          h('div', { className: 'dmi-modes' },
            ...['context', 'galaxy', 'list', 'time'].map((m) => h('button', {
              key: m, className: mode === m ? 'on' : '',
              onClick: () => { setMode(m); setSelected(null); },
            }, { context: '会话', galaxy: '星系', list: '清单', time: '时间' }[m]))),
          h('button', { className: 'dmi-icon', onClick: refresh, title: '刷新' }, '↻')),

        /* ── 主舞台 ── */
        mode === 'context' ? h(MemoryOverview, { data, onSelect }) : null,
        mode === 'galaxy'
          ? h(GalaxyView, { data, onSelect })
          : null,
        mode === 'list' ? h(ListView, { data, onSelect }) : null,
        mode === 'time' ? h(TimeView, { data, onSelect }) : null,

        /* ── 浮层 ── */
        mode === 'galaxy' && !selected ? h(StatusHud, { data }) : null,
        h(DetailPanel, { note: selected, onClose: () => setSelected(null) }),
        h(TimeBand, { data }));
    }

    /* ══════════════════ 顶栏按钮 + 导出 ══════════════════ */
    function BookIcon(props) {
      const size = (props && props.size) || 20;
      return h('span', { style: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', lineHeight: 0 } },
        h('svg', {
          width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
          strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true',
        },
          h('path', { d: 'M12 5.5C10.2 4.2 7.6 3.6 4.5 3.8v14c3.1-.2 5.7.4 7.5 1.7 1.8-1.3 4.4-1.9 7.5-1.7v-14c-3.1-.2-5.7.4-7.5 1.7z' }),
          h('path', { d: 'M12 5.5v14' })));
    }

    const HeaderCtx = React.createContext(null);

    function HeaderMemoryButton() {
      const ctx = React.useContext(HeaderCtx);
      return h('button', {
        type: 'button', title: '记忆看板', 'aria-label': '记忆看板',
        onClick: () => { if (ctx && ctx.layout) ctx.layout.selectPanel(PANEL_ID); },
        style: {
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          width: 28, height: 28, padding: 0, background: 'transparent',
          border: 'none', borderRadius: 6, color: 'inherit', cursor: 'pointer',
        },
      }, h(BookIcon, { size: 17 }));
    }

    return {
      inject: ['slots', 'layout', 'remote', 'remote.workspaceFiles', 'sessions'],
      apply(clientCtx) {
        ensureCSS();
        clientCtx.slots.inject('conversation.session.header.utilities', () => {
          const Bound = (p) => h(HeaderCtx.Provider, { value: clientCtx }, h(HeaderMemoryButton, p));
          return clientCtx.slots.register({
            name: 'conversation.session.header.utilities',
            id: 'memory-sea-header',
            order: 900,
            label: '记忆看板',
          }, Bound);
        });
        clientCtx.slots.inject('main', () => {
          const Bound = (p) => h(InstrumentPanel, Object.assign({}, p, { ctx: clientCtx }));
          return clientCtx.slots.register({ name: 'main', key: PANEL_ID }, Bound);
        });
      },
    };
  },
});
