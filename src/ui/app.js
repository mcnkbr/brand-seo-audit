const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

const SEV_ORDER = ['CRITICAL', 'WARNING', 'INFO'];
const SEV_COLOR = { CRITICAL: '#f87171', WARNING: '#fbbf24', INFO: '#60a5fa' };
const CATS = {
  INDEXING: 'Indexing',
  TECHNICAL_SEO: 'Technical SEO',
  CONTENT_STRUCTURE: 'Content structure',
  AI_READABILITY: 'AI readability',
};
const ICON = {
  check: '<svg viewBox="0 0 24 24"><path d="M9 16.2 4.800 12l-1.400 1.400L9 19 21 7l-1.400-1.400z"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M19 6.400 17.600 5 12 10.600 6.400 5 5 6.400 10.600 12 5 17.600 6.400 19 12 13.400 17.600 19 19 17.600 13.400 12z"/></svg>',
  dash: '<svg viewBox="0 0 24 24"><path d="M5 11h14v2H5z"/></svg>',
  pages: '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zm-1 7V3.500L18.500 9z"/></svg>',
  alert: '<svg viewBox="0 0 24 24"><path d="M12 2 1 21h22zm1 15h-2v-2h2zm0-4h-2V9h2z"/></svg>',
  bolt: '<svg viewBox="0 0 24 24"><path d="M11 21h-1l1-7H7.500c-.6 0-.6-.4-.4-.7L13 3h1l-1 7h3.500c.5 0 .6.300.500.700z"/></svg>',
  flag: '<svg viewBox="0 0 24 24"><path d="M14.400 6 14 4H5v17h2v-7h5.600l.4 2h7V6z"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><path d="M16 1H4a2 2 0 0 0-2 2v14h2V3h12zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2m0 16H8V7h11z"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M5 20h14v-2H5zM19 9h-4V3H9v6H5l7 7z"/></svg>',
  radar: '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 10 10h-2a8 8 0 1 1-8-8zm0 4a6 6 0 1 0 6 6h-2a4 4 0 1 1-4-4zm0 4a2 2 0 1 0 2 2h-2zm1-2 7-7 1.400 1.400-7 7z"/></svg>',
};

const state = {
  domains: [],
  domain: null,
  runs: [],
  run: null,
  view: 'overview',
  filters: { sev: 'ALL', cat: 'ALL', q: '' },
  fixTab: 'robotsTxt',
  running: false,
  consoleHistory: [],
  consoleLines: [],
  consoleBusy: false,
};

async function api(path, options) {
  const res = await fetch(path, options);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || res.statusText);
  return body;
}
const post = (path, data) => api(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });

function toast(message, kind = '') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = message;
  $('#toasts').append(el);
  setTimeout(() => el.remove(), 3800);
}

const scoreColor = (n) => (n >= 90 ? '#34d399' : n >= 75 ? '#a3e635' : n >= 60 ? '#fbbf24' : n >= 40 ? '#fb923c' : '#f87171');
const grade = (n) => (n >= 90 ? ['A', 'Excellent'] : n >= 75 ? ['B', 'Good'] : n >= 60 ? ['C', 'Needs work'] : n >= 40 ? ['D', 'Poor'] : ['F', 'Critical']);
const when = (iso) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const human = (id) => id.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
const cleanDomain = (v) => v.trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/[/?#].*$/, '');
const counts = (run) => Object.fromEntries(SEV_ORDER.map((s) => [s, run.findings.filter((f) => f.severity === s).length]));

/* ---------- data ---------- */

async function loadDomains() {
  state.domains = await api('/api/domains');
  renderSites();
}

async function selectDomain(domain, id = 'latest') {
  state.domain = domain;
  $('#domainInput').value = domain || '';
  if (!domain) { state.run = null; state.runs = []; renderAll(); return; }
  try {
    [state.runs, state.run] = await Promise.all([api(`/api/runs?domain=${encodeURIComponent(domain)}`), api(`/api/run?domain=${encodeURIComponent(domain)}&id=${id}`).catch(() => null)]);
  } catch (e) {
    toast(e.message, 'err');
  }
  renderSites();
  renderAll();
}

/* ---------- rendering ---------- */

function renderSites() {
  const list = $('#siteList');
  $('#navFindings').textContent = state.run ? state.run.findings.length : 0;
  if (!state.domains.length) { list.innerHTML = '<div class="empty-sites">No audits yet.</div>'; return; }
  list.innerHTML = state.domains.map((d) => {
    const s = d.latest?.score;
    const c = s == null ? 'var(--faint)' : scoreColor(s);
    return `<button class="site ${d.domain === state.domain ? 'active' : ''}" data-domain="${esc(d.domain)}">
      <span class="n">${esc(d.domain)}</span><span class="mini" style="color:${c};background:${c}22">${s ?? '–'}</span></button>`;
  }).join('');
}

function emptyState(title, text) {
  return `<div class="empty"><div class="art">${ICON.radar}</div><h2>${esc(title)}</h2><p>${esc(text)}</p>
    <div class="quick"><button class="btn primary" data-act="focus-domain">Enter a domain</button>
    <button class="btn" data-go="console">Open CLI console</button></div></div>`;
}

function ring(score) {
  const c = 2 * Math.PI * 88;
  return `<div class="ring"><svg viewBox="0 0 200 200"><defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="${scoreColor(score)}"/><stop offset="1" stop-color="#22d3ee"/></linearGradient></defs>
    <circle class="track" cx="100" cy="100" r="88" stroke-width="14"/>
    <circle class="bar" cx="100" cy="100" r="88" stroke-width="14" stroke="url(#rg)" stroke-dasharray="${c}" stroke-dashoffset="${c}" data-target="${c * (1 - score / 100)}"/></svg>
    <div class="center"><span class="num" style="color:${scoreColor(score)}">${score}</span><span class="of">out of 100</span></div></div>`;
}

function trendSvg(runs) {
  const pts = [...runs].reverse().slice(-20);
  if (pts.length < 2) return '<p class="foot-note">Run the audit again to see how the score changes over time.</p>';
  const W = 600; const H = 140; const pad = 8;
  const x = (i) => pad + (i * (W - pad * 2)) / (pts.length - 1);
  const y = (v) => H - pad - (v / 100) * (H - pad * 2);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.score).toFixed(1)}`).join(' ');
  const area = `${line} L${x(pts.length - 1)},${H} L${x(0)},${H} Z`;
  const grid = [0, 50, 100].map((v) => `<line class="axis" x1="0" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text class="lbl" x="0" y="${y(v) - 3}">${v}</text>`).join('');
  const dots = pts.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.score).toFixed(1)}" r="4" fill="${scoreColor(p.score)}" stroke="var(--panel)" stroke-width="2"><title>${esc(when(p.startedAt))}: ${p.score}/100</title></circle>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><defs><linearGradient id="ta" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7c5cff" stop-opacity=".35"/><stop offset="1" stop-color="#7c5cff" stop-opacity="0"/></linearGradient></defs>
    ${grid}<path d="${area}" fill="url(#ta)"/><path d="${line}" fill="none" stroke="#7c5cff" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>${dots}</svg>`;
}

function renderOverview() {
  const el = $('#view-overview');
  const run = state.run;
  if (!run) { el.innerHTML = emptyState('Audit your first site', 'Enter a domain above and run an audit. Results are stored as plain JSON files on this machine.'); return; }
  const c = counts(run);
  const s = run.summary;
  const prev = state.runs.find((r) => r.id !== run.id && r.startedAt < run.startedAt);
  const diff = prev ? run.score - prev.score : null;
  const [g, label] = grade(run.score);
  const col = scoreColor(run.score);
  const total = Math.max(1, run.findings.length);
  const check = (ok, name, sub) => `<div class="check ${ok == null ? 'na' : ok ? 'ok' : 'bad'}"><span class="b">${ok == null ? ICON.dash : ok ? ICON.check : ICON.x}</span><div><strong>${name}</strong><span>${sub}</span></div></div>`;
  const byCat = Object.keys(CATS).map((k) => [k, run.findings.filter((f) => f.category === k).length]);
  const maxCat = Math.max(1, ...byCat.map((x) => x[1]));
  const groups = new Map();
  for (const f of run.findings) {
    const g2 = groups.get(f.ruleId) ?? { ruleId: f.ruleId, severity: f.severity, category: f.category, count: 0 };
    g2.count++;
    groups.set(f.ruleId, g2);
  }
  const top = [...groups.values()].sort((a, b) => SEV_ORDER.indexOf(a.severity) - SEV_ORDER.indexOf(b.severity) || b.count - a.count).slice(0, 6);

  el.innerHTML = `
  <div class="page-head"><div><h1>${esc(run.domain)}</h1><p>Audited ${esc(when(run.startedAt))} · <span class="tag">${esc(run.id)}</span></p></div>
    <div class="quick"><button class="btn sm" data-act="export-json">${ICON.down}JSON</button><button class="btn sm" data-act="export-csv">${ICON.down}CSV</button></div></div>
  <div class="grid g-hero">
    <div class="card score-card" style="--glowc:${col}33">
      ${ring(run.score)}
      <span class="grade" style="color:${col};border-color:${col}55;background:${col}18">Grade ${g} · ${label}</span>
      <div class="delta">${diff == null ? 'First audit of this site' : `<b class="${diff >= 0 ? 'up' : 'down'}">${diff >= 0 ? '▲' : '▼'} ${Math.abs(diff)} pts</b> since previous run`}</div>
      <div class="score-meta">${run.pagesCrawled} of ${run.pagesDiscovered} pages crawled</div>
    </div>
    <div class="grid">
      <div class="grid g-4">
        <div class="card kpi"><div class="ic" style="background:rgba(124,92,255,.16);color:#a18bff">${ICON.pages}</div><div class="v">${run.pagesCrawled}</div><div class="l">Pages crawled</div><div class="s">${run.pagesDiscovered} discovered</div></div>
        <div class="card kpi"><div class="ic" style="background:rgba(248,113,113,.14);color:#f87171">${ICON.alert}</div><div class="v">${c.CRITICAL}</div><div class="l">Critical issues</div><div class="s">${c.WARNING} warnings</div></div>
        <div class="card kpi"><div class="ic" style="background:rgba(34,211,238,.14);color:#22d3ee">${ICON.bolt}</div><div class="v">${s.responseTimeMs}<small style="font-size:14px;color:var(--muted)">ms</small></div><div class="l">Homepage response</div><div class="s">${s.pageSpeed ? `PageSpeed ${s.pageSpeed.performanceScore}/100` : 'PageSpeed not run'}</div></div>
        <div class="card kpi"><div class="ic" style="background:rgba(251,191,36,.14);color:#fbbf24">${ICON.flag}</div><div class="v">${run.issuesCount}</div><div class="l">Total findings</div><div class="s">${s.pagesBlockedByRobots ?? 0} blocked by robots.txt</div></div>
      </div>
      <div class="card"><h3>Site health</h3><div class="health">
        ${check(s.sslActive, 'HTTPS', s.sslActive ? 'Reachable over TLS' : 'Not reachable')}
        ${check(s.hasRobotsTxt, 'robots.txt', s.hasRobotsTxt ? 'Found' : 'Missing')}
        ${check(s.hasSitemap, 'sitemap.xml', s.hasSitemap ? 'Found' : 'Missing')}
        ${check(s.hasLlmsTxt, 'llms.txt', s.hasLlmsTxt ? 'AI-ready' : 'Missing')}
        ${check(s.pageSpeed ? s.pageSpeed.performanceScore >= 50 : null, 'PageSpeed', s.pageSpeed ? `${s.pageSpeed.performanceScore}/100` : 'Not measured')}
      </div></div>
    </div>
  </div>
  <div class="grid g-2" style="margin-top:16px">
    <div class="card"><h3>Top issues <small>grouped by rule</small></h3>
      <div class="top-issues">${top.length ? top.map((t) => `<div class="issue"><span class="sev ${t.severity}">${t.severity}</span><div class="tt"><strong>${esc(human(t.ruleId))}</strong><span>${esc(CATS[t.category] ?? t.category)}</span></div><span class="count">${t.count}</span><button class="btn sm ghost" data-rule="${esc(t.ruleId)}">View</button></div>`).join('') : '<p class="foot-note">No findings. Nothing to fix.</p>'}</div></div>
    <div class="card"><h3>Severity</h3>
      <div class="sevbar">${SEV_ORDER.map((k) => `<i style="width:${(c[k] / total) * 100}%;background:${SEV_COLOR[k]}"></i>`).join('')}</div>
      <div class="legend">${SEV_ORDER.map((k) => `<div><i style="background:${SEV_COLOR[k]}"></i>${k[0] + k.slice(1).toLowerCase()}<b>${c[k]}</b></div>`).join('')}</div>
      <h3 style="margin-top:26px">By category</h3>
      ${byCat.map(([k, n]) => `<div class="cat"><span>${CATS[k]}</span><div class="t"><i style="width:${(n / maxCat) * 100}%"></i></div><b>${n}</b></div>`).join('')}
    </div>
  </div>
  <div class="card trend" style="margin-top:16px"><h3>Score history <small>${state.runs.length} run${state.runs.length === 1 ? '' : 's'}</small></h3>${trendSvg(state.runs)}</div>`;
  requestAnimationFrame(() => $$('.ring .bar', el).forEach((b) => { b.style.strokeDashoffset = b.dataset.target; }));
}

function filteredFindings() {
  const { sev, cat, q } = state.filters;
  const needle = q.trim().toLowerCase();
  return (state.run?.findings ?? []).filter((f) => (sev === 'ALL' || f.severity === sev) && (cat === 'ALL' || f.category === cat)
    && (!needle || `${f.title} ${f.ruleId} ${f.url ?? ''} ${f.message}`.toLowerCase().includes(needle)));
}

function renderFindingRows() {
  const all = filteredFindings();
  const shown = all.slice(0, 500);
  $('#fBody').innerHTML = shown.map((f) => `<tr data-id="${esc(f.id)}"><td><span class="sev ${f.severity}">${f.severity}</span></td>
    <td class="title">${esc(f.title)}<div style="margin-top:4px"><span class="tag">${esc(f.ruleId)}</span></div></td>
    <td>${esc(CATS[f.category] ?? f.category)}</td><td class="url" title="${esc(f.url ?? '')}">${esc(f.url ?? 'site-wide')}</td></tr>`).join('')
    || '<tr><td colspan="4" style="text-align:center;color:var(--muted);padding:40px">No findings match these filters.</td></tr>';
  $('#fCount').textContent = `${all.length} finding${all.length === 1 ? '' : 's'}${all.length > shown.length ? ` · showing first ${shown.length}` : ''}`;
}

function renderFindings() {
  const el = $('#view-findings');
  if (!state.run) { el.innerHTML = emptyState('No findings yet', 'Run an audit to see prioritised findings with fix recommendations.'); return; }
  const { sev, cat, q } = state.filters;
  el.innerHTML = `<div class="page-head"><div><h1>Findings</h1><p id="fCount"></p></div></div>
  <div class="toolbar">
    <div class="chips">${['ALL', ...SEV_ORDER].map((k) => `<button class="chip ${sev === k ? 'on' : ''}" data-sev="${k}">${k === 'ALL' ? 'All' : k[0] + k.slice(1).toLowerCase()}</button>`).join('')}</div>
    <label class="field select"><span>Category</span><select id="fCat"><option value="ALL">All</option>${Object.entries(CATS).map(([k, v]) => `<option value="${k}" ${cat === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label class="field search"><svg class="s" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.500-3.500"/></svg><input id="fSearch" type="search" placeholder="Search rule, URL or text" value="${esc(q)}"></label>
  </div>
  <div class="table-wrap"><table><thead><tr><th>Severity</th><th>Finding</th><th>Category</th><th>Page</th></tr></thead><tbody id="fBody"></tbody></table></div>`;
  renderFindingRows();
}

function renderFixes() {
  const el = $('#view-fixes');
  if (!state.run) { el.innerHTML = emptyState('No fixes yet', 'Ready-to-paste robots.txt, llms.txt and JSON-LD are generated for what your site is missing.'); return; }
  const fixes = state.run.summary.generatedFixes ?? {};
  const tabs = [['robotsTxt', 'robots.txt'], ['llmsTxt', 'llms.txt'], ['jsonLd', 'JSON-LD']];
  const body = fixes[state.fixTab];
  const name = tabs.find((t) => t[0] === state.fixTab)[1];
  el.innerHTML = `<div class="page-head"><div><h1>Generated fixes</h1><p>Starter files for ${esc(state.run.domain)}. Review before publishing.</p></div></div>
  <div class="tabs">${tabs.map(([k, l]) => `<button class="${state.fixTab === k ? 'on' : ''}" data-fix="${k}">${l}${fixes[k] ? '' : ' ✓'}</button>`).join('')}</div>
  ${body ? `<div class="code"><div class="code-bar"><span>${name}</span><span><button class="btn sm ghost" data-act="copy-fix">${ICON.copy}Copy</button> <button class="btn sm ghost" data-act="download-fix">${ICON.down}Download</button></span></div><pre>${esc(body)}</pre></div>`
    : `<div class="empty"><div class="art">${ICON.check}</div><h2>Nothing to generate</h2><p>${esc(name)} is already in place for this site.</p></div>`}`;
}

function renderHistory() {
  const el = $('#view-history');
  if (!state.runs.length) { el.innerHTML = emptyState('No runs yet', 'Every audit is saved as a JSON file in the local store.'); return; }
  el.innerHTML = `<div class="page-head"><div><h1>Run history</h1><p>${state.runs.length} saved run${state.runs.length === 1 ? '' : 's'} for ${esc(state.domain)}</p></div></div>
  <div class="table-wrap"><table><thead><tr><th>Run</th><th>Date</th><th class="num">Score</th><th class="num">Pages</th><th class="num">Findings</th><th></th></tr></thead><tbody>
  ${state.runs.map((r, i) => {
    const older = state.runs[i + 1];
    const d = older ? r.score - older.score : null;
    return `<tr data-run="${esc(r.id)}"><td><span class="tag">${esc(r.id)}</span></td><td>${esc(when(r.startedAt))}</td>
      <td class="num"><b style="color:${scoreColor(r.score)}">${r.score}</b> ${d == null ? '' : `<small style="color:${d >= 0 ? 'var(--ok)' : 'var(--crit)'}">${d >= 0 ? '+' : ''}${d}</small>`}</td>
      <td class="num">${r.pagesCrawled}</td><td class="num">${r.issuesCount}</td>
      <td style="text-align:right">${state.run?.id === r.id ? '<span class="tag">viewing</span>' : '<button class="btn sm">Open</button>'}</td></tr>`;
  }).join('')}</tbody></table></div>`;
}

function renderConsole() {
  const el = $('#view-console');
  const d = state.domain ?? 'example.com';
  const chips = [`run --domain ${d} --max-pages 25`, 'list', 'show --fixes', 'findings --severity critical', 'findings --category indexing --top 10', '--help'];
  el.innerHTML = `<div class="page-head"><div><h1>CLI console</h1><p>Runs the real <span class="tag">brand-audit</span> commands. <span class="tag">--domain</span> is added from the selected site when omitted.</p></div></div>
  <div class="toolbar"><div class="chips">${chips.map((c) => `<button class="chip" data-cmd="${esc(c)}">${esc(c)}</button>`).join('')}</div></div>
  <div class="term"><div class="term-bar"><i style="background:#ff5f57"></i><i style="background:#febc2e"></i><i style="background:#28c840"></i><span>brand-audit — ${esc(state.domain ?? 'no site selected')}</span></div>
  <div class="term-out" id="termOut"></div>
  <form class="term-in" id="termForm" autocomplete="off"><span>$ brand-audit</span><input id="termInput" spellcheck="false" placeholder="run --domain example.com" aria-label="Command"></form></div>`;
  drawConsole();
}

function drawConsole() {
  const out = $('#termOut');
  if (!out) return;
  if (!state.consoleLines.length) state.consoleLines.push({ k: 'log', t: 'Type a command or click a suggestion above. Try: list' });
  out.innerHTML = state.consoleLines.map((l) => (l.k === 'cmd' ? `<div class="cmd"><b>$</b> brand-audit ${esc(l.t)}</div>` : `<div class="${l.k}">${esc(l.t) || '&nbsp;'}</div>`)).join('');
  out.scrollTop = out.scrollHeight;
}

function renderAll() {
  renderOverview(); renderFindings(); renderFixes(); renderHistory(); renderConsole();
}

function setView(view) {
  state.view = view;
  $$('.view').forEach((v) => { v.hidden = v.id !== `view-${view}`; });
  $$('#nav button').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  $('#sidebar').classList.remove('open');
  if (view === 'console') $('#termInput')?.focus();
}

/* ---------- drawer ---------- */

function openDrawer(f) {
  $('#drawer').innerHTML = `<div class="drawer-top"><span class="sev ${f.severity}">${f.severity}</span><button class="icon-btn" data-act="close-drawer" aria-label="Close">${ICON.x}</button></div>
  <h2>${esc(f.title)}</h2><div><span class="tag">${esc(f.ruleId)}</span> <span class="tag">${esc(CATS[f.category] ?? f.category)}</span> <span class="tag">${esc(f.id)}</span></div>
  <div class="sec"><h4>What we found</h4><p>${esc(f.message)}</p></div>
  <div class="sec"><h4>How to fix it</h4><div class="reco">${esc(f.recommendation)}</div></div>
  ${f.url ? `<div class="sec"><h4>Affected URL</h4><div class="urlbox">${esc(f.url)}</div></div>` : ''}`;
  $('#drawer').hidden = false; $('#backdrop').hidden = false;
}
const closeDrawer = () => { $('#drawer').hidden = true; $('#backdrop').hidden = true; };

/* ---------- jobs ---------- */

async function pollJob(id, onLines) {
  let since = 0;
  for (;;) {
    const j = await api(`/api/jobs/${id}?since=${since}`);
    since = j.next;
    if (j.lines.length) onLines(j.lines);
    if (j.status !== 'running') return j;
    await new Promise((r) => setTimeout(r, 600));
  }
}

async function runAudit() {
  if (state.running) return;
  const domain = cleanDomain($('#domainInput').value);
  if (!domain) { toast('Enter a domain first', 'err'); $('#domainInput').focus(); return; }
  state.running = true;
  $('#runBtn').disabled = true;
  const overlay = $('#runOverlay');
  const log = $('#runLog');
  const spinner = $('.spinner', overlay);
  spinner.className = 'spinner';
  log.textContent = '';
  $('#runTitle').textContent = `Auditing ${domain}`;
  $('#runSub').textContent = 'Crawling pages, checking robots.txt and sitemap';
  overlay.hidden = false;
  const steps = $$('#runSteps li');
  const started = Date.now();
  const tick = setInterval(() => {
    const sec = Math.floor((Date.now() - started) / 1000);
    $('#runTimer').textContent = `${sec}s`;
    const at = Math.min(steps.length - 1, Math.floor(sec / 4));
    steps.forEach((s, i) => { s.className = i < at ? 'done' : i === at ? 'on' : ''; });
  }, 500);
  try {
    const args = ['run', '--domain', domain, '--max-pages', $('#maxPages').value];
    if ($('#pagespeed').checked) args.push('--pagespeed');
    const job = await post('/api/jobs', { args });
    const done = await pollJob(job.id, (lines) => { log.textContent += `${lines.map((l) => l.text).join('\n')}\n`; log.scrollTop = log.scrollHeight; });
    if (done.status === 'error') throw new Error('audit failed, see log');
    steps.forEach((s) => { s.className = 'done'; });
    spinner.classList.add('done');
    $('#runTitle').textContent = 'Audit complete';
    await loadDomains();
    await selectDomain(done.domain ?? domain, done.runId ?? 'latest');
    setView('overview');
    setTimeout(() => { overlay.hidden = true; }, 700);
  } catch (e) {
    spinner.classList.add('fail');
    $('#runTitle').textContent = 'Audit failed';
    $('#runSub').textContent = e.message;
    toast(e.message, 'err');
    setTimeout(() => { overlay.hidden = true; }, 3500);
  } finally {
    clearInterval(tick);
    state.running = false;
    $('#runBtn').disabled = false;
  }
}

async function runConsole(line) {
  if (state.consoleBusy || !line.trim()) return;
  state.consoleHistory.unshift(line);
  let text = line.trim();
  const needsDomain = state.domain && !/--domain\b/.test(text) && !/(^|\s)(-h|--help|help)(\s|$)/.test(text);
  if (needsDomain) text += ` --domain ${state.domain}`;
  state.consoleLines.push({ k: 'cmd', t: text });
  state.consoleBusy = true;
  drawConsole();
  try {
    const job = await post('/api/jobs', { line: text });
    const done = await pollJob(job.id, (lines) => {
      for (const l of lines) state.consoleLines.push({ k: l.stream === 'out' ? 'out' : l.stream === 'err' ? 'err' : 'log', t: l.text });
      drawConsole();
    });
    if (done.runId) { await loadDomains(); await selectDomain(done.domain, done.runId); setView('console'); }
  } catch (e) {
    state.consoleLines.push({ k: 'err', t: `Error: ${e.message}` });
  } finally {
    state.consoleBusy = false;
    drawConsole();
  }
}

/* ---------- export ---------- */

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const csvCell = (v) => { const s = String(v ?? ''); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/* ---------- events ---------- */

document.addEventListener('click', async (e) => {
  const t = e.target.closest('button, tr[data-id], tr[data-run], [data-go]');
  if (!t) return;
  if (t.dataset.view) return setView(t.dataset.view);
  if (t.dataset.go) return setView(t.dataset.go);
  if (t.dataset.domain) { await selectDomain(t.dataset.domain); return setView('overview'); }
  if (t.dataset.sev) { state.filters.sev = t.dataset.sev; return renderFindings(); }
  if (t.dataset.rule) { state.filters = { sev: 'ALL', cat: 'ALL', q: t.dataset.rule }; renderFindings(); return setView('findings'); }
  if (t.dataset.fix) { state.fixTab = t.dataset.fix; return renderFixes(); }
  if (t.dataset.cmd) { const i = $('#termInput'); i.value = t.dataset.cmd; return i.focus(); }
  if (t.matches('tr[data-id]')) return openDrawer(state.run.findings.find((f) => f.id === t.dataset.id));
  if (t.matches('tr[data-run]')) { await selectDomain(state.domain, t.dataset.run); return setView('overview'); }
  switch (t.dataset.act) {
    case 'close-drawer': return closeDrawer();
    case 'focus-domain': return $('#domainInput').focus();
    case 'copy-fix': await navigator.clipboard.writeText(state.run.summary.generatedFixes[state.fixTab]); return toast('Copied to clipboard', 'ok');
    case 'download-fix': {
      const names = { robotsTxt: 'robots.txt', llmsTxt: 'llms.txt', jsonLd: 'schema.jsonld' };
      return download(names[state.fixTab], state.run.summary.generatedFixes[state.fixTab], 'text/plain');
    }
    case 'export-json': return download(`${state.run.id}.json`, JSON.stringify(state.run, null, 2), 'application/json');
    case 'export-csv': {
      const rows = [['id', 'severity', 'category', 'ruleId', 'url', 'title', 'message', 'recommendation'],
        ...state.run.findings.map((f) => [f.id, f.severity, f.category, f.ruleId, f.url, f.title, f.message, f.recommendation])];
      return download(`${state.run.id}.csv`, `${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`, 'text/csv');
    }
    default:
  }
});

$('#backdrop').addEventListener('click', closeDrawer);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });
$('#runForm').addEventListener('submit', (e) => { e.preventDefault(); runAudit(); });
$('#menuBtn').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
$('#themeBtn').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  localStorage.setItem('theme', next);
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'fSearch') { state.filters.q = e.target.value; renderFindingRows(); }
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'fCat') { state.filters.cat = e.target.value; renderFindingRows(); }
});
document.addEventListener('submit', (e) => {
  if (e.target.id !== 'termForm') return;
  e.preventDefault();
  const input = $('#termInput');
  const line = input.value;
  input.value = '';
  runConsole(line);
});
let histIdx = -1;
document.addEventListener('keydown', (e) => {
  if (e.target.id !== 'termInput' || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
  e.preventDefault();
  histIdx = Math.max(-1, Math.min(state.consoleHistory.length - 1, histIdx + (e.key === 'ArrowUp' ? 1 : -1)));
  e.target.value = histIdx < 0 ? '' : state.consoleHistory[histIdx];
});

/* ---------- boot ---------- */

(async function boot() {
  const saved = localStorage.getItem('theme');
  if (saved) document.documentElement.dataset.theme = saved;
  try {
    const health = await api('/api/health');
    $('#storePath').textContent = health.dir;
    $('#storePath').title = health.dir;
    await loadDomains();
    const first = state.domains.slice().sort((a, b) => (b.latest?.startedAt ?? '').localeCompare(a.latest?.startedAt ?? ''))[0];
    await selectDomain(first?.domain ?? null);
  } catch (e) {
    toast(e.message, 'err');
    renderAll();
  }
  setView('overview');
})();
