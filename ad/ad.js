/* Loaf ad — deterministic frame renderer. 60fps, 144bpm => 1 beat = 25f, 1 bar = 100f. */
const FPS = 60, BEAT = 25, BAR = 100, TOTAL = 2800;
const $ = (s, p = document) => p.querySelector(s);
const h = (tag, cls, html, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; if (parent) parent.appendChild(e); return e; };
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const P = (f, a, b) => clamp((f - a) / (b - a));
const lerp = (a, b, t) => a + (b - a) * t;
const frac = x => x - Math.floor(x);
const ease = {
  lin: t => t,
  oc: t => 1 - Math.pow(1 - t, 3),
  oq: t => 1 - Math.pow(1 - t, 4),
  ox: t => t >= 1 ? 1 : 1 - Math.pow(2, -10 * t),
  ic: t => t * t * t,
  ioc: t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
  ioq: t => t < .5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2,
  ob: t => { const s = 1.70158; return 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2); },
};
function tf(el, o = {}) {
  const { x = 0, y = 0, s = 1, sx, sy, r = 0, o: op = 1, b = 0, sk = 0 } = o;
  el.style.transform = `translate(${x}px,${y}px) rotate(${r}deg) skewX(${sk}deg) scale(${sx ?? s},${sy ?? s})`;
  el.style.opacity = op;
  el.style.filter = b > 0.05 ? `blur(${b.toFixed(2)}px)` : 'none';
}
const typed = (str, f, start, cps = 30) => str.slice(0, clamp(Math.floor((f - start) * cps / 60), 0, str.length));
// human-ish keystroke times that finish exactly at start+span
function keytimes(n, start, span, seed = 1) {
  const d = []; let sum = 0;
  for (let i = 0; i < n; i++) { const v = 1 + 1.6 * frac(Math.sin((i + seed) * 78.233) * 43758.5453); d.push(v); sum += v; }
  let t = start; const out = [];
  for (let i = 0; i < n; i++) { out.push(t); t += d[i] * span / sum; }
  return out;
}
const typedKeys = (str, f, kt) => { let n = 0; while (n < kt.length && f >= kt[n]) n++; return str.slice(0, n); };
const caretOn = f => (f % BEAT) < 13;
const pulse = (f, k = 7) => Math.exp(-(f % BEAT) / k);
function shake(f, f0, amp, dur = 16) {
  const p = (f - f0) / dur; if (p < 0 || p > 1) return [0, 0];
  const a = amp * Math.pow(1 - p, 2); return [Math.sin(f * 2.7) * a, Math.cos(f * 3.3) * a];
}

const stage = $('#stage'), world = $('#world');

/* ───────── code wall background ───────── */
(function buildWall() {
  const snip = [
    'import express from "express";', 'import { z } from "zod";', 'export async function handler(req, res) {',
    '  const body = schema.parse(req.body);', '  const user = await db.users.find(body.id);', '  if (!user) return res.status(404).end();',
    '  const token = sign({ sub: user.id }, process.env.SECRET);', '  res.json({ ok: true, token });', '}', '',
    'const limiter = rateLimit({ windowMs: 60_000, max: 100 });', 'app.use("/api", limiter, router);',
    '// retry with exponential backoff', 'for (let i = 0; i < 5; i++) {', '  try { return await fetch(url, opts); }',
    '  catch (e) { await sleep(2 ** i * 100); }', '}', 'export const config = { runtime: "nodejs" };',
    'function parse(input: string): Token[] {', '  return input.split(/\\s+/).map(classify);', '}', '',
    'test("blocks the 101st request", async () => {', '  for (let i = 0; i < 100; i++) await get("/api");', '  expect((await get("/api")).status).toBe(429);', '});',
    'const cache = new Map<string, Entry>();', 'await pipeline(read, transform, write);', 'return { status: "ok", uptime: process.uptime() };',
    'router.get("/health", (_, res) => res.json({ up: true }));', 'import { loaf } from "@fasfas/loaf";', '// TODO: wire up the queue',
  ];
  const col = () => { let out = []; for (let i = 0; i < 130; i++) out.push(snip[Math.floor(frac(Math.sin((i + 1) * 12.9898 + out.length) * 43758.5453) * snip.length)]); return out; };
  const color = l => l.replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/(\/\/.*)$/, '<span class="c">$1</span>')
    .replace(/("[^"]*")/g, '<span class="s">$1</span>')
    .replace(/\b(import|from|export|const|let|return|async|await|function|if|for|try|catch|new|test|expect)\b/g, '<span class="k">$1</span>');
  const plane = $('#wall .plane');
  for (let c = 0; c < 6; c++) { const pre = h('pre', '', null, plane); pre.innerHTML = col().map(color).join('\n'); }
})();

/* ───────── terminal component ───────── */
const SPIN = ['✻', '✢', '·', '✶'], VERBS = ['Summoning', 'Stirring', 'Digging', 'Polishing', 'Tinkering'];
const MENU = [['/help', 'show commands and keys'], ['/model', 'show or switch the model'], ['/models', 'list models'],
  ['/undo', "revert the last turn's file changes and messages"], ['/rewind', 'pick a message to go back to'],
  ['/compact', 'summarize older context now'], ['/disablecompact', 'turn off auto-compaction (saved)'], ['/enablecompact', 'turn auto-compaction back on (saved)']];
function makeTerm(parent, o, spec) {
  const root = h('div', 'win', null, parent);
  Object.assign(root.style, { left: o.left + 'px', top: o.top + 'px', width: o.w + 'px', height: o.h + 'px', fontSize: o.fs + 'px' });
  if (o.flat) { root.style.borderRadius = '0'; root.style.boxShadow = 'none'; root.style.border = 'none'; }
  root.innerHTML = `<div class="bar"><i></i><i></i><i></i><span>~/demo-api  —  loaf</span></div><div class="tbody"><div class="log"></div><div class="dock"><div class="spin"></div><div class="pbox"><span class="pg">❯</span><span class="ptxt"></span><span class="pph"></span><span class="pcar"></span></div><div class="menu"></div><div class="foot"></div></div></div>`;
  const q = s => root.querySelector(s);
  const T = { root, spec, lines: [], log: q('.log'), spin: q('.spin'), pbox: q('.pbox'), ptxt: q('.ptxt'), pph: q('.pph'), pcar: q('.pcar'), menu: q('.menu'), foot: q('.foot'), key: '' };
  spec.forEach(L => T.lines.push(h('div', 'ln ' + (L.cls || ''), L.html, T.log)));
  return T;
}
function drawTerm(T, S) {
  T.spec.forEach((L, i) => { const p = P(S.t ?? 9999, L.t, L.t + 6), el = T.lines[i]; el.style.opacity = p; el.style.transform = `translateY(${(1 - ease.oc(p)) * 9}px)`; });
  if (S.spin) { const t = S.spin; T.spin.innerHTML = `${SPIN[Math.floor(t / 6) % 4]} ${VERBS[Math.floor(t / 70) % 5]}<span class="meta">· ${(t / 60).toFixed(1)}s · esc stop</span>`; } else T.spin.innerHTML = '';
  T.ptxt.textContent = S.typed || '';
  T.pph.textContent = S.typed ? '' : (S.ph || '');
  T.pcar.style.visibility = S.caret ? 'visible' : 'hidden';
  const mk = S.menu ? S.menu.sel + '|' + S.menu.items.map(i => i[0]).join() : '';
  if (mk !== T.key) {
    T.key = mk;
    T.menu.innerHTML = S.menu ? S.menu.items.map((m, i) => `<div class="mi ${i === S.menu.sel ? 'sel' : ''}"><span class="mc">${i === S.menu.sel ? '❯' : ''}</span><span class="mn">${m[0]}</span><span class="md">${m[1]}</span></div>`).join('') : '';
  }
  T.foot.innerHTML = `<span class="ctx">ctx ${S.ctx ?? 0}%</span>  ~/demo-api · <span style="color:${S.mflash ? '#a8d2e2' : '#6c7e8a'}">${S.model || 'glm-5.3-flash'}</span>`;
  T.pbox.style.setProperty('--gp', ((S.gf ?? 0) * 0.55 % 100).toFixed(2) + '%');
}
const PH = 'Try "fix the failing test" or / for commands';
const RUN = [
  { t: 0, cls: 'user', html: '<span class="gt">›</span> add rate limiting to the API and write tests' },
  { t: 25, cls: 'tool', html: '<span class="dot">●</span> <b>Read</b> <span class="arg">server.js</span>' },
  { t: 37, cls: 'tool', html: '<span class="dot">●</span> <b>Read</b> <span class="arg">routes/api.js</span>' },
  { t: 62, cls: 'tool', html: '<span class="dot">●</span> <b>Edit</b> <span class="arg">server.js</span>  <span class="add">+3</span> <span class="del">−1</span>' },
  { t: 70, cls: 'dl a', html: '<span class="n"> 1</span>+ import rateLimit from "express-rate-limit";' },
  { t: 76, cls: 'dl a', html: '<span class="n"> 4</span>+ const limiter = rateLimit({ windowMs: 60_000, max: 100 });' },
  { t: 82, cls: 'dl d', html: '<span class="n"> 9</span>- app.use("/api", router);' },
  { t: 88, cls: 'dl a', html: '<span class="n"> 9</span>+ app.use("/api", limiter, router);' },
  { t: 112, cls: 'tool', html: '<span class="dot">●</span> <b>Write</b> <span class="arg">test/rate-limit.test.js</span>  <span class="add">+31</span>' },
  { t: 162, cls: 'tool', html: '<span class="dot">●</span> <b>Run</b> <span class="arg">npm test</span>' },
  { t: 175, cls: 'res', html: '<span class="ok">✓</span> allows 100 requests per minute' },
  { t: 187, cls: 'res', html: '<span class="ok">✓</span> returns 429 on the 101st request' },
  { t: 199, cls: 'res', html: '<span class="ok">✓</span> resets when the window ends' },
  { t: 212, cls: 'res', html: '3 passed · 0 failed' },
  { t: 232, cls: 'fin', html: 'Done. Rate limiting is live on /api, covered by 3 tests.' },
];
const RUN_DONE = 232;

/* ───────── caption column (split layout) ───────── */
function makeCaps(parent, defs) {
  const wrap = h('div', 'abs', null, parent); wrap.style.cssText = 'left:96px;top:0;width:640px;height:1080px';
  const els = defs.map(d => {
    const e = h('div', 'abs', `<div class="kick" style="margin-bottom:26px">${d.k}</div>` +
      d.lines.map((l, i) => `<div class="mask h1" style="font-size:${d.fs || 96}px"><span style="color:${i ? 'var(--ice2)' : '#fff'}">${l}</span></div>`).join(''), wrap);
    e.style.cssText = 'left:0;top:50%;width:640px;transform:translateY(-50%)'; return e;
  });
  return f => defs.forEach((d, i) => {
    const e = els[i], on = f >= d.a && f < d.b; e.style.display = on ? 'block' : 'none'; if (!on) return;
    const pin = P(f, d.a, d.a + 18), pout = P(f, d.b - 7, d.b);
    e.querySelector('.kick').style.opacity = ease.oc(pin) * (1 - pout);
    e.querySelectorAll('.mask>span').forEach((s, k) => {
      const p = P(f, d.a + k * 4, d.a + k * 4 + 18); s.style.transform = `translateY(${(1 - ease.ox(p)) * 108 - pout * 60}%)`; s.style.opacity = 1 - pout;
    });
  });
}
const scenes = [];
function scene(a, b, build) { const el = h('div', 'scene', null, world); const s = { a, b, el, on: false }; s.fn = build(el, s); scenes.push(s); return s; }

/* ═════════ A · cold open (bar 0–1) ═════════ */
scene(0, 100, el => {
  const c = h('div', 'center', '<div class="mono" style="font-size:112px;font-weight:500;letter-spacing:-.02em;display:flex;align-items:center;white-space:pre"><span class="ice" id="a_p" style="margin-right:.5em">$</span><span id="a_t"></span><span id="a_c" style="display:inline-block;width:.55em;height:1.0em;background:#a8d2e2;margin-left:.08em"></span></div>', el);
  const tag = h('div', 'abs kick', 'fasfas ai', el); tag.style.cssText += ';left:96px;top:84px;color:#3b4952';
  const kt = [50, 62, 75, 87];
  return (f) => {
    const txt = typedKeys('loaf', f, kt);
    $('#a_t', el).textContent = txt;
    const typing = kt.some(k => f >= k && f < k + 10);
    $('#a_c', el).style.opacity = (typing || caretOn(f)) && f < 100 ? 1 : 0;
    const pp = ease.oc(P(f, 20, 40)); $('#a_p', el).style.opacity = pp;
    tf(c.firstChild, { s: lerp(1, 1.06, f / 100), o: 1 });
    tag.style.opacity = ease.oc(P(f, 6, 30));
  };
});

/* ═════════ B · TUI boot (bar 1) ═════════ */
scene(100, 200, el => {
  const T = makeTerm(el, { left: 110, top: 96, w: 1700, h: 888, fs: 31 }, []);
  return (f, F) => {
    const t = f;
    const p = ease.ox(P(t, 0, 40)), pb = P(t, 0, 16);
    const out = P(t, 82, 100);
    tf(T.root, { s: lerp(1.2, 1, p) * (1 + f * .00045 + out * .05), o: ease.oc(pb) * (1 - out * .0), b: (1 - ease.oc(pb)) * 18 + out * 8 });
    drawTerm(T, { typed: '', ph: PH, caret: caretOn(F), gf: F * 2.2, ctx: 0 });
  };
});

/* ═════════ C · "Stop copy-pasting from chatbots." (bars 2–3) ═════════ */
scene(200, 400, el => {
  const mk = (txt, fs, color) => { const m = h('div', 'mask h1', `<span style="color:${color || '#fff'}">${txt}</span>`, null); m.style.fontSize = fs + 'px'; return m; };
  const box = h('div', 'center', null, el);
  const L1 = h('div', 'row', null, box); L1.style.fontSize = '158px'; L1.style.fontWeight = 800; L1.style.letterSpacing = '-.05em';
  const w = [['Stop', 200], ['copy-pasting', 212]].map(([t, a]) => { const m = h('div', 'mask', `<span>${t}</span>`, L1); m.a = a; return m; });
  const L2 = h('div', 'row', null, box); L2.style.cssText += ';font-size:158px;font-weight:800;letter-spacing:-.05em';
  const w2 = [['from', 250], ['chatbots.', 262]].map(([t, a]) => { const m = h('div', 'mask', `<span>${t}</span>`, L2); m.a = a; return m; });
  const s1 = h('div', 'abs', '', el), s2 = h('div', 'abs', '', el);
  [s1, s2].forEach(s => { s.style.cssText += ';height:12px;background:#a8d2e2;border-radius:6px;transform-origin:0 50%;left:0;width:0' });
  const N1 = h('div', 'center', null, el); const L3 = h('div', 'row', null, N1); L3.style.cssText += ';font-size:158px;font-weight:800;letter-spacing:-.05em';
  const w3 = [['Give&nbsp;it', 325, '#fff'], ['your&nbsp;repo.', 350, '#a8d2e2']].map(([t, a, c]) => { const m = h('div', 'mask', `<span style="color:${c}">${t}</span>`, L3); m.a = a; return m; });
  let rects = null;
  return (_, f) => {
    const rev = (m, f) => { const p = P(f, m.a, m.a + 20); const s = m.firstChild; s.style.transform = `translateY(${(1 - ease.ox(p)) * 112}%)`; s.style.filter = p < 1 ? `blur(${(1 - p) * 10}px)` : 'none'; };
    w.forEach(m => rev(m, f)); w2.forEach(m => rev(m, f)); w3.forEach(m => rev(m, f));
    // strike through
    if (!rects) { const b = box.getBoundingClientRect(); rects = [L1, L2].map(l => { const r = l.getBoundingClientRect(); return { x: r.left, w: r.width, y: r.top + r.height * .56 }; }); }
    [[s1, 0, 300], [s2, 1, 306]].forEach(([s, i, a]) => { const p = ease.oq(P(f, a, a + 14)); s.style.left = rects[i].x + 'px'; s.style.top = rects[i].y + 'px'; s.style.width = rects[i].w * p + 'px'; s.style.opacity = f < 315 ? 1 : 1 - P(f, 315, 322); });
    // old lines die
    const die = ease.ic(P(f, 314, 330));
    box.style.opacity = 1 - die; box.style.transform = `translateY(${-die * 50}px) scale(${1 - die * .05})`; box.style.filter = die > 0 ? `blur(${die * 12}px)` : 'none';
    const [sx, sy] = shake(f, 300, 6, 10); el.style.transform = `translate(${sx}px,${sy}px)`;
  };
});

/* ═════════ C2 · brand reveal (bars 4–5) ═════════ */
scene(400, 600, el => {
  const box = h('div', 'center', null, el);
  const lock = h('div', '', null, box); lock.style.cssText = 'display:flex;align-items:center;gap:56px';
  const wm = h('div', 'mask h1', '<span>loaf</span>', lock); wm.style.fontSize = '400px'; wm.style.letterSpacing = '-.06em';
  const sub = h('div', '', 'The AI coding agent for your terminal.', box); sub.style.cssText = 'font-size:52px;font-weight:500;letter-spacing:-.02em;color:#9fb1ba;margin-top:34px;text-align:center';
  const by = h('div', 'pill', '<span style="width:12px;height:12px;border-radius:50%;background:#6ec896"></span>by FasFas AI', box); by.style.marginTop = '44px'; by.style.fontSize = '32px';
  return (f) => {
    const t = f;
        const pw = P(t, 0, 30); wm.firstChild.style.transform = `translateY(${(1 - ease.ox(pw)) * 112}%)`; wm.style.opacity = 1; wm.firstChild.style.filter = pw < 1 ? `blur(${(1 - pw) * 12}px)` : 'none';
    const ps = ease.oc(P(t, 50, 76)); tf(sub, { y: (1 - ps) * 26, o: ps });
    const pb = ease.oc(P(t, 75, 100)); tf(by, { y: (1 - pb) * 20, o: pb });
    // hyper-zoom exit
    const z = ease.ic(P(t, 168, 198)); const s = lerp(1, 2.8, z);
    box.style.transform = `scale(${s * (1 + .012 * pulse(f))})`; box.style.opacity = 1 - P(t, 182, 198); box.style.filter = z > 0 ? `blur(${z * 26}px)` : 'none';
  };
});

/* ═════════ D · the demo (bars 6–9) ═════════ */
const DT = { x: 700, y: 80, w: 1160, h: 920 };
const PROMPT_D = 'add rate limiting to the API and write tests';
scene(600, 1000, el => {
  const T = makeTerm(el, { left: DT.x, top: DT.y, w: DT.w, h: DT.h, fs: 22 }, RUN);
  const kt = keytimes(PROMPT_D.length, 604, 90, 3);
  const caps = makeCaps(el, [
    { a: 712, b: 775, k: '02 · it reads', lines: ['It reads', 'your code.'] },
    { a: 775, b: 825, k: '03 · it edits', lines: ['It edits', 'your files.'] },
    { a: 825, b: 925, k: '04 · it tests', lines: ['It writes &', 'runs tests.'] },
    { a: 925, b: 1000, k: '05 · you', lines: ['You ship.'], fs: 120 },
  ]);
  const kick = h('div', 'abs kick', '01 · describe it', el); kick.style.cssText += ';left:96px;top:84px';
  const bigTag = h('div', 'abs', '', el);
  const KZ = { s: 1.7, x: -320, y: -300 };
  return (f, F) => {
    const R = 700, t = F - R;
    const pz = ease.oq(P(F, 700, 742));
    const cam = { s: lerp(KZ.s, 1, pz), x: lerp(KZ.x, 0, pz), y: lerp(KZ.y, 0, pz) };
    // entrance (cut in blurred, settle)
    const pe = ease.ox(P(F, 600, 624));
    T.root.style.transformOrigin = '50% 100%';
    T.root.style.transform = `translate(${cam.x}px,${cam.y}px) scale(${cam.s * lerp(1.05, 1, pe)})`;
    T.root.style.opacity = ease.oc(P(F, 600, 606));
    kick.style.opacity = (1 - P(F, 696, 704)) * ease.oc(P(F, 604, 620));
    const typedTxt = F < R ? typedKeys(PROMPT_D, F, kt) : '';
    const spinOn = t >= 0 && t < RUN_DONE;
    drawTerm(T, { t, typed: typedTxt, ph: F < R ? '' : 'Type to queue a message…', caret: F < R ? true : false, spin: spinOn ? t : 0, ctx: t < 0 ? 0 : Math.round(lerp(1, 6, P(t, 0, RUN_DONE))), gf: F * 2.2 });
    caps(F);
    const [sx, sy] = shake(F, 700, 10, 14); el.style.transform = `translate(${sx}px,${sy}px)`;
  };
});

/* ═════════ E · slash menu (bars 10–11) ═════════ */
scene(1000, 1200, el => {
  const T = makeTerm(el, { left: DT.x, top: DT.y, w: DT.w, h: DT.h, fs: 22 }, [9, 10, 11, 12, 13, 14].map(i => ({ ...RUN[i], t: 0 })));
  const caps = makeCaps(el, [
    { a: 1000, b: 1050, k: '/undo', lines: ['Undo any', 'turn.'] },
    { a: 1050, b: 1100, k: '/rewind', lines: ['Rewind to', 'any message.'], fs: 88 },
    { a: 1100, b: 1150, k: '/compact', lines: ['Compact', 'the context.'] },
    { a: 1150, b: 1200, k: '/goal', lines: ['Run until', "it's done."] },
  ]);
  return (f, F) => {
    const pe = ease.ox(P(F, 1000, 1020));
    T.root.style.transform = `translate(0px,${(1 - pe) * 40}px) scale(${lerp(1.04, 1, pe)})`;
    let typedTxt = '/', menu, sel = f < 50 ? 3 : f < 100 ? 4 : 5;
    if (F >= 1150) { typedTxt = typed('/goal', F, 1150, 18 * 1); menu = { items: [['/goal', 'keep working until a goal is reached']], sel: 0 }; }
    else menu = { items: MENU, sel };
    if (F >= 1150 && typedTxt.length < 3) menu = { items: MENU.slice(0), sel: 5 };
    drawTerm(T, { t: 9999, typed: typedTxt, ph: '', caret: caretOn(F), menu, ctx: 6, gf: F * 2.2 });
    caps(F);
    const bl = P(F, 1100, 1150) * 0; // reserved
  };
});

/* ═════════ F1 · drop: "Any model. Any repo." (bar 12) ═════════ */
scene(1200, 1300, el => {
  const bg = h('div', 'abs', '', el); bg.style.cssText = 'inset:0;left:0;top:0;width:1920px;height:1080px';
  const box = h('div', 'center', null, el);
  const mkl = (t, a) => { const m = h('div', 'mask h1', `<span>${t}</span>`, box); m.style.fontSize = '400px'; m.a = a; return m; };
  const A = mkl('Any', 0), B = mkl('model.', 12), C = mkl('Any', 50), D = mkl('repo.', 62);
  [A, B, C, D].forEach(m => { m.style.position = 'absolute'; });
  A.style.top = '70px'; B.style.top = '470px'; C.style.top = '70px'; D.style.top = '470px';
  [A, B, C, D].forEach(m => m.style.left = '96px');
  return (f, F) => {
    const t = f; const white = t < 50;
    bg.style.background = white ? '#f3f6f8' : '#07080a';
    const col = white ? '#07080a' : '#f3f6f8';
    [[A, 0, 1], [B, 12, 1], [C, 50, 0], [D, 62, 0]].forEach(([m, a, w]) => {
      const vis = w ? t < 50 : t >= 50; m.style.display = vis ? 'block' : 'none'; if (!vis) return;
      const p = P(t, a, a + 14); const s = m.firstChild; s.style.color = (m === D) ? (white ? '#07080a' : '#a8d2e2') : col;
      s.style.transform = `translateY(${(1 - ease.oq(p)) * 115}%)`; s.style.filter = p < 1 ? `blur(${(1 - p) * 14}px)` : 'none';
    });
    let sh = [0, 0]; for (const k of [0, 12, 50, 62]) { const [x, y] = shake(F, 1200 + k, 14, 12); sh = [sh[0] + x, sh[1] + y]; }
    el.style.transform = `translate(${sh[0]}px,${sh[1]}px)`;
    // tiny sub label
    };
});

/* ═════════ F2 · 19 models marquee (bar 13) ═════════ */
scene(1300, 1400, el => {
  const head = h('div', 'abs', '', el); head.style.cssText = 'left:0;top:80px;width:1920px;text-align:center';
  const big = h('div', 'h1', '<span id="m_n">0</span> models.', head); big.style.fontSize = '290px';
  const sub = h('div', '', 'One API.', head); sub.style.cssText = 'font-size:84px;font-weight:600;letter-spacing:-.035em;color:#a8d2e2;margin-top:10px';
  const rows = [
    ['glm-5.3-flash', 'glm-5.3', 'glm-5.2', 'kimi-k3.1-pro', 'deepseek-v4.1-flash'],
    ['minimax-m3.1-flash', 'qwen-4-35b-a3b', 'stepfun-5', 'mistral-small-3.1-24b', 'gpt-2'],
    ['flux-1-dev', 'qwen-image-2512', 'qwen3-tts-1.7b', 'qwen3-embedding-8b', 'dots-ocr'],
  ];
  const strips = rows.map((r, i) => {
    const s = h('div', 'abs', null, el); s.style.cssText = `left:0;top:${560 + i * 140}px;white-space:nowrap`;
    s.innerHTML = [0, 1, 2].map(() => r.map(n => `<span class="chip"><i></i>${n}</span>`).join('')).join(''); return s;
  });
  return (f, F) => {
    const n = Math.round(19 * ease.oc(P(f, 4, 40)));
    $('#m_n', el).textContent = n;
    const ph = ease.ox(P(f, 0, 16)); head.style.opacity = ph; head.style.transform = `scale(${lerp(1.12, 1, ph)})`;
    sub.style.opacity = ease.oc(P(f, 40, 56)); sub.style.transform = `translateY(${(1 - ease.oc(P(f, 40, 56))) * 24}px)`;
    strips.forEach((s, i) => { const dir = i % 2 ? 1 : -1; const off = (i % 2 ? -1500 : 0); const pe = ease.oc(P(f, 0 + i * 3, 24 + i * 3)); s.style.transform = `translateX(${off + dir * f * (22 + i * 5)}px)`; s.style.opacity = pe; });
    const [sx, sy] = shake(F, 1300, 12, 12); el.style.transform = `translate(${sx}px,${sy}px)`;
  };
});

/* ═════════ F3 · switch model (bar 14) ═════════ */
scene(1400, 1500, el => {
  const T = makeTerm(el, { left: DT.x, top: DT.y, w: DT.w, h: DT.h, fs: 22 }, [
    ...[9, 10, 11, 12, 13, 14].map(i => ({ ...RUN[i], t: 0 })),
    { t: 52, cls: 'user', html: '<span class="gt">›</span> /model kimi-k3.1-pro' },
    { t: 56, cls: 'res', html: '<span class="ok">✓</span> now using <b style="color:#f1f5f7">kimi-k3.1-pro</b>  ·  session kept' },
  ]);
  const cmd = '/model kimi-k3.1-pro', kt = keytimes(cmd.length, 1410, 38, 9);
  const caps = makeCaps(el, [
    { a: 1400, b: 1450, k: '/model', lines: ['Switch', 'mid-session.'] },
    { a: 1450, b: 1500, k: 'same context', lines: ['Same chat.', 'Any model.'] },
  ]);
  return (f, F) => {
    const pe = ease.ox(P(F, 1400, 1420));
    T.root.style.transform = `translate(${(1 - pe) * 60}px,0px) scale(${lerp(.97, 1, pe)})`;
    const sent = f >= 52;
    drawTerm(T, { t: f, typed: sent ? '' : typedKeys(cmd, F, kt), ph: sent ? 'Type to queue a message…' : '', caret: !sent, model: sent ? 'kimi-k3.1-pro' : 'glm-5.3-flash', mflash: sent && f < 70, ctx: 6, gf: F * 2.2 });
    caps(F);
    const [sx, sy] = shake(F, 1452, 8, 10); el.style.transform = `translate(${sx}px,${sy}px)`;
  };
});

/* ═════════ F4 · command slams (bars 15–16) ═════════ */
const CMDS = [
  ['/goal', 'keep working until a goal is reached'], ['/resume', 'continue any saved conversation'], ['/mcp', 'plug in your MCP servers'], ['/skills', 'discovers your SKILL.md skills'],
  ['/effort', 'reasoning effort, all the way to ultra'], ['/style', 'generate a custom theme from a prompt'], ['/btw', 'a side question that leaves the chat alone'], ['/bg', 'background shells the agent started'],
];
scene(1500, 1700, el => {
  const items = CMDS.map(([c, d], i) => {
    const e = h('div', 'center', `<div class="mono" style="font-size:${c.length > 6 ? 250 : 300}px;font-weight:600;letter-spacing:-.05em;line-height:1"><span style="color:#79b9d2">/</span>${c.slice(1)}</div><div style="font-size:60px;font-weight:500;letter-spacing:-.02em;color:#9fb1ba;margin-top:36px">${d}</div>`, el); return e;
  });
  const idx = h('div', 'abs mono', '', el); idx.style.cssText = 'right:96px;top:84px;font-size:26px;color:#4a5963;letter-spacing:.12em';
  const bar = h('div', 'abs', '', el); bar.style.cssText = 'left:96px;right:96px;bottom:84px;height:6px;display:flex;gap:10px';
  const segs = CMDS.map(() => h('div', '', '', bar)); segs.forEach(s => s.style.cssText = 'flex:1;background:#151c20;border-radius:3px;overflow:hidden');
  const fills = segs.map(s => h('div', '', '', s)); fills.forEach(s => s.style.cssText = 'height:100%;background:#a8d2e2;width:0');
  return (f, F) => {
    const i = Math.min(7, Math.floor(f / BEAT)), lt = f - i * BEAT;
    items.forEach((e, k) => { e.style.display = k === i ? 'flex' : 'none'; });
    const e = items[i]; const p = ease.oq(P(lt, 0, 9));
    e.style.transform = `scale(${lerp(1.14, 1, p)}) translateX(${(1 - p) * (i % 2 ? 30 : -30)}px)`; e.style.filter = lt < 9 ? `blur(${(1 - p) * 10}px)` : 'none'; e.style.opacity = P(lt, 0, 3);
    e.lastChild.style.opacity = ease.oc(P(lt, 4, 14)); e.lastChild.style.transform = `translateY(${(1 - ease.oc(P(lt, 4, 14))) * 16}px)`;
    idx.textContent = String(i + 1).padStart(2, '0') + ' / 08';
    fills.forEach((fl, k) => fl.style.width = (k < i ? 100 : k === i ? ease.lin(P(lt, 0, BEAT)) * 100 : 0) + '%');
    const [sx, sy] = shake(F, 1500 + i * BEAT, 9, 9); el.style.transform = `translate(${sx}px,${sy}px)`;
  };
});

/* ═════════ F5 · "Bring your own API." (bar 17) ═════════ */
scene(1700, 1800, el => {
  const box = h('div', 'center', null, el);
  const row = h('div', 'row', null, box); row.style.cssText += ';font-size:250px;font-weight:800;letter-spacing:-.055em';
  const ws = [['Bring', 0, '#fff'], ['your', 12, '#fff'], ['own', 25, '#fff']].map(([t, a, c]) => { const m = h('div', 'mask', `<span style="color:${c}">${t}</span>`, row); m.a = a; return m; });
  const row2 = h('div', 'row', null, box); row2.style.cssText += ';font-size:250px;font-weight:800;letter-spacing:-.055em';
  const m2 = h('div', 'mask', '<span style="color:#a8d2e2">API.</span>', row2); m2.a = 50;
  const sub = h('div', 'mono', '--base-url  ·  /api add  ·  any compatible endpoint', box); sub.style.cssText = 'font-size:34px;color:#56656f;margin-top:40px;letter-spacing:.02em';
  return (f, F) => {
    [...ws, m2].forEach(m => { const p = P(f, m.a, m.a + 16); const s = m.firstChild; s.style.transform = `translateY(${(1 - ease.oq(p)) * 115}%)`; s.style.filter = p < 1 ? `blur(${(1 - p) * 12}px)` : 'none'; });
    sub.style.opacity = ease.oc(P(f, 74, 92));
    let sh = [0, 0]; for (const k of [0, 12, 25, 50]) { const [x, y] = shake(F, 1700 + k, 10, 10); sh = [sh[0] + x, sh[1] + y]; }
    el.style.transform = `translate(${sh[0]}px,${sh[1]}px)`;
  };
});

/* ═════════ F6 · plug in FasFas (bars 18–19) ═════════ */
const URL_ = 'https://ai.coffeevps.com/v1', KEY_ = 'fasfas-16f7' + '•'.repeat(18);
scene(1800, 2000, el => {
  const head = h('div', 'abs', '', el); head.style.cssText = 'left:96px;top:150px';
  head.innerHTML = '<div class="kick" style="margin-bottom:24px">setup</div><div class="mask h1" style="font-size:150px"><span>Plug in <span style="color:#a8d2e2">FasFas.</span></span></div>';
  const code = h('div', 'abs mono', '', el); code.style.cssText = 'left:96px;top:480px;right:60px;font-size:60px;line-height:1.6;white-space:pre';
  const k1 = keytimes(('loaf --base-url ' + URL_).length, 1818, 62, 5), k2 = keytimes(('/login ' + KEY_).length, 1908, 42, 7);
  const l1 = 'loaf --base-url ' + URL_, l2 = '/login ' + KEY_;
  const col1 = s => s.replace(/^(loaf)/, '<span style="color:#f1f5f7;font-weight:600">$1</span>').replace(/(--base-url)/, '<span style="color:#a8d2e2">$1</span>').replace(/(https:\/\/[^<\s]+)/, '<span style="color:#f1f5f7;text-decoration:underline;text-decoration-color:#3d98c1;text-underline-offset:10px">$1</span>');
  const col2 = s => s.replace(/^(\/login)/, '<span style="color:#79b9d2">$1</span>').replace(/(fasfas-16f7)/, '<span style="color:#f1f5f7">$1</span>').replace(/(•+)/, '<span style="color:#6c7e8a">$1</span>');
  const ok = h('div', 'abs mono', '<span class="grn">✓</span> key saved  <span style="color:#6c7e8a">·  glm-5.3-flash ready</span>', el); ok.style.cssText = 'left:96px;top:790px;font-size:48px';
  return (f, F) => {
    const hs = el.querySelector('.mask>span'); const p = ease.ox(P(f, 0, 22)); hs.style.transform = `translateY(${(1 - p) * 110}%)`; hs.style.filter = p < 1 ? `blur(${(1 - p) * 10}px)` : 'none';
    el.querySelector('.kick').style.opacity = ease.oc(P(f, 4, 20));
    const a = typedKeys(l1, F, k1), enter1 = F >= 1895;
    const b = typedKeys(l2, F, k2);
    const cur = `<span style="display:inline-block;width:.55em;height:1em;background:#a8d2e2;vertical-align:-.12em;opacity:${(caretOn(F) || (F % 4 < 2 && F < 1905)) ? 1 : 0}"></span>`;
    const line1 = `<span style="color:#79b9d2">$</span> ${col1(a)}${!enter1 ? cur : ''}`;
    const line2 = F >= 1900 ? `\n<span style="color:#f1f5f7;font-weight:700">❯</span> ${col2(b)}${F < 1958 ? cur : ''}` : '';
    code.innerHTML = line1 + line2;
    ok.style.opacity = ease.oc(P(F, 1964, 1976)); ok.style.transform = `translateY(${(1 - ease.oc(P(F, 1964, 1976))) * 14}px)`;
    const z = ease.ic(P(F, 1984, 2000)); el.style.opacity = 1 - z * .0; el.style.transform = `scale(${1 + z * .1})`; el.style.filter = z > 0 ? `blur(${z * 14}px)` : 'none';
  };
});

/* ═════════ F7 · macro montage (bars 20–21) ═════════ */
scene(2000, 2200, el => {
  const T = makeTerm(el, { left: 0, top: 0, w: 1920, h: 1260, fs: 34, flat: true }, RUN);
  T.root.style.transformOrigin = '0 0';
  const kick = h('div', 'abs kick', '', el); kick.style.cssText += ';right:96px;bottom:72px;font-size:28px';
  const ox = () => 0 + T.root.querySelector('.tbody').offsetTop + T.log.offsetTop;
  const box = (a, b) => { let l = 1e9, r = 0, t = 1e9, bt = 0; for (let i = a; i <= b; i++) { const L = T.lines[i]; l = Math.min(l, L.offsetLeft); r = Math.max(r, L.offsetLeft + L.offsetWidth); t = Math.min(t, L.offsetTop); bt = Math.max(bt, L.offsetTop + L.offsetHeight); } return { x: T.log.offsetLeft + (l + r) / 2, y: ox() + (t + bt) / 2 }; };
  const dock = sel => { const E = T.root.querySelector(sel), d = T.root.querySelector('.dock'), tb = T.root.querySelector('.tbody'); return { x: d.offsetLeft + E.offsetLeft + E.offsetWidth / 2, y: tb.offsetTop + d.offsetTop + E.offsetTop + E.offsetHeight / 2 }; };
  const crops = () => ([
    { name: 'prompt', c: () => dock('.pbox'), s: .9, focus: [], dock: 'pbox' },
    { name: 'diff', c: () => box(4, 7), s: 1.3, focus: [3, 4, 5, 6, 7] },
    { name: 'read', c: () => box(1, 2), s: 2.4, focus: [1, 2] },
    { name: 'tests', c: () => box(9, 13), s: 1.7, focus: [9, 10, 11, 12, 13] },
    { name: 'edit', c: () => box(3, 3), s: 2.2, focus: [3] },
    { name: 'done', c: () => box(14, 14), s: 1.45, focus: [14] },
    { name: 'model', c: () => { const d = dock('.foot'); return { x: 430, y: d.y }; }, s: 1.7, focus: [], dock: 'foot' },
    { name: 'loaf', c: () => ({ x: 960, y: 630 }), s: 0.86, focus: 'all', dock: 'all' },
  ]);
  let C = null;
  return (f, F) => {
    if (!C) C = crops();
    const i = Math.min(7, Math.floor(f / BEAT)), lt = f - i * BEAT, cr = C[i], c = cr.c();
    const push = 1 + .06 * ease.oc(P(lt, 0, BEAT));
    const pe = ease.oq(P(lt, 0, 8)); const s = cr.s * push * lerp(1.1, 1, pe);
    T.root.style.transform = `translate(${960 - s * c.x}px,${540 - s * c.y}px) scale(${s})`;
    T.root.style.opacity = P(lt, 0, 2); T.root.style.filter = lt < 8 ? `blur(${(1 - pe) * 12}px)` : 'none';
    drawTerm(T, { t: 9999, typed: '', ph: i === 0 ? 'Type to queue a message…' : '', caret: caretOn(F), spin: 0, ctx: 6, gf: F * 2.2 });
    T.lines.forEach((L, k) => { const on = cr.focus === 'all' || cr.focus.includes(k); L.style.opacity = on ? 1 : .08; });
    T.pbox.style.opacity = (cr.dock === 'pbox' || cr.dock === 'all') ? 1 : .15; T.foot.style.opacity = (cr.dock === 'foot' || cr.dock === 'all') ? 1 : .15;
    kick.textContent = cr.name; kick.style.opacity = ease.oc(P(lt, 2, 10));
    const [sx, sy] = shake(F, 2000 + i * BEAT, 8, 9); el.style.transform = `translate(${sx}px,${sy}px)`;
  };
});

/* ═════════ F8 · "Powered by FasFas API." (bar 22) ═════════ */
scene(2200, 2300, el => {
  const box = h('div', 'center', null, el);
  const r1 = h('div', 'row', null, box); r1.style.cssText += ';font-size:150px;font-weight:700;letter-spacing:-.05em;color:#9fb1ba';
  const a1 = [['Powered', 0], ['by', 12]].map(([t, a]) => { const m = h('div', 'mask', `<span>${t}</span>`, r1); m.a = a; return m; });
  const r2 = h('div', 'row', null, box); r2.style.cssText += ';font-size:300px;font-weight:800;letter-spacing:-.06em;margin-top:-10px';
  const a2 = [['FasFas', 38, '#fff'], ['API.', 52, '#a8d2e2']].map(([t, a, c]) => { const m = h('div', 'mask', `<span style="color:${c}">${t}</span>`, r2); m.a = a; return m; });
  return (f, F) => {
    [...a1, ...a2].forEach(m => { const p = P(f, m.a, m.a + 16); const s = m.firstChild; s.style.transform = `translateY(${(1 - ease.oq(p)) * 115}%)`; s.style.filter = p < 1 ? `blur(${(1 - p) * 12}px)` : 'none'; });
    let sh = [0, 0]; for (const k of [0, 12, 38, 52]) { const [x, y] = shake(F, 2200 + k, 10, 10); sh = [sh[0] + x, sh[1] + y]; }
    const out = ease.ic(P(f, 90, 100));
    el.style.transform = `translate(${sh[0]}px,${sh[1]}px) scale(${1 + out * .06})`; el.style.opacity = 1 - out;
  };
});

/* ═════════ G · FasFas API card (bars 23–24, quiet) ═════════ */
scene(2300, 2500, el => {
  const head = h('div', 'abs', '', el); head.style.cssText = 'left:0;top:104px;width:1920px;text-align:center';
  head.innerHTML = '<div class="kick" style="margin-bottom:22px;letter-spacing:.3em">fasfas api</div><div class="mask h1" style="font-size:132px;display:inline-block"><span>One endpoint. <span style="color:#a8d2e2">19 models.</span></span></div>';
  const card = h('div', 'card', '', el); card.style.cssText += ';left:210px;top:410px;width:1500px;height:380px;display:flex;flex-direction:column;justify-content:center;gap:50px';
  card.innerHTML = '<div><div class="mono dim" style="font-size:24px;letter-spacing:.2em;margin-bottom:12px">BASE URL</div><div class="mono" id="g_u" style="font-size:62px;color:#f1f5f7;white-space:pre"></div></div><div><div class="mono dim" style="font-size:24px;letter-spacing:.2em;margin-bottom:12px">API KEY</div><div class="mono" id="g_k" style="font-size:62px;color:#f1f5f7;white-space:pre"></div></div>';
  const note = h('div', '', 'Keys and access are managed in our <b style="color:#fff;font-weight:700">Discord.</b>', el); note.style.cssText = 'position:absolute;left:0;top:872px;width:1920px;text-align:center;font-size:48px;font-weight:500;letter-spacing:-.02em;color:#8ea0aa';
  const ku = keytimes(URL_.length, 2335, 58, 11), kk = keytimes(KEY_.length, 2405, 44, 13);
  return (f, F) => {
    const hs = head.querySelector('.mask>span'); const p = ease.ox(P(f, 4, 34)); hs.style.transform = `translateY(${(1 - p) * 110}%)`; hs.style.filter = p < 1 ? `blur(${(1 - p) * 10}px)` : 'none';
    head.querySelector('.kick').style.opacity = ease.oc(P(f, 0, 20));
    const pc = ease.ox(P(f, 18, 50)); tf(card, { y: (1 - pc) * 40, o: ease.oc(P(f, 18, 34)), s: lerp(.97, 1, pc) });
    card.style.setProperty('--gp', (F * 1.1 % 100) + '%');
    const cur = on => `<span style="display:inline-block;width:.55em;height:.95em;background:#a8d2e2;vertical-align:-.1em;margin-left:2px;opacity:${on ? 1 : 0}"></span>`;
    const u = typedKeys(URL_, F, ku), k = typedKeys(KEY_, F, kk);
    const uh = u.replace(/^(https:\/\/)(.*)$/, '<span style="color:#6c7e8a">$1</span>$2');
    $('#g_u', el).innerHTML = uh + (F < 2400 ? cur(F >= 2335 && (caretOn(F) || F < 2398)) : '');
    $('#g_k', el).innerHTML = k.replace(/^(fasfas-16f7)(•*)$/, '$1<span style="color:#6c7e8a">$2</span>').replace(/^(fasfas-[0-9a-f]*)$/, '$1') + (F >= 2405 ? cur(caretOn(F) || F < 2452) : '');
    const pn = ease.oc(P(f, 160, 182)); tf(note, { y: (1 - pn) * 16, o: pn });
    note.style.left = '0px';
    note.style.transform = `translateY(${(1 - pn) * 16}px)`;
  };
});

/* ═════════ H · final CTA (bars 25–27) ═════════ */
scene(2500, 2800, el => {
  const top = h('div', 'abs', '', el); top.style.cssText = 'left:0;top:130px;width:1920px;display:flex;justify-content:center;align-items:center;gap:26px';
  top.innerHTML = '<div class="h1" style="font-size:120px;letter-spacing:-.06em;line-height:1">loaf</div><div class="mono dim" style="font-size:26px;margin-left:18px;padding-left:26px;border-left:1px solid #26323a;line-height:1.3">by FasFas AI</div>';
  const box = h('div', 'center', null, el); box.style.top = '90px';
  const r1 = h('div', 'mask', '<span class="kick" style="font-size:34px;letter-spacing:.22em;display:inline-block">Join the Discord · get your api key</span>', box); r1.style.marginBottom = '26px';
  const r2 = h('div', 'mask h1', '<span>discord.gg/<span style="color:#a8d2e2">freeai</span></span>', box); r2.style.fontSize = '200px';
  const ul = h('div', '', '', box); ul.style.cssText = 'height:8px;background:#a8d2e2;border-radius:4px;transform-origin:0 50%;margin-top:16px;width:1560px';
  const r3 = h('div', '', 'Start building with Loaf.', box); r3.style.cssText = 'font-size:68px;font-weight:500;letter-spacing:-.02em;color:#9fb1ba;margin-top:46px';
  const r4 = h('div', 'mono', '<span class="ice2">$</span> loaf', box); r4.style.cssText = 'font-size:40px;color:#56656f;margin-top:30px';
  return (f, F) => {
    const p2 = P(f, 0, 18), s2 = r2.firstChild; s2.style.transform = `translateY(${(1 - ease.oq(p2)) * 110}%)`; s2.style.filter = p2 < 1 ? `blur(${(1 - p2) * 18}px)` : 'none';
    const p1 = ease.ox(P(f, 8, 30)); r1.firstChild.style.transform = `translateY(${(1 - p1) * 110}%)`;
    ul.style.transform = `scaleX(${ease.oq(P(f, 22, 54))})`;
    tf(r3, { y: (1 - ease.oc(P(f, 50, 74))) * 20, o: ease.oc(P(f, 50, 74)) });
    r4.style.opacity = ease.oc(P(f, 80, 100)) * (caretOn(F) ? 1 : .55);
    top.style.opacity = ease.oc(P(f, 4, 24)); top.style.transform = `translateY(${(1 - ease.oc(P(f, 4, 24))) * -20}px)`;
    const k = 1 + .014 * pulse(F, 6) * ease.oc(P(f, 20, 40)); box.style.transform = `scale(${k})`;
    const [sx, sy] = shake(F, 2500, 16, 14); el.style.transform = `translate(${sx}px,${sy}px)`;
  };
});

/* ───────── global layers ───────── */
const wall = $('#wall'), plane = $('#wall .plane'), flashEl = $('#flash'), fadeEl = $('#fade'), grain = $('#grain');
const FLASH = [[1200, '#ffffff', 1, 18], [1250, '#ffffff', 1, 14], [1300, '#ffffff', .55, 10], [2500, '#e6f4fa', 1, 16], [598, '#ffffff', .0, 6]];
function wallOp(f) {
  if (f < 100) return 0; if (f < 200) return .55 * P(f, 100, 140); if (f < 580) return 1; if (f < 604) return 1 - P(f, 580, 604);
  if (f < 2300) return 0; if (f < 2500) return .7 * P(f, 2300, 2350); if (f < 2800) return .9; return 0;
}
window.render = function (f) {
  for (const s of scenes) { const on = f >= s.a && f < s.b; if (on !== s.on) { s.el.style.display = on ? 'block' : 'none'; s.on = on; } if (on) { s.el.style.transform = ''; s.fn(f - s.a, f); } }
  wall.style.opacity = wallOp(f);
  plane.style.transform = `perspective(1500px) rotateX(64deg) rotateZ(-16deg) translate3d(${-f * .35}px,${-f * 1.1}px,0)`;
  let fl = 0, fc = '#fff';
  for (const [t, c, a, d] of FLASH) { const p = (f - t) / d; if (p >= 0 && p < 1) { const v = a * Math.pow(1 - p, 2.2); if (v > fl) { fl = v; fc = c; } } }
  // pre-drop whiteout ramp
  flashEl.style.opacity = fl; flashEl.style.background = fc;
  const stutter = [1188, 1189, 1192, 1193, 1195, 1197, 1198, 1199].includes(f) ? 1 : 0;
  fadeEl.style.opacity = Math.max(stutter, f >= 2700 ? ease.ioc(P(f, 2700, 2790)) : 0);
  $('#vig').style.opacity = (f >= 1200 && f < 1250) ? 0 : 1;
  const gx = Math.floor(frac(Math.sin(f * 91.17) * 4375.5) * 200), gy = Math.floor(frac(Math.sin(f * 17.77) * 9731.1) * 200);
  grain.style.transform = `translate(${gx - 100}px,${gy - 100}px)`;
};
window.TOTAL = TOTAL;
window.readyP = document.fonts.ready.then(() => document.fonts.load('800 100px Geist')).then(() => Promise.all(['400', '500', '600', '700'].map(w => document.fonts.load(w + ' 20px GeistMono')))).then(() => true);
