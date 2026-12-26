'use strict';

/* ---------- utilidades ---------- */
const $ = (s, r = document) => r.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-5);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = o => JSON.parse(JSON.stringify(o));
const DAY = 86400000;
const KG_LB = 2.20462;
const round1 = v => Math.round(v * 10) / 10;
const round2 = v => Math.round(v * 100) / 100; // pesos como 61,25 kg (anilhas de 1,25)
const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isFinite(n) ? n : null; };
const fmtNum = (v, d = 1) => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: d });

/* ---------- estado ---------- */
const STORE_KEY = 'forja.v1';
function defaultState() {
  return {
    settings: { unit: 'kg', rest: 90, bar: 20, sound: true, keepAwake: true, objetivo: null },
    customExercises: [], routines: [], workouts: [], body: [], active: null
  };
}
function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const d = JSON.parse(raw);
      const s = Object.assign(defaultState(), d);
      s.settings = Object.assign(defaultState().settings, d.settings || {});
      return s;
    }
  } catch (e) {
    // Dados ilegíveis: guarda uma cópia antes que o próximo salvamento escreva por cima.
    try { const raw = localStorage.getItem(STORE_KEY); if (raw) localStorage.setItem(STORE_KEY + '.corrupt', raw); } catch (e2) { /* ignorado */ }
  }
  return defaultState();
}
let S = load();
// Cópia na nuvem (GitHub, ver "Nuvem" mais abaixo). Fica aqui em cima porque flush() avisa a nuvem.
const NUV = window.Nuvem || null, NUVEM_KEY = 'fit.nuvem.v1';
const nuvem = { timers: {}, enviando: {}, mudancas: { treinos: 0, comida: 0 } };
let saveTimer = null;
function save() { clearTimeout(saveTimer); saveTimer = setTimeout(flush, 200); }
let saveWarned = false;
function flush() {
  clearTimeout(saveTimer);
  const data = JSON.stringify(S);
  try { localStorage.setItem(STORE_KEY, data); saveWarned = false; nuvemMudou('treinos'); }
  catch (e) {
    // Sem espaço: a cópia automática de proteção sai primeiro, para os treinos nunca deixarem de ser salvos.
    try {
      if (localStorage.getItem(STORE_KEY + '.copia-v21')) {
        localStorage.removeItem(STORE_KEY + '.copia-v21');
        localStorage.setItem(STORE_KEY, data); saveWarned = false; nuvemMudou('treinos'); return;
      }
    } catch (e2) { /* continua sem espaço: avisa abaixo */ }
    if (!saveWarned && typeof toast === 'function') { saveWarned = true; toast('Não foi possível salvar. Verifique o espaço do aparelho e faça um backup.'); }
  }
}
// Guarda uma cópia antes de importar ou apagar tudo, para poder desfazer.
function snapshotPrev() { try { localStorage.setItem(STORE_KEY + '.prev', JSON.stringify(S)); } catch (e) { /* ignorado */ } }
function hasPrev() { try { return !!localStorage.getItem(STORE_KEY + '.prev'); } catch (e) { return false; } }
function applyState(d) {
  S = Object.assign(defaultState(), d);
  S.settings = Object.assign(defaultState().settings, d.settings || {});
  invalidateEx(); recomputeAllPRs(); save();
}
addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
// App aberto em duas abas (ou no navegador e no app instalado do PC): quando uma salva, a outra
// passa a usar os dados novos, em vez de escrever por cima deles com a cópia antiga.
addEventListener('storage', e => {
  if (e.key !== STORE_KEY || e.newValue === null) return;
  clearTimeout(saveTimer);
  S = load(); invalidateEx(); histCache = null;
  if (!S.active) { ui.workoutOpen = false; if (typeof stopRest === 'function') stopRest(); }
  render();
});

const ui = {
  tab: 'home', workoutOpen: false, modals: [], draft: null,
  exQ: '', exMuscle: '', exView: 'todos', pick: null, chartMetric: 'duracao', calOffset: 0,
  volSemana: 0, // Perfil, séries por músculo: 0 = esta semana, 1 = a passada
  histLimit: 20 // o Início mostra os treinos aos poucos, para não pesar com meses de histórico
};

/* ---------- exercícios ---------- */
function allExercises() { return window.EXERCISES.concat(S.customExercises); }
const EXMAP = () => { const m = {}; for (const e of allExercises()) m[e.id] = e; return m; };
let exCache = null;
function EX(id) {
  if (!exCache) exCache = EXMAP();
  return exCache[id] || { id, name: 'Exercício removido', muscle: 'Outro', equipment: '', kind: 'weight' };
}
function invalidateEx() { exCache = null; }

/* ---------- unidades ---------- */
const unit = () => S.settings.unit;
const toDisp = kg => unit() === 'lb' ? kg * KG_LB : kg;
const fromDisp = v => unit() === 'lb' ? v / KG_LB : v;
const fmtW = kg => fmtNum(round2(toDisp(kg)), 2);
const inW = kg => (kg === null || kg === undefined || kg === '') ? '' : String(round2(toDisp(kg))).replace('.', ',');
function fmtVol(kg) {
  const v = toDisp(kg);
  return v >= 10000 ? fmtNum(v / 1000, 1) + ' t' : fmtNum(Math.round(v), 0) + ' ' + unit();
}

/* ---------- datas ---------- */
function fmtDur(ms) {
  const m = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(m / 60);
  return h ? `${h}h ${String(m % 60).padStart(2, '0')}min` : `${m}min`;
}
function fmtClock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(ss).padStart(2, '0');
}
function fmtRest(sec) {
  if (!sec) return 'Desligado';
  const m = Math.floor(sec / 60), s = sec % 60;
  return (m ? m + 'min' : '') + (s ? (m ? ' ' : '') + s + 's' : '');
}
function fmtDate(t, opts = { weekday: 'long', day: 'numeric', month: 'short' }) {
  const s = new Date(t).toLocaleDateString('pt-BR', opts);
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function startOfDay(t) { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }
function startOfWeek(t) {
  const d = new Date(startOfDay(t));
  const wd = (d.getDay() + 6) % 7; // segunda = 0
  d.setDate(d.getDate() - wd);
  return d.getTime();
}

/* ---------- métricas ---------- */
const working = s => s.type !== 'W';
const e1rm = (w, r) => (!w || !r) ? 0 : (r === 1 ? w : w * (1 + r / 30));
function wVolume(w) {
  let v = 0;
  for (const e of w.exercises) for (const s of e.sets) if (s.done && working(s)) v += (s.w || 0) * (s.r || 0);
  return v;
}
function wSetCount(w) {
  let n = 0;
  for (const e of w.exercises) for (const s of e.sets) if (s.done && working(s)) n++;
  return n;
}
function wPrCount(w) {
  let n = 0;
  for (const e of w.exercises) for (const s of e.sets) if (s.pr && s.pr.length) n++;
  return n;
}
function sortedWorkouts() { return S.workouts.slice().sort((a, b) => b.start - a.start); }

// Índice exercício -> treinos (mais recente primeiro). Refeito a cada render; evita varrer tudo a cada série.
let histCache = null;
// Progresso separado por rotina: o mesmo exercício feito em rotinas diferentes (cada uma com sua
// técnica: séries normais, blocos...) tem "Anterior", histórico e recordes próprios em cada rotina.
// Treino sem rotina se separa pelo nome do treino.
function ctxOf(w) { return w && w.routineId ? 'r:' + w.routineId : 'n:' + norm((w && w.name || '').trim()); }
function ctxLabel(ctx) {
  if (!ctx) return 'Todas';
  if (ctx.startsWith('r:')) {
    const r = S.routines.find(x => x.id === ctx.slice(2));
    if (r) return r.name;
    const w = sortedWorkouts().find(x => ctxOf(x) === ctx);
    return w ? w.name : 'Rotina apagada';
  }
  const w = sortedWorkouts().find(x => ctxOf(x) === ctx);
  return w ? w.name : 'Sem rotina';
}
// Rotinas (contextos) em que o exercício já foi feito, da mais recente para a mais antiga.
function exContexts(exId) {
  const out = [];
  for (const h of exHistory(exId)) { const c = ctxOf(h.w); if (!out.includes(c)) out.push(c); }
  return out;
}
function exHistory(exId, ctx) {
  const all = exHistoryAll(exId);
  return ctx ? all.filter(h => ctxOf(h.w) === ctx) : all;
}
function exHistoryAll(exId) {
  if (!histCache) {
    histCache = {};
    for (const w of sortedWorkouts()) {
      const per = {};
      for (const e of w.exercises) {
        const done = e.sets.filter(s => s.done);
        if (done.length) (per[e.exId] = per[e.exId] || []).push(...done);
      }
      for (const id in per) (histCache[id] = histCache[id] || []).push({ w, sets: per[id] });
    }
  }
  return histCache[exId] || [];
}
// Refaz as marcações de recorde de todo o histórico, em ordem de data (após editar, apagar ou importar).
function recomputeAllPRs() {
  const rec = {}; // recordes por exercício + rotina
  for (const w of S.workouts.slice().sort((a, b) => a.start - b.start)) {
    const had = {}, ctx = ctxOf(w);
    for (const e of w.exercises) { const k = e.exId + '|' + ctx; if (!(k in had)) had[k] = !!rec[k]; }
    for (const e of w.exercises) {
      const k = e.exId + '|' + ctx;
      const r = rec[k] = rec[k] || { maxW: 0, best1rm: 0, bestVol: 0, maxReps: 0 };
      const isReps = EX(e.exId).kind === 'reps';
      for (const s of e.sets) {
        s.pr = [];
        if (!s.done || !working(s) || !s.r) continue;
        const wt = s.w || 0, one = e1rm(wt, s.r), vol = wt * s.r;
        if (had[k]) {
          if (wt > r.maxW && wt > 0) s.pr.push('Maior peso');
          if (one > r.best1rm && wt > 0) s.pr.push('Melhor 1RM estimado');
          if (vol > r.bestVol && wt > 0) s.pr.push('Maior volume na série');
          if (isReps && !wt && s.r > r.maxReps) s.pr.push('Mais repetições');
        }
        r.maxW = Math.max(r.maxW, wt); r.best1rm = Math.max(r.best1rm, one);
        r.bestVol = Math.max(r.bestVol, vol); r.maxReps = Math.max(r.maxReps, s.r);
      }
    }
  }
  histCache = null;
}
function recordsFrom(sets) {
  const r = { maxW: 0, best1rm: 0, bestVol: 0, maxReps: 0 };
  for (const s of sets) {
    if (!s.done || !working(s)) continue;
    const w = s.w || 0, reps = s.r || 0;
    if (w > r.maxW) r.maxW = w;
    if (e1rm(w, reps) > r.best1rm) r.best1rm = e1rm(w, reps);
    if (w * reps > r.bestVol) r.bestVol = w * reps;
    if (reps > r.maxReps) r.maxReps = reps;
  }
  return r;
}
function exRecords(exId, ctx) {
  const hist = exHistory(exId, ctx), sets = [];
  for (const h of hist) sets.push(...h.sets);
  return { ...recordsFrom(sets), sessions: hist.length };
}
// Última vez que o exercício foi feito nesta rotina (ctx). Sem ctx: em qualquer treino.
function lastSetsFor(exId, ctx) {
  const h = exHistory(exId, ctx)[0];
  return h ? h.sets : [];
}
// Rotina do que está sendo editado: treino ativo, rotina no editor ou treino salvo no editor.
function scopeCtx(scope) {
  if (scope !== 'draft') return ctxOf(S.active);
  const d = ui.draft;
  if (!d) return '';
  return d.start ? ctxOf(d) : (d.id ? 'r:' + d.id : '');
}
// Série "anterior" equivalente: aquecimento com aquecimento, série de trabalho com série de trabalho.
function prevFor(sets, si, prevSets) {
  const isW = sets[si].type === 'W';
  const k = sets.slice(0, si).filter(s => (s.type === 'W') === isW).length;
  return prevSets.filter(s => (s.type === 'W') === isW)[k];
}

/* ---------- progressão (faixa de reps e meta de hoje) ---------- */
const PROG = window.Prog || null; // regra em progressao.js; sem ela o app segue sem metas, nunca trava
// Faixa do exercício: a que o usuário definiu nesta rotina ou o padrão do equipamento.
function progOf(e) {
  if (e.prog) return e.prog;
  const ex = EX(e.exId);
  return PROG ? PROG.progDefault(ex.equipment, ex.kind) : { min: 8, max: 12, inc: 0 };
}
// "4 a 6 reps, +5 kg" (ou só "5 a 15 reps" quando a carga não sobe)
function progLabel(p) {
  const reps = `${p.min} a ${p.max} reps`;
  return p.inc ? `${reps}, +${fmtW(p.inc)} ${unit()}` : reps;
}
// Janela para editar a faixa de um exercício (ui.progEdit é a cópia em edição).
function progView() {
  const d = ui.progEdit, o = scopeObj(d.scope), e = o && o.exercises[d.ei];
  if (!e) return sheetHead('Faixa de repetições') + '<p class="pad muted">Este treino foi encerrado.</p>';
  const step = (k, label, v) => `<div class="trow"><span class="grow">${label}</span><div class="stepper">
    <button class="icon-btn" data-a="progStep" data-k="${k}" data-d="-1" aria-label="${label}: menos">−</button><b class="num">${v}</b>
    <button class="icon-btn" data-a="progStep" data-k="${k}" data-d="1" aria-label="${label}: mais">+</button></div></div>`;
  return sheetHead('Faixa de repetições') + `<div class="pad stack">
    <p class="muted">${esc(EX(e.exId).name)}</p>
    <div>${step('min', 'Mínimo de reps', d.min)}${step('max', 'Máximo de reps', d.max)}</div>
    <div><p class="muted small">Quando todas as séries chegarem no máximo, subir:</p>
      <div class="chips wrap">${[1, 2, 2.5, 5, 10, 0].map(v => `<button class="chip ${d.inc === v ? 'on' : ''}" data-a="progInc" data-v="${v}">${v ? '+' + fmtW(v) + ' ' + unit() : 'Só reps'}</button>`).join('')}</div></div>
    <button class="btn primary block" data-a="progSave">Salvar</button>
    <button class="btn ghost block" data-a="progReset">Usar padrão do equipamento</button></div>`;
}
// Séries de uma rotina ao começar o treino: com histórico do exercício nesta rotina, começam vazias
// para os campos mostrarem a meta de hoje; na primeira vez, usam os valores guardados na rotina.
function startSets(e, ctx) {
  const fresh = lastSetsFor(e.exId, ctx).length > 0;
  return e.sets.map(s => fresh ? newSet(s.type || 'N') : newSet(s.type || 'N', s.w, s.r));
}
function progAfter(scope) { if (scope === 'active') { save(); render(); } else rerenderTopModal(); }
// Série equivalente da última vez nesta rotina. Série a mais que da última vez compara com a última de trabalho.
function prevForSet(e, si, prev) {
  prev = prev || lastSetsFor(e.exId, ctxOf(S.active));
  const p = prevFor(e.sets, si, prev);
  if (p || e.sets[si].type === 'W') return p || null;
  const work = prev.filter(x => !x.type || x.type === 'N' || x.type === 'F');
  return work[work.length - 1] || null;
}

/* ---------- renderização ---------- */
const ICON = {
  home: '<path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  train: '<path d="M2 12h2m16 0h2M6 7v10M18 7v10M4 9v6m16-6v6M6 12h12"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  dots: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  left: '<path d="m15 18-6-6 6-6"/>', right: '<path d="m9 18 6-6-6-6"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  flame: '<path d="M12 21c-3.9 0-7-2.8-7-6.6 0-2.6 1.4-4.5 3-6.1.3 1.6 1 2.7 2.1 3.3C10 8 11.4 5.2 14 3c.4 3 1.6 4.6 3 6.2 1.3 1.5 2 3 2 5.2C19 18.2 15.9 21 12 21z"/>',
  food: '<path d="M5 3v5a3 3 0 0 0 6 0V3M8 3v18M19 21V3c-2 1-3.5 3.5-3.5 7v4H19"/>' // garfo e faca (aba Comida)
};
const icon = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;

function render() {
  exCache = null; histCache = null;
  const inWorkout = !!(S.active && ui.workoutOpen);
  document.body.classList.toggle('in-workout', inWorkout);
  const view = $('#view');
  view.innerHTML = inWorkout ? viewWorkout() : VIEWS[ui.tab]();
  renderTabs();
  renderActiveBar();
  renderRestBar();
  renderModals(true);
  view.querySelectorAll('textarea.note').forEach(autoGrow);
  syncWakeLock();
}

function renderTabs() {
  const tabs = [['home', 'Início', 'home'], ['train', 'Treinar', 'train'], ['comida', 'Comida', 'food'], ['exercises', 'Exercícios', 'list'], ['profile', 'Perfil', 'user']];
  $('#tabs').innerHTML = tabs.map(([id, label, ic]) =>
    `<button class="tab ${ui.tab === id ? 'on' : ''}" data-a="tab" data-id="${id}" aria-label="${label}">${icon(ic)}<span>${label}</span></button>`).join('');
}

function renderActiveBar() {
  const bar = $('#activebar');
  const show = S.active && !ui.workoutOpen;
  bar.hidden = !show;
  if (!show) return;
  bar.innerHTML = `<button class="activebar-btn" data-a="openWorkout">
    <span class="pulse"></span>
    <span class="grow"><b>${esc(S.active.name)}</b><small data-elapsed>${fmtClock(Date.now() - S.active.start)}</small></span>
    <span class="pill">Continuar</span></button>`;
}

/* ---------- Início ---------- */
function weekStats() {
  const w0 = startOfWeek(Date.now());
  const ws = S.workouts.filter(w => w.start >= w0);
  return { count: ws.length, vol: ws.reduce((a, w) => a + wVolume(w), 0), dur: ws.reduce((a, w) => a + (w.end - w.start), 0) };
}
function streakWeeks() {
  const weeks = new Set(S.workouts.map(w => startOfWeek(w.start)));
  let wk = startOfWeek(Date.now());
  if (!weeks.has(wk)) wk = startOfWeek(wk - DAY);
  let n = 0;
  while (weeks.has(wk)) { n++; wk = startOfWeek(wk - DAY); }
  return n;
}

// Linha do histórico: nome e dia à esquerda, duração e volume à direita, exercícios numa linha.
function workoutCard(w) {
  const names = w.exercises.map(e => EX(e.exId).name);
  const shown = names.slice(0, 3).join(', ') + (names.length > 3 ? ` e mais ${names.length - 3}` : '');
  const prs = wPrCount(w);
  return `<button class="wrow" data-a="workoutDetail" data-id="${esc(w.id)}">
    <span class="wrow-main"><b>${esc(w.name)}</b><span class="muted">${fmtDate(w.start)}</span></span>
    <span class="wrow-num num"><b>${fmtVol(wVolume(w))}</b><span class="muted">${fmtDur(w.end - w.start)}</span></span>
    <span class="wrow-ex muted clamp1">${esc(shown)}</span>
    ${prs ? `<span class="wrow-pr">${icon('trophy')}${prs} ${prs === 1 ? 'recorde' : 'recordes'}</span>` : ''}
  </button>`;
}

function viewHome() {
  const ws = sortedWorkouts();
  const head = `<header class="head"><div class="brand"><span class="logo"><svg class="logo-svg" viewBox="0 0 512 512" aria-hidden="true"><g fill="#fff" stroke="#000" stroke-width="10" stroke-linejoin="round"><rect x="96" y="176" width="48" height="160" rx="14"/><rect x="368" y="176" width="48" height="160" rx="14"/><rect x="148" y="146" width="56" height="220" rx="16"/><rect x="308" y="146" width="56" height="220" rx="16"/><rect x="200" y="236" width="112" height="40" rx="8"/></g></svg></span><div><h1>Fit Training</h1><small>${homeLine(ws)}</small></div></div></header>`;
  const next = nextCard();
  const start = S.active ? '' : next
    ? `<button class="btn block big" data-a="tab" data-id="train">Escolher outro treino</button>`
    : `<button class="btn primary block big" data-a="tab" data-id="train">${icon('plus')} Começar treino</button>`;
  if (!ws.length) {
    return head + next + `<section class="empty">
      <div class="empty-ic">${icon('train')}</div>
      <h2>Nenhum treino salvo</h2>
      <p class="muted">Comece um treino vazio ou escolha uma rotina. Cada treino que você concluir aparece aqui.</p>
      <button class="btn${next ? '' : ' primary'}" data-a="startEmpty">Começar treino vazio</button>
      <button class="btn ghost" data-a="seedDemo">Carregar dados de exemplo</button>
    </section>`;
  }
  return head + next + backupReminder() + weekStrip() + start + `
    <h2 class="sec">Histórico</h2>
    <section class="rows">${ws.slice(0, ui.histLimit).map(workoutCard).join('')}</section>
    ${ws.length > ui.histLimit ? `<button class="btn block" data-a="moreHistory">Ver mais treinos (${ws.length - ui.histLimit})</button>` : ''}`;
}

// Cartão com a próxima rotina da lista; some durante um treino ou sem rotinas.
// Sem inicio.js (cópia offline antiga) o cartão só não aparece, e o Início abre como antes.
function nextCard() {
  if (S.active || !window.Inicio) return '';
  const r = window.Inicio.nextRoutine(S.routines, S.workouts);
  if (!r) return '';
  const last = window.Inicio.ultimaVez(r.id, S.workouts);
  const when = window.Inicio.quando(last === null ? null : window.Inicio.diasDesde(last, Date.now()));
  const n = r.exercises.length;
  return `<section class="card next-card"><small class="muted">Próximo treino</small>
    <h2>${esc(r.name)}</h2>
    <p class="muted"><span class="num">${n}</span> ${n === 1 ? 'exercício' : 'exercícios'} · ${last === null ? when : `feito ${when}`}</p>
    <button class="btn primary block big" data-a="startRoutine" data-id="${esc(r.id)}">Começar</button></section>`;
}

// Linha de baixo do título: o último treino e a sequência de semanas, em vez de uma saudação.
function homeLine(ws) {
  if (!ws.length) return 'Seu caderno de treino';
  const last = ws[0];
  const days = Math.round((startOfDay(Date.now()) - startOfDay(last.start)) / DAY);
  const when = days <= 0 ? 'hoje' : days === 1 ? 'ontem' : `há ${days} dias`;
  const n = streakWeeks();
  return `Último treino: ${esc(last.name)}, ${when}` + (n > 1 ? `<span class="streak">${icon('flame')}${n} semanas seguidas</span>` : '');
}
function weekStrip() {
  const w0 = startOfWeek(Date.now()), today = startOfDay(Date.now());
  const trained = new Set(S.workouts.map(w => startOfDay(w.start)));
  const names = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
  let html = '';
  for (let i = 0; i < 7; i++) {
    const d = new Date(w0); d.setDate(d.getDate() + i);
    const t = d.getTime(), on = trained.has(t);
    html += `<div class="wd ${on ? 'on' : ''} ${t === today ? 'today' : ''}">${names[i]}<i class="num">${on ? icon('check') : d.getDate()}</i></div>`;
  }
  const st = weekStats();
  const sum = st.count ? `${st.count} ${st.count === 1 ? 'treino' : 'treinos'} e ${fmtVol(st.vol)} levantados nesta semana` : 'Nenhum treino nesta semana ainda';
  return `<section class="card week-card" aria-label="Dias treinados nesta semana"><div class="week">${html}</div><p class="week-sum">${sum}</p></section>`;
}
function backupReminder() {
  const now = Date.now();
  if (!S.workouts.length || now - (S.lastBackup || 0) < 7 * DAY || now < (S.backupSnooze || 0)) return '';
  return `<section class="backup-line">
    <p class="muted">${S.lastBackup ? 'Backup com mais de 1 semana.' : 'Sem backup ainda.'} <b class="fg">Remover ou reinstalar o app apaga os treinos.</b></p>
    <div class="row gap"><button class="btn small" data-a="exportData">Fazer backup</button><button class="btn small ghost" data-a="backupLater">Depois</button></div></section>`;
}

/* ---------- Treinar ---------- */
function routineCard(r) {
  const names = r.exercises.map(e => EX(e.exId).name).join(', ');
  return `<div class="card rcard">
    <div class="rcard-head">
      <b>${esc(r.name)}</b>
      <button class="icon-btn" data-a="routineMenu" data-id="${esc(r.id)}" aria-label="Opções da rotina">${icon('dots')}</button>
    </div>
    <p class="muted clamp2">${esc(names) || 'Sem exercícios'}</p>
    <button class="btn primary block" data-a="startRoutine" data-id="${esc(r.id)}">Começar rotina</button>
  </div>`;
}
function viewTrain() {
  const groups = {};
  for (const [i, t] of window.TEMPLATES.entries()) (groups[t.group] = groups[t.group] || []).push([i, t]);
  return `<header class="head"><h1>Treinar</h1></header>
    <button class="btn primary block big" data-a="startEmpty">${icon('plus')} Começar treino vazio</button>
    <div class="sec-row"><h2 class="sec">Minhas rotinas</h2>
      <button class="btn small" data-a="newRoutine">${icon('plus')} Nova rotina</button></div>
    <section class="stack">${S.routines.length ? S.routines.map(routineCard).join('')
      : '<p class="muted card">Nenhuma rotina ainda. Crie uma ou adicione um modelo abaixo.</p>'}</section>
    <h2 class="sec">Modelos de rotina</h2>
    ${Object.entries(groups).map(([g, list]) => `<div class="card tgroup"><b>${esc(g)}</b>
      ${list.map(([i, t]) => `<div class="trow"><div class="grow"><span>${esc(t.name)}</span>
        <small class="muted clamp1">${t.ex.map(x => EX(x[0]).name).join(', ')}</small></div>
        <button class="btn small" data-a="addTemplate" data-i="${i}">Adicionar</button></div>`).join('')}
    </div>`).join('')}`;
}

/* ---------- Exercícios ---------- */
// "Peito, com halter" em vez de "Peito · Halter"
function exMeta(e) {
  const eq = (e.equipment || '').toLowerCase();
  const how = !eq ? '' : eq === 'peso corporal' ? ', peso corporal' : eq === 'outro' ? '' : `, com ${eq}`;
  return esc(e.muscle + how);
}
function hasImg(ex) { return !ex.custom && window.EX_IMG.has(ex.id); }
function avatar(ex) {
  const c = window.MUSCLE_COLORS[ex.muscle] || '#64748b';
  if (hasImg(ex)) return `<span class="avatar photo" style="--c:${c}"><img src="img/ex/${ex.id}-0.jpg" alt="" loading="lazy" decoding="async" draggable="false"></span>`;
  const ini = ex.name.replace(/\(.*?\)/g, ' ').replace(/[^\p{L}\s]/gu, '').split(/\s+/).filter(w => w.length > 2).slice(0, 2).map(w => w[0]).join('').toUpperCase() || (ex.name.match(/[\p{L}\d]/u) || ['?'])[0].toUpperCase();
  return `<span class="avatar" style="--c:${c}">${esc(ini)}</span>`;
}
function filterExercises(q, muscle) {
  const nq = norm(q);
  return allExercises()
    .filter(e => (!muscle || e.muscle === muscle) && (!nq || norm(e.name).includes(nq) || norm(e.muscle).includes(nq) || norm(e.equipment).includes(nq)))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}
function norm(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
function muscleChips(sel, action) {
  return `<div class="chips">${['', ...window.MUSCLES].map(m =>
    `<button class="chip ${sel === m ? 'on' : ''}" data-a="${action}" data-m="${esc(m)}">${m || 'Todos'}</button>`).join('')}</div>`;
}
function exRows(list, createAction = 'newExercise') {
  if (!list.length) return `<div class="pad center"><p class="muted">Nenhum exercício encontrado.</p>
    <button class="btn primary" data-a="${createAction}">${icon('plus')} Criar exercício</button></div>`;
  return list.map(e => `<div class="exrow-wrap"><button class="exrow" data-a="exDetail" data-id="${esc(e.id)}">${avatar(e)}
    <span class="grow"><b>${esc(e.name)}</b><small class="muted">${exMeta(e)}${e.custom ? ' <span class="tag">Meu</span>' : ''}</small></span></button>
    ${e.custom && ui.exView === 'meus' ? `<button class="icon-btn" data-a="editExercise" data-id="${esc(e.id)}" aria-label="Editar">${icon('edit')}</button>` : ''}</div>`).join('');
}
function exListHtml() {
  if (ui.exView === 'meus') {
    if (!S.customExercises.length) return `<div class="empty"><div class="empty-ic">${icon('edit')}</div>
      <h2>Nenhum exercício seu ainda</h2>
      <p class="muted">Não achou o exercício que você faz? Crie aqui com o nome, o músculo e o equipamento. Ele passa a aparecer nos treinos e rotinas como os outros.</p></div>`;
    return exRows(filterExercises(ui.exQ, ui.exMuscle).filter(e => e.custom));
  }
  return exRows(filterExercises(ui.exQ, ui.exMuscle));
}
function viewExercises() {
  const mine = S.customExercises.length;
  return `<header class="head"><h1>Exercícios</h1></header>
    <div class="seg tabs2">
      <button class="${ui.exView !== 'meus' ? 'on' : ''}" data-a="exView" data-v="todos">Todos (${allExercises().length})</button>
      <button class="${ui.exView === 'meus' ? 'on' : ''}" data-a="exView" data-v="meus">Meus exercícios (${mine})</button>
    </div>
    ${ui.exView === 'meus' ? `<button class="btn primary block big" data-a="newExercise">${icon('plus')} Criar exercício</button>` : ''}
    ${ui.exView === 'meus' && !mine ? '' : `<label class="search">${icon('search')}<input type="search" placeholder="Buscar exercício" value="${esc(ui.exQ)}" data-f="exq" autocomplete="off"></label>
    ${muscleChips(ui.exMuscle, 'exMuscle')}`}
    <section class="card list" id="exlist">${exListHtml()}</section>
    ${ui.exView !== 'meus' ? `<p class="muted center small">Não achou? <button class="linkbtn" data-a="newExercise">Crie seu próprio exercício</button></p>` : ''}`;
}

function openExerciseEditor({ ex, name = '', onSaved } = {}) {
  ui.newEx = ex
    ? { id: ex.id, name: ex.name, muscle: ex.muscle, equipment: ex.equipment, kind: ex.kind }
    : { id: null, name, muscle: window.MUSCLES[0], equipment: window.EQUIPMENT[0], kind: 'weight', onSaved };
  openModal(() => {
    const n = ui.newEx;
    return sheetHead(n.id ? 'Editar exercício' : 'Criar exercício', '<button class="btn primary small" data-a="saveExercise">Salvar</button>') + `<div class="pad stack">
      <label class="field"><span>Nome</span><input class="input" placeholder="Ex.: Remada cavalinho" value="${esc(n.name)}" data-f="nxname" maxlength="60" autocomplete="off"></label>
      <label class="field"><span>Grupo muscular principal</span><select class="input" data-f="nxmuscle">${window.MUSCLES.map(m => `<option ${m === n.muscle ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select></label>
      <label class="field"><span>Equipamento</span><select class="input" data-f="nxequip">${window.EQUIPMENT.map(m => `<option ${m === n.equipment ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select></label>
      <label class="field"><span>Como registrar</span><select class="input" data-f="nxkind">
        <option value="weight" ${n.kind === 'weight' ? 'selected' : ''}>Peso e repetições (ex.: supino)</option>
        <option value="reps" ${n.kind === 'reps' ? 'selected' : ''}>Peso corporal, só repetições (ex.: flexão)</option></select></label>
      ${n.id ? `<p class="muted small">As mudanças valem também para os treinos que você já fez com ele.</p>
        <button class="btn danger-ghost block" data-a="delExercise" data-id="${esc(n.id)}">Apagar exercício</button>` : ''}
    </div>`;
  });
}

/* ---------- Perfil ---------- */
function viewProfile() {
  const ws = S.workouts;
  const totalVol = ws.reduce((a, w) => a + wVolume(w), 0);
  const totalDur = ws.reduce((a, w) => a + (w.end - w.start), 0);
  return `<header class="head"><h1>Perfil</h1>
      <button class="icon-btn" data-a="settings" aria-label="Configurações">${icon('gear')}</button></header>
    <p class="lifetime">${ws.length
      ? `<b class="num">${ws.length}</b> ${ws.length === 1 ? 'treino' : 'treinos'}, <b class="num">${fmtVol(totalVol)}</b> levantados e <b class="num">${fmtDur(totalDur)}</b> de treino.`
      : 'Seus números aparecem aqui depois do primeiro treino.'}</p>
    ${goalsSection()}
    ${recordsSection()}
    ${weeklyChart()}
    ${calendar()}
    ${muscleSets()}
    ${evolucaoSection()}
    ${bodySection()}`;
}

/* ---------- metas ---------- */
const METAS = window.Metas || null; // regra em metas.js; sem ela o Perfil só esconde as metas
const goals = () => Array.isArray(S.metas) ? S.metas : [];

function goalsSection() {
  if (!METAS) return '';
  const rows = goals().map(m => {
    const p = METAS.progressoMeta(m, S.workouts, Date.now(), startOfWeek);
    const load = m.tipo === 'carga', won = load && p.batida;
    const name = load ? EX(m.exId).name : `${m.alvo} ${m.alvo === 1 ? 'treino' : 'treinos'} por semana`;
    const value = load ? `${fmtW(p.atual)} / ${fmtW(p.alvo)} ${unit()}` : `${esc(p.atual)} / ${esc(p.alvo)}`;
    return `<button class="goal" data-a="delMeta" data-id="${esc(m.id)}">
      <span class="goal-top"><span class="grow">${esc(name)}</span>
        <b class="num ${won ? 'won' : ''}">${won ? icon('trophy') : ''}${value}</b></span>
      <span class="goal-track"><i style="width:${p.pct}%"></i></span></button>`;
  }).join('');
  return `<section class="card">
    <div class="card-title"><b>Metas</b>${rows ? '<span class="muted">Toque para apagar</span>' : ''}</div>
    ${rows || '<p class="muted goal-empty">Defina uma carga para alcançar ou quantos treinos quer fazer por semana.</p>'}
    <button class="btn block goal-new" data-a="newMeta">${icon('plus')} Nova meta</button>
  </section>`;
}
function goalForm() {
  const d = ui.meta, load = d.tipo === 'carga';
  return sheetHead('Nova meta') + `<div class="pad">
    <label class="field">${load ? `${esc(EX(d.exId).name)}: carga alvo (${unit()})` : 'Treinos por semana'}
      <input class="input" id="metaalvo" data-f="metaalvo" inputmode="${load ? 'decimal' : 'numeric'}" value="${esc(d.alvo)}" autocomplete="off"></label>
    <button class="btn primary block goal-save" data-a="saveMeta">Salvar meta</button></div>`;
}
function openGoalForm(tipo, exId) {
  ui.meta = { tipo, exId, alvo: '' };
  openModal(goalForm);
}

/* ---------- recordes ---------- */
// Exercícios com série de trabalho feita, do treinado mais recentemente para o mais antigo.
function recordsSection() {
  const ids = new Set();
  for (const w of sortedWorkouts()) for (const e of w.exercises)
    if (e.sets.some(s => s.done && working(s) && s.r > 0)) ids.add(e.exId);
  const all = [...ids], list = ui.allRecords ? all : all.slice(0, 10);
  const rows = list.map(id => {
    const ex = EX(id), r = exRecords(id);
    const txt = r.maxW
      ? `Maior carga <b class="num">${fmtW(r.maxW)} ${unit()}</b>, 1RM estimado <b class="num">${fmtW(r.best1rm)} ${unit()}</b>`
      : `Mais repetições <b class="num">${r.maxReps}</b>`;
    return `<button class="exrow" data-a="exDetail" data-id="${esc(id)}" data-ctx="*">${avatar(ex)}
      <span class="grow"><b>${esc(ex.name)}</b><small class="muted">${txt}</small></span></button>`;
  }).join('');
  return `<section class="card">
    <div class="card-title"><b>Recordes</b></div>
    ${rows || '<p class="muted">Os recordes aparecem depois do primeiro treino.</p>'}
    ${all.length > 10 ? `<button class="btn ghost block goal-new" data-a="allRecords">${ui.allRecords ? 'Ver menos' : `Ver todos (${all.length})`}</button>` : ''}
  </section>`;
}

function weeklyChart() {
  const metrics = { duracao: 'Duração', volume: 'Volume', series: 'Séries', treinos: 'Treinos' };
  const w0 = startOfWeek(Date.now());
  const weeks = [];
  for (let i = 11; i >= 0; i--) weeks.push(startOfWeek(w0 - i * 7 * DAY + DAY));
  const vals = weeks.map(wk => {
    const ws = S.workouts.filter(w => startOfWeek(w.start) === wk);
    switch (ui.chartMetric) {
      case 'volume': return Math.round(toDisp(ws.reduce((a, w) => a + wVolume(w), 0)));
      case 'series': return ws.reduce((a, w) => a + wSetCount(w), 0);
      case 'treinos': return ws.length;
      default: return Math.round(ws.reduce((a, w) => a + (w.end - w.start), 0) / 60000);
    }
  });
  const fmt = ui.chartMetric === 'duracao' ? v => fmtDur(v * 60000) : ui.chartMetric === 'volume' ? v => fmtNum(v, 0) + ' ' + unit() : v => String(v);
  const cur = vals[vals.length - 1];
  return `<section class="card">
    <div class="card-title"><b>Últimas 12 semanas</b><span class="muted">Esta semana: <b class="fg">${fmt(cur)}</b></span></div>
    ${barChart(weeks.map((wk, i) => ({ label: new Date(wk).toLocaleDateString('pt-BR', { day: 'numeric', month: 'numeric' }), value: vals[i] })), fmt)}
    <div class="seg">${Object.entries(metrics).map(([k, l]) => `<button class="${ui.chartMetric === k ? 'on' : ''}" data-a="chartMetric" data-k="${k}">${l}</button>`).join('')}</div>
  </section>`;
}

function barChart(items, fmt) {
  const W = 320, H = 150, pad = 18, bw = (W - 8) / items.length;
  const max = Math.max(1, ...items.map(i => i.value));
  const bars = items.map((it, i) => {
    const h = (it.value / max) * (H - pad - 22);
    const x = 4 + i * bw + bw * 0.18, y = H - pad - h;
    const last = i === items.length - 1;
    return `<g><title>${esc(it.label)}: ${esc(fmt(it.value))}</title>
      <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(bw * 0.64).toFixed(1)}" height="${Math.max(h, it.value ? 2 : 0).toFixed(1)}" rx="4" class="${last ? 'bar on' : 'bar'}"/>
      ${i % 2 === 1 || items.length <= 6 ? `<text x="${Math.min(x + bw * 0.32, W - 18).toFixed(1)}" y="${H - 4}" class="axis" text-anchor="middle">${esc(it.label)}</text>` : ''}</g>`;
  }).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfico de barras">
    <line x1="0" x2="${W}" y1="${H - pad}" y2="${H - pad}" class="grid"/>
    <text x="2" y="12" class="axis">${esc(fmt(max))}</text>${bars}</svg>`;
}

function lineChart(points, fmt) {
  if (points.length < 2) return '<p class="muted pad">Treine mais vezes para ver o gráfico.</p>';
  const W = 320, H = 164, px = 8, top = 22, bottom = 36;
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (y0 === y1) { y0 -= 1; y1 += 1; }
  const sx = x => px + (x1 === x0 ? 0.5 : (x - x0) / (x1 - x0)) * (W - 2 * px);
  const sy = y => top + (1 - (y - y0) / (y1 - y0)) * (H - top - bottom);
  const d = points.map((p, i) => (i ? 'L' : 'M') + sx(p.x).toFixed(1) + ' ' + sy(p.y).toFixed(1)).join(' ');
  const area = `${d} L${sx(x1).toFixed(1)} ${H - bottom} L${sx(x0).toFixed(1)} ${H - bottom} Z`;
  const dots = points.map((p, i) => `<circle cx="${sx(p.x).toFixed(1)}" cy="${sy(p.y).toFixed(1)}" r="${i === points.length - 1 ? 4.5 : 3}" class="dot${i === points.length - 1 ? ' last' : ''}"><title>${fmtDate(p.x, { day: 'numeric', month: 'short' })}: ${esc(fmt(p.y))}</title></circle>`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfico de linha">
    <text x="2" y="12" class="axis">${esc(fmt(y1))}</text>
    <text x="2" y="${H - bottom + 16}" class="axis">${esc(fmt(y0))}</text>
    <path d="${area}" class="area"/><path d="${d}" class="line"/>${dots}
    <text x="${px}" y="${H - 3}" class="axis">${fmtDate(x0, { day: 'numeric', month: 'short' })}</text>
    <text x="${W - px}" y="${H - 3}" class="axis" text-anchor="end">${fmtDate(x1, { day: 'numeric', month: 'short' })}</text></svg>`;
}

function calendar() {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth() + ui.calOffset, 1);
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7;
  const trained = new Set(S.workouts.map(w => startOfDay(w.start)));
  const today = startOfDay(Date.now());
  let cells = '';
  for (let i = 0; i < lead; i++) cells += '<span></span>';
  let count = 0;
  for (let d = 1; d <= days; d++) {
    const t = new Date(first.getFullYear(), first.getMonth(), d).getTime();
    const on = trained.has(t); if (on) count++;
    cells += `<span class="day ${on ? 'on' : ''} ${t === today ? 'today' : ''}">${d}</span>`;
  }
  const m = first.toLocaleDateString('pt-BR', { month: 'long' });
  const title = m[0].toUpperCase() + m.slice(1) + ' ' + first.getFullYear();
  return `<section class="card">
    <div class="card-title"><button class="icon-btn" data-a="cal" data-d="-1" aria-label="Mês anterior">${icon('left')}</button>
      <b>${title}</b><span class="muted">${count} dia(s)</span>
      <button class="icon-btn" data-a="cal" data-d="1" aria-label="Próximo mês" ${ui.calOffset >= 0 ? 'disabled' : ''}>${icon('right')}</button></div>
    <div class="cal"><small>S</small><small>T</small><small>Q</small><small>Q</small><small>S</small><small>S</small><small>D</small>${cells}</div>
  </section>`;
}

function muscleSets() {
  if (window.Volume) return volumeCard(window.Volume); // regra em volume.js; sem ele, os últimos 7 dias
  const since = Date.now() - 7 * DAY;
  const counts = {};
  for (const w of S.workouts) if (w.start >= since)
    for (const e of w.exercises) for (const s of e.sets) if (s.done && working(s)) {
      const m = EX(e.exId).muscle; counts[m] = (counts[m] || 0) + 1;
    }
  const rows = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...rows.map(r => r[1]));
  return `<section class="card">
    <div class="card-title"><b>Séries por grupo muscular</b><span class="muted">últimos 7 dias</span></div>
    ${rows.length ? rows.map(([m, n]) => `<div class="hbar"><span>${esc(m)}</span>
      <div class="track"><i style="width:${(n / max * 100).toFixed(0)}%;--c:${window.MUSCLE_COLORS[m] || '#64748b'}"></i></div><b>${n}</b></div>`).join('')
      : '<p class="muted">Nenhuma série nos últimos 7 dias.</p>'}
  </section>`;
}

const PESO_FRASES = {
  ganhar: { bom: 'Bom ritmo para ganhar músculo com pouca gordura.', rapido: 'Subindo rápido: parte pode ser gordura. Diminua um pouco as calorias.',
    lento: 'Subindo devagar: aumente um pouco as calorias.', contrario: 'Seu peso está caindo. Para ganhar, coma mais.' },
  perder: { bom: 'Bom ritmo para perder gordura sem perder músculo.', rapido: 'Caindo rápido: pode perder músculo. Coma um pouco mais.',
    lento: 'Caindo devagar: reduza um pouco as calorias.', contrario: 'Seu peso está subindo. Para perder, coma menos.' },
  manter: { bom: 'Peso estável.', fora: 'Seu peso está mudando: ajuste as calorias.' }
};
// "+0,3" / "−0,3"; o que arredonda para zero sai sem sinal
function comSinal(v) {
  const n = round1(Math.abs(v));
  return (n ? (v > 0 ? '+' : '−') : '') + n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}
// média, ritmo e avaliação do peso (regra em peso.js)
function pesoTendencia(media) {
  const P = window.Peso, obj = S.settings.objetivo, r = P.ritmo(S.body, Date.now());
  const nivel = obj && r ? P.avaliar(r.pctSemana, obj) : null;
  const frase = !obj ? 'Escolha seu objetivo para ver se o ritmo está bom.' : nivel ? PESO_FRASES[obj][nivel] : '';
  const ult = media[media.length - 1];
  return `${ult ? `<p class="peso-media">Média de 7 dias: <b class="num">${fmtNum(round1(toDisp(ult.media)))} ${unit()}</b></p>` : ''}
    <p class="peso-ritmo">${r ? `Ritmo: ${comSinal(toDisp(r.kgSemana))} ${unit()} por semana (${comSinal(r.pctSemana)}% do peso)`
      : 'Registre o peso algumas vezes por semana, por 2 semanas, para ver o ritmo.'}</p>
    <div class="seg">${[['ganhar', 'Ganhar'], ['manter', 'Manter'], ['perder', 'Perder']].map(([k, l]) => `<button class="${k === obj ? 'on' : ''}" data-a="objetivo" data-v="${k}">${l}</button>`).join('')}</div>
    ${frase ? `<p class="peso-aval${nivel === 'bom' ? ' up' : ''}">${frase}</p>` : ''}`;
}

// séries da semana escolhida, com a faixa recomendada; músculo parado há até 4 semanas aparece com 0
function volumeCard(V) {
  const semana = ui.volSemana || 0, w0 = startOfWeek(Date.now());
  // + DAY cai na terça: a semana certa mesmo com horário de verão
  const inicio = atras => startOfWeek(w0 - atras * 7 * DAY + DAY);
  const soma = (de, ate) => V.seriesPorMusculo(S.workouts, de, ate, id => EX(id).muscle || null);
  const atual = soma(inicio(semana), inicio(semana - 1));
  const antes = soma(inicio(semana + 4), inicio(semana));
  const rows = Object.keys({ ...antes, ...atual }).map(m => [m, atual[m] || 0])
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'));
  const max = Math.max(1, ...rows.map(r => r[1]));
  const rotulos = { abaixo: 'abaixo de 10', ok: 'na faixa', acima: 'acima de 20' };
  return `<section class="card vol-card">
    <div class="card-title"><b>Séries por músculo</b></div>
    <div class="seg">${['Esta semana', 'Semana passada'].map((l, i) => `<button class="${semana === i ? 'on' : ''}" data-a="volSemana" data-v="${i}">${l}</button>`).join('')}</div>
    ${rows.length ? rows.map(([m, n]) => {
      const sit = V.situacao(n);
      return `<div class="hbar vol-${sit}"><span>${esc(m)}</span>
      <div class="track"><i style="width:${(n / max * 100).toFixed(0)}%;--c:${window.MUSCLE_COLORS[m] || '#64748b'}"></i></div><b class="num">${n}</b>${V.MUSCULOS_FORA.includes(m) ? '' : `<small>${rotulos[sit]}</small>`}</div>`;
    }).join('') : `<p class="muted">${semana ? 'Nenhuma série nessa semana.' : 'Nenhuma série nesta semana ainda.'}</p>`}
    <p class="muted vol-nota">Faixa recomendada: 10 a 20 séries por semana para cada músculo.</p>
  </section>`;
}

function bodySection() {
  const pts = S.body.slice().sort((a, b) => a.t - b.t);
  const last = pts[pts.length - 1];
  const media = window.Peso ? window.Peso.media7(S.body) : null; // sem peso.js o cartão fica só com os registros
  return `<section class="card">
    <div class="card-title"><b>Peso corporal</b>${last ? `<span class="muted">Atual: <b class="fg">${fmtW(last.kg)} ${unit()}</b></span>` : ''}</div>
    ${lineChart((media || pts).map(p => ({ x: p.t, y: round1(toDisp(media ? p.media : p.kg)) })), v => fmtNum(v) + ' ' + unit())}
    ${media ? pesoTendencia(media) : ''}
    <div class="row gap">
      <input class="input grow" inputmode="decimal" placeholder="Peso hoje (${unit()})" data-f="bodyw" id="bodyw">
      <button class="btn" data-a="addBody">Registrar</button>
    </div>
    ${pts.length ? `<details><summary class="muted">Ver registros (${pts.length})</summary>
      ${pts.slice().reverse().map(p => `<div class="trow"><span class="grow">${fmtDate(p.t, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
      <b>${fmtW(p.kg)} ${unit()}</b><button class="icon-btn" data-a="delBody" data-t="${esc(p.t)}" aria-label="Apagar">${icon('close')}</button></div>`).join('')}
    </details>` : ''}
  </section>`;
}

const VIEWS = { home: viewHome, train: viewTrain, comida: viewComida, exercises: viewExercises, profile: viewProfile };

/* ---------- tela de treino ativo ---------- */
function viewWorkout() {
  const w = S.active;
  return `<header class="whead">
      <button class="icon-btn" data-a="minimize" aria-label="Minimizar treino">${icon('down')}</button>
      <b class="wclock num" data-elapsed aria-label="Tempo de treino">${fmtClock(Date.now() - w.start)}</b>
      <button class="icon-btn danger" data-a="discard" aria-label="Descartar treino">${icon('trash')}</button>
      <button class="btn primary" data-a="finish">Concluir</button>
    </header>
    <input class="title-input" value="${esc(w.name)}" data-f="wname" aria-label="Nome do treino">
    <p class="wsum muted" id="wsum">${workoutSummary(w)}</p>
    ${w.exercises.length ? '' : `<div class="empty card"><div class="empty-ic">${icon('train')}</div><h2>Comece adicionando um exercício</h2></div>`}
    ${w.exercises.map((e, i) => exerciseCard(e, i, 'active')).join('')}
    <button class="btn primary block" data-a="addExercises" data-scope="active">${icon('plus')} Adicionar exercícios</button>
    <button class="btn danger-ghost block" data-a="discard">Descartar treino</button>`;
}

function setLabel(s, n) {
  return s.type === 'W' ? 'A' : s.type === 'D' ? 'D' : s.type === 'F' ? 'F' : String(n);
}

// Aviso de estagnação: as contas ficam em estagnacao.js; sem ele nada aparece.
const DICAS_PARADO = {
  leve: ['Mantenha a carga e tente 1 rep a mais na primeira série.', 'Descanse 2 a 3 minutos entre as séries pesadas.', 'Se continuar parado por mais 2 treinos, faça uma semana mais leve.'],
  forte: ['Faça uma semana mais leve: uns 10% a menos de carga, com as mesmas reps.', 'Depois volte à carga normal, ou troque por uma variação por 4 a 6 semanas.', 'Dormir bem e bater a proteína do dia ajudam a destravar.']
};
// Barra fixa assistida: a carga é a ajuda da máquina (menos é melhor), então não avisa.
function paradoDe(hist, exId) {
  if (/assistid/.test(exId || '')) return null;
  return window.Estagnacao ? window.Estagnacao.estagnacao(hist.map(h => ({ t: h.w.start, sets: h.sets }))) : null;
}
const paradoTitulo = p => `Parado há ${p.sessoes} treinos`;
function paradoCorpo(p) {
  const serie = p.recorde.w ? `${fmtW(p.recorde.w)} ${unit()} × ${p.recorde.r}` : `${p.recorde.r} reps`;
  return `<p>Sem melhorar desde ${fmtDate(p.desde, { day: 'numeric', month: 'short' }).replace(/\.$/, '')}. Sua melhor série é ${serie}.</p>
    <ul class="parado-dicas">${DICAS_PARADO[window.Estagnacao.nivel(p.sessoes)].map(d => `<li>${d}</li>`).join('')}</ul>`;
}

function exerciseCard(e, ei, scope) {
  const ex = EX(e.exId);
  const active = scope === 'active';
  const prev = active ? lastSetsFor(e.exId, ctxOf(S.active)) : [];
  // Meta de hoje pela progressão dupla (progressao.js). Sem a regra carregada, os campos mostram a última vez.
  const prog = progOf(e);
  const allTop = active && PROG ? PROG.progAllTop(prev, prog) : false;
  const parado = active ? paradoDe(exHistory(e.exId, ctxOf(S.active)), e.exId) : null;
  let n = 0;
  const rows = e.sets.map((s, si) => {
    if (s.type === 'N' || !s.type) n++;
    const p = active ? prevForSet(e, si, prev) : null;
    const prevTxt = p ? (ex.kind === 'reps' && !p.w ? `${p.r}` : `${fmtW(p.w || 0)} × ${p.r || 0}`) : '—';
    const t = p && PROG ? PROG.progTarget(p, allTop, prog) : p;
    const phW = t && t.w ? inW(t.w) : (ex.kind === 'reps' ? '' : '0');
    const phR = t && t.r ? t.r : '0';
    // carga em branco conta como a carga da meta (é o que entra ao tocar no ✓)
    const up = p && PROG ? PROG.progUp({ w: s.w ?? (t ? t.w : null), r: s.r }, p) : { w: false, r: false };
    const pr = s.pr && s.pr.length ? `<span class="prb" title="Recorde">${icon('trophy')}</span>` : '';
    return `<div class="swipe"><button class="swipe-del" data-a="delSet" data-scope="${scope}" data-e="${ei}" data-s="${si}" tabindex="-1">${icon('trash')} Remover</button>
    <div class="setrow ${s.done ? 'done' : ''}" data-e="${ei}" data-s="${si}">
      <button class="setlbl t${s.type || 'N'}" data-a="setMenu" data-scope="${scope}" data-e="${ei}" data-s="${si}" aria-label="Série ${setLabel(s, n)}: tipo">${setLabel(s, n)}</button>
      ${active ? `<button class="prev num" data-a="usePrev" data-e="${ei}" data-s="${si}" ${p ? '' : 'disabled'} aria-label="Usar a série anterior">${prevTxt}</button>` : ''}
      <input class="cell num${up.w ? ' up' : ''}" inputmode="decimal" value="${inW(s.w)}" placeholder="${phW}" data-f="w" data-scope="${scope}" data-e="${ei}" data-s="${si}" aria-label="Carga em ${unit()}">
      <input class="cell num${up.r ? ' up' : ''}" inputmode="numeric" value="${s.r ?? ''}" placeholder="${phR}" data-f="r" data-scope="${scope}" data-e="${ei}" data-s="${si}" aria-label="Repetições">
      ${active ? `<button class="chk ${s.done ? 'on' : ''}" data-a="toggleSet" data-e="${ei}" data-s="${si}" aria-label="${s.done ? 'Desmarcar série' : 'Concluir série'}">${icon('check')}</button>${pr}
      <small class="delta" data-delta="${ei}-${si}">${deltaHtml(s, p)}</small>` : ''}
    </div></div>`;
  }).join('');
  return `<section class="card excard" data-scope="${scope}" data-e="${ei}">
    <div class="excard-head">${avatar(ex)}
      <button class="exname grow" data-a="exDetail" data-id="${esc(ex.id)}" data-ctx="${esc(scopeCtx(scope))}">${esc(ex.name)}</button>
      <button class="icon-btn" data-a="exMenu" data-scope="${scope}" data-e="${ei}" aria-label="Opções do exercício">${icon('dots')}</button></div>
    <textarea class="note" rows="1" placeholder="Adicionar observação" data-f="note" data-scope="${scope}" data-e="${ei}">${esc(e.notes || '')}</textarea>
    <div class="exactions">
      <button class="restlink" data-a="restMenu" data-scope="${scope}" data-e="${ei}">${icon('timer')} Descanso ${fmtRest(e.rest ?? S.settings.rest)}</button>
      <button class="restlink proglink" data-a="progMenu" data-scope="${scope}" data-e="${ei}" aria-label="Faixa de repetições: ${progLabel(progOf(e))}">${progLabel(progOf(e))}</button>${parado ? `
      <button class="restlink paradolink" data-a="paradoDicas" data-e="${ei}">${paradoTitulo(parado)}</button>` : ''}
      <button class="restlink addlink" data-a="addSet" data-scope="${scope}" data-e="${ei}">${icon('plus')} Série</button>
    </div>
    <div class="sethead ${active ? '' : 'plain'}" aria-hidden="true"><span>Série</span>${active ? '<span>Última vez</span>' : ''}<span>${ex.kind === 'reps' ? '+' + unit() : unit()}</span><span>Reps</span>${active ? '<span></span>' : ''}</div>
    ${rows}
    <button class="btn ghost block small" data-a="addSet" data-scope="${scope}" data-e="${ei}">${icon('plus')} Adicionar série</button>
  </section>`;
}

function scopeObj(scope) { return scope === 'draft' ? ui.draft : S.active; }
function workoutSummary(w) {
  const n = wSetCount(w);
  return n ? `${n} ${n === 1 ? 'série feita' : 'séries feitas'}, ${fmtVol(wVolume(w))} de volume` : 'Nenhuma série feita ainda';
}
function refreshWorkoutStats() {
  if (!S.active) return;
  const el = $('#wsum');
  if (el) el.textContent = workoutSummary(S.active);
}
// Progresso ao vivo: mais carga (ou mesma carga e mais reps) que a série equivalente da última vez nesta rotina.
function deltaHtml(s, p) {
  if (!p || s.w === null || s.w === undefined) return '';
  const dw = p.w !== null && p.w !== undefined ? round2(toDisp(s.w) - toDisp(p.w)) : 0;
  if (dw > 0) return `${icon('up')}+${fmtNum(dw, 2)} ${unit()}`;
  if (dw === 0 && s.r && p.r && s.r > p.r) { const d = s.r - p.r; return `${icon('up')}+${d} ${d === 1 ? 'rep' : 'reps'}`; }
  return '';
}

/* ---------- iniciar / concluir treino ---------- */
function newSet(type = 'N', w = null, r = null) { return { type, w, r, done: false }; }
function startWorkout(name, exercises, routineId) {
  if (S.active) { toast('Já existe um treino em andamento'); ui.workoutOpen = true; render(); return; }
  S.active = { id: uid(), name, start: Date.now(), routineId: routineId || null, exercises };
  ui.workoutOpen = true; ui.tab = 'home';
  save(); render(); scrollTo(0, 0);
}
function finishWorkout(updateRoutine) {
  const w = S.active;
  const done = clone(w);
  delete done.rest; // timer de descanso não vai para o histórico
  done.end = Date.now();
  done.exercises = done.exercises
    .map(e => ({ ...e, sets: e.sets.filter(s => s.done) }))
    .filter(e => e.sets.length);
  if (!done.exercises.length) { toast('Conclua pelo menos uma série'); return; }
  let updated = '';
  if (updateRoutine && w.routineId) {
    const r = S.routines.find(x => x.id === w.routineId);
    if (r) updated = r.name;
    if (r) r.exercises = w.exercises.map(e => ({ exId: e.exId, rest: e.rest, notes: e.notes || '', prog: e.prog,
      sets: e.sets.map(s => ({ type: s.type, w: s.w, r: s.r })) }));
  }
  S.workouts.push(done);
  // Refaz os recordes com os números finais (a série pode ter sido editada depois de marcada).
  recomputeAllPRs();
  S.active = null; ui.workoutOpen = false; ui.tab = 'home';
  stopRest();
  save(); closeAllModals(); render(); scrollTo(0, 0);
  // O navegador costuma aceitar depois que a pessoa usa o app; tenta de novo ao salvar um treino.
  if (ui.persisted !== true) requestPersist();
  openSummary(done, updated);
}

/* ---------- resumo depois do treino ---------- */
// Janela que abre sempre ao concluir. As contas ficam em resumo.js; sem ele aparecem só os totais.
function openSummary(done, updated) {
  const ant = sortedWorkouts().find(x => x.id !== done.id && ctxOf(x) === ctxOf(done)) || null;
  const r = window.Resumo ? window.Resumo.resumoTreino(done, ant) : {
    volume: wVolume(done), series: wSetCount(done), duracaoMs: done.end - done.start,
    volumeDeltaPct: null, seriesDelta: null, progrediu: [], recordes: []
  };
  const info = { done, r };
  ui.summary = info;
  const names = ids => ids.map(id => `<li>${esc(EX(id).name)}</li>`).join('');
  const signed = v => (v > 0 ? '+' : v < 0 ? '−' : '') + fmtNum(Math.abs(v), 1);
  // sem mudança aparece "igual" (um "0" sozinho parecia "zero séries")
  const delta = (label, v, suffix) => v === null ? '' : `<div><dt>${label}</dt><dd class="num ${v > 0 ? 'up' : ''}">${v === 0 ? 'igual' : signed(v) + suffix}</dd></div>`;
  openModal(() => {
    // Oferece guardar uma cópia agora (só some se o backup é de menos de 12 horas atrás)
    const askBackup = Date.now() - (S.lastBackup || 0) > 12 * 3600 * 1000;
    const deltas = delta('Volume', r.volumeDeltaPct, '%') + delta('Séries', r.seriesDelta, '');
    return sheetHead('Treino salvo') + `<div class="pad stack resumo">
      <dl class="facts"><div><dt>Duração</dt><dd class="num">${fmtDur(r.duracaoMs)}</dd></div>
        <div><dt>Volume</dt><dd class="num">${fmtVol(r.volume)}</dd></div><div><dt>Séries</dt><dd class="num">${r.series}</dd></div></dl>
      ${!ant ? '<p class="muted">Primeira vez desta rotina</p>' : deltas ? `<section><h3>Comparado com a última vez</h3><dl class="facts two">${deltas}</dl></section>` : ''}
      ${r.progrediu.length ? `<section><h3>Você progrediu em</h3><ul class="resumo-up">${names(r.progrediu)}</ul></section>` : ''}
      ${r.recordes.length ? `<section><h3 class="prtxt big-pr">${icon('trophy')}${r.recordes.length === 1 ? 'Recorde' : 'Recordes'}</h3><ul>${names(r.recordes)}</ul></section>` : ''}
      ${updated ? `<p class="okc">${icon('check')}${esc(`Rotina “${updated}” atualizada.`)}</p>` : ''}
      ${askBackup ? `<p class="muted">Seus treinos ficam só neste aparelho. <b class="fg">Se você remover ou reinstalar o app, eles são apagados.</b> Guarde uma cópia no Drive ou no e-mail.</p>
      <button class="btn primary block" data-a="exportData">Salvar backup agora</button>` : ''}
      <button class="btn ${askBackup ? '' : 'primary'} block" data-a="shareSummary">Compartilhar resumo</button>
      <button class="btn ghost block" data-a="closeModal">${askBackup ? 'Agora não' : 'Fechar'}</button></div>`;
  });
}
// Dados do resumo já formatados, para a imagem e para o texto.
function shareData({ done, r }) {
  return {
    nome: done.name || 'Treino', data: fmtDate(done.start, { day: 'numeric', month: 'long', year: 'numeric' }),
    duracao: fmtDur(r.duracaoMs), volume: fmtVol(r.volume), series: r.series,
    delta: r.volumeDeltaPct > 0 ? '+' + fmtNum(r.volumeDeltaPct, 1) + '% de volume' : '',
    recordes: r.recordes.map(id => EX(id).name)
  };
}
// Imagem do resumo. Feita na hora, sem esperar nada: o celular só abre a folha de compartilhar logo após o toque.
function summaryImage(d) {
  const css = getComputedStyle(document.documentElement);
  const color = n => css.getPropertyValue(n).trim();
  const names = d.recordes.slice(0, 6);
  const c = document.createElement('canvas');
  c.width = 1080; c.height = 1080 + (names.length ? 90 + (names.length + (d.recordes.length > 6 ? 1 : 0)) * 64 : 0);
  const g = c.getContext('2d');
  const text = (t, y, size, weight, col) => {
    g.font = `${weight} ${size}px Archivo, system-ui, sans-serif`;
    g.fillStyle = col; g.fillText(t, 80, y, c.width - 160);
  };
  g.fillStyle = color('--bg'); g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = color('--accent'); g.fillRect(80, 80, 96, 12);
  text(d.nome, 210, 76, 800, color('--fg'));
  text(d.data, 270, 36, 500, color('--muted'));
  [['Duração', d.duracao], ['Volume', d.volume], ['Séries', String(d.series)]].forEach(([label, value], i) => {
    const y = 390 + i * 190;
    text(label, y, 34, 500, color('--muted'));
    text(value, y + 100, 100, 800, color('--fg'));
  });
  if (d.delta) text(d.delta + ' em relação à última vez', 940, 36, 600, color('--up'));
  let y = 1040;
  if (names.length) {
    text(d.recordes.length === 1 ? 'Recorde' : 'Recordes', y, 44, 800, color('--gold'));
    for (const n of names) text(n, y += 64, 38, 500, color('--fg'));
    if (d.recordes.length > 6) text(`e mais ${d.recordes.length - 6}`, y += 64, 34, 500, color('--muted'));
  }
  text('Fit Training', c.height - 60, 32, 700, color('--accent-text'));
  const bytes = atob(c.toDataURL('image/png').split(',')[1]);
  const buf = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) buf[i] = bytes.charCodeAt(i);
  return new Blob([buf], { type: 'image/png' });
}
async function shareSummary() {
  if (!ui.summary) return;
  const d = shareData(ui.summary);
  const touch = matchMedia('(pointer: coarse)').matches;
  let blob = null;
  try { blob = summaryImage(d); } catch (e) { /* sem imagem: vai o texto */ }
  const name = `fit-training-resumo-${new Date(ui.summary.done.start).toISOString().slice(0, 10)}.png`;
  try {
    if (blob && touch) {
      const file = new File([blob], name, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: d.nome }); return; }
    }
    if (blob) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast('Imagem baixada', 'check');
      return;
    }
    const text = window.Resumo ? window.Resumo.textoResumo(d) : `${d.nome}: ${d.duracao}, ${d.volume}, ${d.series} séries`;
    if (navigator.share) { await navigator.share({ title: d.nome, text }); return; }
    await navigator.clipboard.writeText(text);
    toast('Resumo copiado', 'check');
  } catch (err) {
    if (!err || err.name !== 'AbortError') toast('Não deu para compartilhar'); // AbortError: a pessoa cancelou
  }
}

// O que o treino tem de diferente da rotina: exercícios adicionados, removidos, número de séries e ordem.
function routineChanges(w, r) {
  const count = list => list.reduce((m, e) => { m[e.exId] = (m[e.exId] || 0) + 1; return m; }, {});
  const cr = count(r.exercises), cw = count(w.exercises), out = [];
  for (const id in cw) for (let i = 0; i < cw[id] - (cr[id] || 0); i++) out.push({ kind: 'add', text: 'Adicionado: ' + EX(id).name });
  for (const id in cr) for (let i = 0; i < cr[id] - (cw[id] || 0); i++) out.push({ kind: 'del', text: 'Removido: ' + EX(id).name });
  const seen = {};
  for (const e of w.exercises) {
    const k = seen[e.exId] = (seen[e.exId] || 0) + 1;
    const re = r.exercises.filter(x => x.exId === e.exId)[k - 1];
    if (re && re.sets.length !== e.sets.length) out.push({ kind: 'mod', text: `${EX(e.exId).name}: ${re.sets.length} → ${e.sets.length} séries` });
    if (re && JSON.stringify(progOf(re)) !== JSON.stringify(progOf(e))) out.push({ kind: 'mod', text: `${EX(e.exId).name}: faixa ${progLabel(progOf(e))}` });
  }
  const same = w.exercises.filter(e => cr[e.exId]).map(e => e.exId).join();
  const orig = r.exercises.filter(e => cw[e.exId]).map(e => e.exId).join();
  if (same !== orig) out.push({ kind: 'mod', text: 'Nova ordem dos exercícios' });
  return out;
}

/* ---------- timer de descanso ---------- */
// O timer fica salvo no treino ativo: se o celular fechar o app no meio do descanso, ele volta de onde estava.
let rest = null;
function runRest(end, total) {
  if (rest) clearInterval(rest.iv);
  rest = { end, total };
  rest.iv = setInterval(tickRest, 250);
  renderRestBar();
}
function keepRest() {
  if (!S.active || !rest) return;
  // ei/si (opcionais): a série marcada que começou este descanso
  S.active.rest = { end: rest.end, total: rest.total, ...posOfSet(rest.after) };
  save();
}
function startRest(sec) {
  stopRest();
  if (!sec) return;
  runRest(Date.now() + sec * 1000, sec);
  keepRest();
}
function stopRest() {
  if (rest) clearInterval(rest.iv);
  rest = null;
  if (S.active && S.active.rest) { delete S.active.rest; save(); }
  renderRestBar();
}
function tickRest() {
  if (!rest) return;
  if (Date.now() >= rest.end) {
    // se o descanso acabou há muito tempo (app estava fechado), só encerra, sem apitar
    const late = Date.now() - rest.end > 30000;
    stopRest();
    if (!late) { beep(); toast('Descanso terminado'); }
    return;
  }
  renderRestBar();
}
function renderRestBar() {
  const el = $('#restbar');
  if (!el) return;
  if (!rest) { el.hidden = true; el.innerHTML = ''; return; }
  const left = rest.end - Date.now();
  const pct = Math.max(0, Math.min(100, left / (rest.total * 1000) * 100));
  if (el.hidden || !el.firstChild) {
    el.hidden = false;
    el.innerHTML = `<div class="rest-track"><i></i></div>
      ${PROX ? '<button class="rest-next" data-a="restNext"><span></span><span></span></button>' : ''}<div class="rest-row">
      <div class="rest-info"><small>Descanso</small><b class="rest-time num" role="timer"></b></div>
      <button class="btn rest-btn num" data-a="restAdj" data-d="-15" aria-label="Menos 15 segundos">−15</button>
      <button class="btn rest-btn num" data-a="restAdj" data-d="15" aria-label="Mais 15 segundos">+15</button>
      <button class="btn primary rest-btn" data-a="restSkip">Pular</button></div>`;
  }
  el.querySelector('.rest-track i').style.width = pct + '%';
  el.querySelector('.rest-time').textContent = fmtClock(left + 999);
  renderRestNext(el.querySelector('.rest-next'));
}

/* próxima série (regra em proxima.js) */
const PROX = window.Proxima || null;
function posOfSet(s) {
  const list = S.active && s ? S.active.exercises : [];
  for (let ei = 0; ei < list.length; ei++) {
    const si = list[ei].sets.indexOf(s);
    if (si >= 0) return { ei, si };
  }
  return null;
}
function nextAfterRest() {
  if (!PROX || !S.active) return null;
  const at = posOfSet(rest && rest.after);
  if (at && !rest.after.done) return at; // desmarcou a série durante o descanso: ela é a próxima
  return PROX.proximaSerie(S.active.exercises, at ? at.ei : -1, at ? at.si : -1);
}
function renderRestNext(btn) {
  if (!btn) return;
  const pos = nextAfterRest();
  let p = { inicio: 'Todas as séries feitas', fim: '' };
  if (pos) {
    const e = S.active.exercises[pos.ei], s = e.sets[pos.si], ex = EX(e.exId);
    // mesma conta dos placeholders em exerciseCard
    const prev = lastSetsFor(e.exId, ctxOf(S.active));
    const last = prevForSet(e, pos.si, prev);
    const t = last && PROG ? PROG.progTarget(last, PROG.progAllTop(prev, progOf(e)), progOf(e)) : last;
    const v = PROX.valores(s, t);
    const n = e.sets.slice(0, pos.si + 1).filter(x => x.type === 'N' || !x.type).length;
    p = PROX.partes({ nome: ex.name, tipo: s.type, n, w: v.w, r: v.r, carga: inW(v.w), pesoCorporal: ex.kind === 'reps', unidade: unit() });
  }
  btn.disabled = !pos;
  const [a, b] = btn.children;
  if (a.textContent !== p.inicio) a.textContent = p.inicio;
  if (b.textContent !== p.fim) b.textContent = p.fim;
}
function showSet(pos) {
  const row = pos && document.querySelector(`#view .setrow[data-e="${pos.ei}"][data-s="${pos.si}"]`);
  if (!row) return;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 'auto' em vez de 'instant': navegadores antigos não conhecem 'instant' e dariam erro
  row.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' });
}
let audioCtx = null;
// iPhone e Chrome só liberam o som se ele for "ligado" num toque da pessoa. O bipe toca depois,
// num timer, então o áudio é preparado quando a série é marcada (que é um toque).
function unlockAudio() {
  if (!S.settings.sound) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch (e) { /* áudio indisponível */ }
}
function beep() {
  if (navigator.vibrate) try { navigator.vibrate([200, 100, 200]); } catch (e) { /* ignorado */ }
  if (!S.settings.sound) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    [0, 0.25, 0.5].forEach(t => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(audioCtx.destination);
      g.gain.setValueAtTime(0.25, audioCtx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + t + 0.18);
      o.start(audioCtx.currentTime + t); o.stop(audioCtx.currentTime + t + 0.2);
    });
  } catch (e) { /* áudio indisponível */ }
}

/* ---------- recordes ao vivo ---------- */
function checkPR(ei, si) {
  const e = S.active.exercises[ei], s = e.sets[si];
  s.pr = [];
  if (!working(s) || !s.r) return;
  const hist = exHistory(e.exId, ctxOf(S.active)); // recorde comparado só com esta rotina
  if (!hist.length) return; // primeira vez: sem comparação
  const past = [];
  for (const h of hist) past.push(...h.sets);
  for (const [i, x] of e.sets.entries()) if (i !== si && x.done) past.push(x);
  const r = recordsFrom(past);
  const w = s.w || 0;
  if (w > r.maxW && w > 0) s.pr.push('Maior peso');
  if (e1rm(w, s.r) > r.best1rm && w > 0) s.pr.push('Melhor 1RM estimado');
  if (w * s.r > r.bestVol && w > 0) s.pr.push('Maior volume na série');
  if (EX(e.exId).kind === 'reps' && !w && s.r > r.maxReps) s.pr.push('Mais repetições');
  if (s.pr.length) toast('Recorde: ' + s.pr.join(', ').toLowerCase(), 'trophy');
}

/* ---------- modais ---------- */
function openModal(renderFn) { ui.modals.push(renderFn); renderModals(); }
function closeModal() { ui.modals.pop(); renderModals(); }
function closeAllModals() { ui.modals = []; renderModals(); }
// Só cria ou remove a janela do topo. Antes, abrir um menu redesenhava todas as janelas abertas:
// a de baixo voltava ao começo (perdia a rolagem) e a animação de abrir se repetia.
// full = true atualiza o conteúdo de todas, mantendo a rolagem (usado depois de mudar dados).
function renderModals(full) {
  const root = $('#modal-root');
  document.body.classList.toggle('modal-open', ui.modals.length > 0);
  while (root.children.length > ui.modals.length * 2) root.lastElementChild.remove();
  ui.modals.forEach((fn, i) => {
    let sheet = root.children[i * 2 + 1];
    if (!sheet) {
      const bd = document.createElement('div');
      bd.className = 'backdrop'; bd.dataset.a = 'backdrop'; bd.style.zIndex = 50 + i * 2;
      sheet = document.createElement('div');
      sheet.className = 'sheet'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true');
      sheet.style.zIndex = 51 + i * 2;
      root.append(bd, sheet);
      fillSheet(sheet, fn);
    } else if (full || sheet._fn !== fn) fillSheet(sheet, fn);
  });
}
function fillSheet(sheet, fn) {
  const y = sheet.scrollTop;
  sheet.innerHTML = fn(); sheet._fn = fn;
  sheet.scrollTop = y;
  sheet.querySelectorAll('textarea.note').forEach(autoGrow);
}
function rerenderTopModal() {
  const sheets = document.querySelectorAll('#modal-root .sheet');
  const top = sheets[sheets.length - 1];
  if (top) fillSheet(top, ui.modals[ui.modals.length - 1]);
}
function sheetHead(title, right = '') {
  return `<div class="sheet-head"><button class="icon-btn" data-a="closeModal" aria-label="Fechar">${icon('close')}</button>
    <b class="grow center">${title}</b>${right || '<span class="icon-btn"></span>'}</div>`;
}
function menu(title, items) {
  openModal(() => sheetHead(esc(title)) + `<div class="menu">${items.map((it, i) =>
    `<button class="menu-item ${it.danger ? 'danger' : ''}" data-a="menuPick" data-i="${i}">${esc(it.label)}</button>`).join('')}</div>`);
  ui.menuItems = items;
}
function confirmBox(title, text, okLabel, onOk, danger = true) {
  ui.confirmOk = onOk;
  openModal(() => sheetHead(esc(title)) + `<p class="pad">${esc(text)}</p>
    <div class="row gap pad"><button class="btn grow" data-a="closeModal">Cancelar</button>
    <button class="btn grow ${danger ? 'danger' : 'primary'}" data-a="confirmOk">${esc(okLabel)}</button></div>`);
}

let toastTimer;
function toast(msg, ic) {
  const r = $('#toast-root');
  r.innerHTML = `<div class="toast ${ic ? 'has-ic t-' + ic : ''}">${ic ? icon(ic) : ''}<span>${esc(msg)}</span></div>`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { r.innerHTML = ''; }, 2800);
}

/* ---------- seletor de exercícios ---------- */
// single: escolhe um exercício só (meta de carga, trocar exercício)
function openPicker(onDone, single) {
  ui.pick = { q: '', m: '', sel: [], onDone, single: !!single };
  openModal(pickerView);
}
function pickerView() {
  const p = ui.pick;
  return sheetHead(p.single ? 'Escolher exercício' : 'Adicionar exercícios', `<button class="btn primary small" data-a="pickDone" ${p.sel.length ? '' : 'disabled'}>${p.single ? 'Escolher' : 'Adicionar' + (p.sel.length ? ' (' + p.sel.length + ')' : '')}</button>`) +
    `<label class="search">${icon('search')}<input type="search" placeholder="Buscar exercício" value="${esc(p.q)}" data-f="pickq" autocomplete="off"></label>
    ${muscleChips(p.m, 'pickMuscle')}
    <div class="list" id="picklist">${pickRows()}</div>`;
}
function pickRows() {
  const p = ui.pick;
  const list = filterExercises(p.q, p.m);
  const create = `<button class="exrow create" data-a="pickCreate"><span class="avatar plus">${icon('plus')}</span>
    <span class="grow"><b>${p.q.trim() ? `Criar “${esc(p.q.trim())}”` : 'Criar exercício'}</b><small class="muted">Não achou o seu? Crie e ele já entra no treino</small></span></button>`;
  if (!list.length) return create;
  return create + list.map(e => {
    const i = p.sel.indexOf(e.id);
    return `<button class="exrow ${i >= 0 ? 'sel' : ''}" data-a="pickToggle" data-id="${esc(e.id)}">${avatar(e)}
      <span class="grow"><b>${esc(e.name)}</b><small class="muted">${exMeta(e)}</small></span>
      ${i >= 0 ? `<span class="selnum">${i + 1}</span>` : ''}</button>`;
  }).join('');
}

/* ---------- detalhes ---------- */
// Progressão do exercício: a melhor série de agora contra a de N meses atrás, e o gráfico da métrica escolhida.
// As contas ficam em historico.js; sem ele a tela mostra só o gráfico de 1RM, como antes.
const HIST = window.Historico || null;
const PERIODOS = [[1, '1 mês'], [3, '3 meses'], [6, '6 meses'], [12, '1 ano'], [0, 'Tudo']];
function progressoHtml(hist, exId) {
  const p = HIST.progresso(hist.map(h => ({ t: h.w.start, sets: h.sets })), null);
  if (!p) return '';
  const semCarga = !p.treinos.some(h => h.melhor.w > 0); // só peso corporal: compara as reps
  const metricas = semCarga ? [['reps', 'Reps']] : [['carga', 'Carga'], ['reps', 'Reps'], ['1rm', '1RM']];
  const m = metricas.some(([k]) => k === ui.exMetrica) ? ui.exMetrica : metricas[0][0];
  const meses = PERIODOS.some(([k]) => k === ui.exPeriodo) ? ui.exPeriodo : 3;
  const corte = new Date(); corte.setMonth(corte.getMonth() - meses);
  const q = meses ? HIST.progresso(hist.map(h => ({ t: h.w.start, sets: h.sets })), corte.getTime()) : p;
  const ano = new Date().getFullYear();
  const dia = t => fmtDate(t, new Date(t).getFullYear() === ano ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
  const serie = x => semCarga || !x.w ? `${x.r} reps` : `${fmtW(x.w)} ${unit()} × ${x.r}`;
  const sinal = (v, casas, suf) => Math.abs(v) < 0.005 ? 'igual' : (v > 0 ? '+' : '−') + fmtNum(Math.abs(v), casas) + suf;
  let cmp = '<p class="muted">Faça este exercício mais uma vez para comparar.</p>';
  if (q.antes) {
    const a = q.antes, b = q.agora, difs = [];
    if (!semCarga) difs.push(['Carga', toDisp(b.w) - toDisp(a.w), 2, ' ' + unit()]);
    difs.push(['Reps', b.r - a.r, 0, '']);
    if (!semCarga && a.e1rm) difs.push(['1RM est.', (b.e1rm / a.e1rm - 1) * 100, 0, '%']);
    else difs.push(['Treinos', q.treinos.length, 0, '']); // treinos no período, contando os dois comparados
    const fatos = difs.map(([k, v, c, s]) => k === 'Treinos'
      ? `<div><dt>Treinos</dt><dd class="num">${v}</dd></div>`
      : `<div><dt>${k}</dt><dd class="num ${v > 0.005 ? 'up' : ''}">${sinal(v, c, s)}</dd></div>`).join('');
    cmp = `<div class="prog-par">
        <div><small class="muted">${dia(a.t)}</small><b class="num">${serie(a)}</b></div>
        <div><small class="muted">${dia(b.t)}</small><b class="num">${serie(b)}</b></div></div>
      <dl class="facts${difs.length === 3 ? '' : ' two'}">${fatos}</dl>`;
  }
  const titulo = { carga: 'Carga da melhor série', reps: 'Reps da melhor série', '1rm': '1RM estimado' }[m];
  const pts = HIST.pontos(q.treinos, m).map(x => ({ x: x.x, y: m === 'reps' ? x.y : round1(toDisp(x.y)) }));
  const fmtY = m === 'reps' ? v => fmtNum(v, 0) + ' reps' : v => fmtNum(v) + ' ' + unit();
  const parado = paradoDe(hist, exId);
  return `<h3 class="sec">Progressão</h3>
    ${parado ? `<section class="card parado"><b>${paradoTitulo(parado)}</b>${paradoCorpo(parado)}</section>` : ''}
    <div class="seg prog-periodo">${PERIODOS.map(([k, l]) => `<button class="${k === meses ? 'on' : ''}" data-a="exPeriodo" data-v="${k}">${l}</button>`).join('')}</div>
    <section class="card prog">${cmp}</section>
    ${metricas.length > 1 ? `<div class="seg">${metricas.map(([k, l]) => `<button class="${k === m ? 'on' : ''}" data-a="exMetrica" data-v="${k}">${l}</button>`).join('')}</div>` : ''}
    <p class="prog-tit muted small">${titulo}</p>
    <div class="prog-chart">${lineChart(pts, fmtY)}</div>`;
}
function exDetailView(id) {
  const ex = EX(id);
  // escolha da rotina: cada uma tem seus números; "Todas" junta tudo
  const ctxs = exContexts(id);
  if (ui.detailCtx && !ctxs.includes(ui.detailCtx)) ctxs.unshift(ui.detailCtx);
  const ctx = ui.detailCtx || '';
  const rec = exRecords(id, ctx);
  const hist = exHistory(id, ctx);
  const pts = hist.slice().reverse().map(h => ({ x: h.w.start, y: round1(toDisp(Math.max(...h.sets.filter(working).map(s => e1rm(s.w || 0, s.r || 0)), 0))) })).filter(p => p.y > 0);
  const isReps = ex.kind === 'reps';
  const chips = ctxs.length > 1 ? `<div class="chips">${ctxs.concat('').map(c =>
    `<button class="chip ${c === ctx ? 'on' : ''}" data-a="detailCtx" data-ctx="${esc(c)}">${esc(ctxLabel(c))}</button>`).join('')}</div>` : '';
  return sheetHead(esc(ex.name)) + `<div class="pad">
    ${hasImg(ex) ? `<div class="exdemo" aria-label="Demonstração do exercício"><img src="img/ex/${ex.id}-0.jpg" alt="Posição inicial"><img src="img/ex/${ex.id}-1.jpg" alt="Posição final"></div>` : ''}
    <p class="muted">${exMeta(ex)}</p>
    ${chips}
    ${ctx && ctxs.length <= 1 && hist.length ? `<p class="muted small">Números da rotina “${esc(ctxLabel(ctx))}”.</p>` : ''}
    <dl class="facts two">
      ${isReps ? `<div><dt>Mais repetições</dt><dd class="num">${rec.maxReps || '—'}</dd></div>` : ''}
      <div><dt>Maior carga</dt><dd class="num">${rec.maxW ? fmtW(rec.maxW) + ' ' + unit() : '—'}</dd></div>
      <div><dt>1RM estimado</dt><dd class="num">${rec.best1rm ? fmtW(rec.best1rm) + ' ' + unit() : '—'}</dd></div>
      <div><dt>Melhor série em volume</dt><dd class="num">${rec.bestVol ? fmtVol(rec.bestVol) : '—'}</dd></div>
      <div><dt>Treinos</dt><dd class="num">${rec.sessions}</dd></div>
    </dl>
    ${HIST ? progressoHtml(hist, id) : isReps && !rec.maxW ? '' : `<h3 class="sec">1RM estimado por treino</h3>${lineChart(pts, v => fmtNum(v) + ' ' + unit())}`}
    <h3 class="sec">Histórico</h3>
    ${hist.length ? hist.slice(0, 20).map(h => `<div class="card hist"><b>${esc(h.w.name)}</b> <small class="muted">${fmtDate(h.w.start)}</small>
      <ol>${h.sets.map(s => `<li class="${s.type === 'W' ? 'muted' : ''}">${s.type === 'W' ? 'Aquec.: ' : ''}${isReps && !s.w ? '' : fmtW(s.w || 0) + ' ' + unit() + ' × '}${s.r || 0}${isReps && !s.w ? ' reps' : ''}${s.pr && s.pr.length ? ` <span class="prtxt" title="Recorde">${icon('trophy')}</span>` : ''}</li>`).join('')}</ol></div>`).join('')
      : `<p class="muted">${ctx ? 'Você ainda não fez este exercício nesta rotina.' : 'Você ainda não fez este exercício.'}</p>`}
    ${ex.custom ? `<button class="btn block" data-a="editExercise" data-id="${esc(ex.id)}">${icon('edit')} Editar exercício</button>` : ''}
  </div>`;
}

function workoutDetailView(id) {
  const w = S.workouts.find(x => x.id === id);
  if (!w) return sheetHead('Treino') + '<p class="pad muted">Treino não encontrado.</p>';
  return sheetHead(esc(w.name), `<button class="icon-btn" data-a="workoutMenu" data-id="${esc(w.id)}" aria-label="Opções">${icon('dots')}</button>`) + `<div class="pad">
    <p class="muted">${fmtDate(w.start)}, às ${new Date(w.start).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p>
    <dl class="facts">
      <div><dt>Duração</dt><dd class="num">${fmtDur(w.end - w.start)}</dd></div>
      <div><dt>Volume</dt><dd class="num">${fmtVol(wVolume(w))}</dd></div>
      <div><dt>Séries</dt><dd class="num">${wSetCount(w)}</dd></div>
    </dl>
    ${w.exercises.map(e => {
      const ex = EX(e.exId); let n = 0;
      return `<div class="card hist">${avatar(ex)} <b>${esc(ex.name)}</b>
      ${e.notes ? `<p class="muted">${esc(e.notes)}</p>` : ''}
      <div class="dsets">${e.sets.map(s => { if (s.type === 'N' || !s.type) n++; return `<div><span class="setlbl t${s.type || 'N'}">${setLabel(s, n)}</span>
        <span class="grow num">${ex.kind === 'reps' && !s.w ? s.r + ' reps' : fmtW(s.w || 0) + ' ' + unit() + ' × ' + (s.r || 0)}</span>
        ${s.pr && s.pr.length ? `<small class="prtxt">${icon('trophy')}${esc(s.pr.join(', '))}</small>` : ''}</div>`; }).join('')}</div></div>`;
    }).join('')}
  </div>`;
}

/* ---------- editor de rotina ---------- */
function openRoutineEditor(r) {
  ui.draft = r ? clone(r) : { id: null, name: '', exercises: [] };
  openModal(routineEditorView);
}
function routineEditorView() {
  const d = ui.draft;
  return sheetHead(d.id ? 'Editar rotina' : 'Nova rotina', `<button class="btn primary small" data-a="saveRoutine">Salvar</button>`) + `<div class="pad">
    <input class="title-input" placeholder="Nome da rotina" value="${esc(d.name)}" data-f="rname">
    ${d.exercises.map((e, i) => exerciseCard(e, i, 'draft')).join('')}
    <button class="btn primary block" data-a="addExercises" data-scope="draft">${icon('plus')} Adicionar exercícios</button>
  </div>`;
}

/* ---------- editar treino salvo ---------- */
function toLocalInput(t) { const d = new Date(t - new Date(t).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); }
function openWorkoutEditor(w) {
  ui.draft = clone(w);
  ui.draft._dur = Math.max(1, Math.round((w.end - w.start) / 60000));
  openModal(workoutEditorView);
}
function workoutEditorView() {
  const d = ui.draft;
  return sheetHead('Editar treino', `<button class="btn primary small" data-a="saveWorkoutEdit">Salvar</button>`) + `<div class="pad">
    <input class="title-input" placeholder="Nome do treino" value="${esc(d.name)}" data-f="rname">
    <div class="grid2 fields">
      <label class="field"><span>Data e hora</span><input class="input" type="datetime-local" value="${toLocalInput(d.start)}" data-f="wstart"></label>
      <label class="field"><span>Duração (min)</span><input class="input" inputmode="numeric" value="${d._dur}" data-f="wdur"></label>
    </div>
    ${d.exercises.map((e, i) => exerciseCard(e, i, 'draft')).join('')}
    <button class="btn primary block" data-a="addExercises" data-scope="draft">${icon('plus')} Adicionar exercícios</button>
  </div>`;
}

/* ---------- configurações ---------- */
function settingsView() {
  const st = S.settings;
  return sheetHead('Configurações') + `<div class="pad stack">
    <div class="trow"><span class="grow">Unidade de peso</span>
      <div class="seg inline"><button class="${st.unit === 'kg' ? 'on' : ''}" data-a="setUnit" data-u="kg">kg</button><button class="${st.unit === 'lb' ? 'on' : ''}" data-a="setUnit" data-u="lb">lb</button></div></div>
    <div class="trow"><span class="grow">Descanso padrão</span><button class="btn small" data-a="defaultRest">${fmtRest(st.rest)}</button></div>
    <div class="trow"><span class="grow">Peso da barra (${unit()})</span><input class="cell" inputmode="decimal" value="${inW(st.bar)}" data-f="bar"></div>
    <div class="trow"><span class="grow">Som ao fim do descanso</span><button class="toggle ${st.sound ? 'on' : ''}" data-a="toggleSound" aria-label="Som"><i></i></button></div>
    <div class="trow"><span class="grow">Manter a tela ligada no treino</span><button class="toggle ${st.keepAwake ? 'on' : ''}" data-a="toggleAwake" aria-label="Manter a tela ligada"><i></i></button></div>
    <div class="trow"><span class="grow">Armazenamento dos dados<small class="muted">Protege contra limpeza automática do navegador</small></span>
      ${ui.persisted === true ? persistLabel() : `<button class="btn small" data-a="persist">${ui.persisted === 'unsupported' ? 'Não suportado' : 'Pedir de novo'}</button>`}</div>
    ${ui.persisted === false ? '<p class="muted small">O navegador ainda não autorizou. Instale o app na tela inicial e use por alguns dias; ele tenta de novo sozinho.</p>' : ''}
    <hr>
    <div class="trow"><span class="grow">Cópia na nuvem (GitHub)<small class="muted" id="nuvemcurto">${esc(nuvemStatus(NUV && nuvemCfg()))}</small></span><button class="btn small" data-a="nuvem">${NUV && nuvemCfg() ? 'Abrir' : 'Ligar'}</button></div>
    <button class="btn block" data-a="exportData">Exportar backup (JSON)</button>
    <label class="btn block">Importar backup<input type="file" accept="application/json,.json" hidden data-f="import"></label>
    <button class="btn block" data-a="seedDemo">Carregar dados de exemplo</button>
    ${hasPrev() ? '<button class="btn block" data-a="restorePrev">Desfazer última importação ou limpeza</button>' : ''}
    <p class="muted small">${S.lastBackup ? 'Último backup: ' + fmtDate(S.lastBackup, { day: 'numeric', month: 'long', year: 'numeric' }) : 'Nenhum backup feito ainda.'}</p>
    <button class="btn danger-ghost block" data-a="wipe">Apagar todos os dados</button>
    <p class="muted small">Seus dados ficam só neste aparelho. <b class="fg">Remover ou reinstalar o app apaga tudo</b>, então faça backup toda semana. Fotos e alimentação têm backup próprio: em Perfil → Evolução e em Comida → engrenagem.</p>
  </div>`;
}

function plateView(targetKg) {
  const bar = S.settings.bar || 20;
  const plates = unit() === 'lb' ? [45, 35, 25, 10, 5, 2.5] : [25, 20, 15, 10, 5, 2.5, 1.25];
  const target = round2(toDisp(targetKg || 0)), barD = round2(toDisp(bar));
  let side = (target - barD) / 2;
  const out = [];
  if (side > 0) for (const p of plates) while (side + 1e-9 >= p) { out.push(p); side -= p; }
  return sheetHead('Calculadora de anilhas') + `<div class="pad">
    <div class="row gap"><input class="input grow" inputmode="decimal" placeholder="Peso total (${unit()})" value="${target || ''}" data-f="plate" id="platein">
    <button class="btn" data-a="plateCalc">Calcular</button></div>
    <p class="muted">Barra de ${fmtNum(barD)} ${unit()}. Anilhas de cada lado:</p>
    <div class="plates">${out.length ? out.map(p => `<span class="plate" style="--h:${30 + p * (unit() === 'lb' ? 1.4 : 2.6)}px">${fmtNum(p, 2)}</span>`).join('') : '<span class="muted">Só a barra.</span>'}</div>
    ${side > 0.01 ? `<p class="muted">Sobra ${fmtNum(side * 2, 2)} ${unit()} que não fecha com as anilhas.</p>` : ''}
  </div>`;
}

/* ---------- dados de exemplo ---------- */
function seedDemo() {
  const now = Date.now();
  const plan = [
    ['Push', [['supino-reto-barra', 60, 8], ['supino-inclinado-halter', 22, 10], ['elevacao-lateral', 8, 15], ['triceps-corda', 25, 12]]],
    ['Pull', [['puxada-frente', 55, 10], ['remada-curvada', 50, 8], ['face-pull', 20, 15], ['rosca-alternada', 12, 10]]],
    ['Legs', [['agachamento-livre', 80, 6], ['leg-press', 160, 10], ['stiff', 60, 10], ['panturrilha-pe', 60, 12]]]
  ];
  const ws = [];
  let k = 0;
  for (let d = 42; d >= 1; d--) {
    if ([1, 3, 5].indexOf(new Date(now - d * DAY).getDay()) < 0) continue;
    const [name, exs] = plan[k % 3];
    const prog = Math.floor(k / 3);
    const start = startOfDay(now - d * DAY) + 18 * 3600000 + (k % 4) * 600000;
    ws.push({ id: uid(), name, start, end: start + (50 + (k % 5) * 6) * 60000, routineId: null,
      exercises: exs.map(([exId, w, r]) => ({ exId, notes: '', rest: 90,
        sets: [newSet('W', round1(w * 0.5), 10), ...[0, 1, 2].map(i => ({ type: 'N', w: w + prog * 2.5, r: r - (i === 2 ? 1 : 0), done: true }))]
          .map(s => ({ ...s, done: true })) })) });
    k++;
  }
  S.workouts = S.workouts.concat(ws);
  recomputeAllPRs();
  if (!S.body.length) for (let i = 0; i < 8; i++) S.body.push({ t: startOfDay(now - (49 - i * 7) * DAY), kg: round1(82 - i * 0.4 + (i % 2) * 0.3) });
  if (!S.routines.length) addTemplate(0), addTemplate(1), addTemplate(2);
  save(); closeAllModals(); ui.tab = 'home'; render();
  toast('Dados de exemplo carregados');
}
function addTemplate(i) {
  const t = window.TEMPLATES[i];
  S.routines.push({ id: uid(), name: t.name, exercises: t.ex.map(([exId, sets, r]) => ({ exId, rest: null, notes: '',
    sets: Array.from({ length: sets }, () => ({ type: 'N', w: null, r })) })) });
}

// Anima a entrada da tela só na troca de aba (não a cada série marcada).
let enterTimer;
function animateIn() {
  const v = $('#view');
  v.classList.remove('enter'); void v.offsetWidth; v.classList.add('enter');
  clearTimeout(enterTimer); enterTimer = setTimeout(() => v.classList.remove('enter'), 700);
}

/* ---------- ações (cliques) ---------- */
const A = {
  tab(el) { ui.tab = el.dataset.id; if (ui.tab === 'comida') ui.comidaDia = null; render(); scrollTo(0, 0); animateIn(); },
  openWorkout() { ui.workoutOpen = true; render(); scrollTo(0, 0); },
  minimize() { ui.workoutOpen = false; render(); },
  startEmpty() { startWorkout(defaultWorkoutName(), []); },
  startRoutine(el) {
    const r = S.routines.find(x => x.id === el.dataset.id);
    if (!r) return;
    startWorkout(r.name, r.exercises.map(e => ({ exId: e.exId, notes: e.notes || '', rest: e.rest, prog: e.prog,
      sets: startSets(e, 'r:' + r.id) })), r.id);
  },
  seedDemo() { seedDemo(); },
  addTemplate(el) { addTemplate(+el.dataset.i); save(); render(); toast('Rotina adicionada'); },
  newRoutine() { openRoutineEditor(null); },
  routineMenu(el) {
    const r = S.routines.find(x => x.id === el.dataset.id);
    if (!r) return;
    menu(r.name, [
      { label: 'Editar rotina', fn: () => { closeModal(); openRoutineEditor(r); } },
      { label: 'Duplicar', fn: () => { const c = clone(r); c.id = uid(); c.name += ' (cópia)'; S.routines.push(c); save(); closeModal(); render(); } },
      { label: 'Apagar rotina', danger: true, fn: () => { closeModal(); confirmBox('Apagar rotina?', `“${r.name}” será apagada.`, 'Apagar', () => { S.routines = S.routines.filter(x => x !== r); save(); render(); }); } }
    ]);
  },
  saveRoutine() {
    const d = ui.draft;
    if (!d.name.trim()) { toast('Dê um nome para a rotina'); return; }
    if (!d.exercises.length) { toast('Adicione pelo menos um exercício'); return; }
    d.exercises.forEach(e => e.sets.forEach(s => { delete s.done; delete s.pr; }));
    if (d.id) { const i = S.routines.findIndex(x => x.id === d.id); S.routines[i] = d; }
    else { d.id = uid(); S.routines.push(d); }
    ui.draft = null; save(); closeModal(); render(); toast('Rotina salva');
  },
  saveWorkoutEdit() {
    const d = ui.draft;
    const out = clone(d);
    out.name = (out.name || '').trim() || 'Treino';
    out.exercises = out.exercises
      .map(e => ({ ...e, sets: e.sets.filter(s => s.r > 0).map(s => ({ ...s, done: true })) }))
      .filter(e => e.sets.length);
    if (!out.exercises.length) { toast('O treino precisa de pelo menos uma série com repetições'); return; }
    if (out.start > Date.now()) { toast('A data não pode ser no futuro'); return; }
    out.end = out.start + Math.max(1, out._dur || 1) * 60000;
    delete out._dur;
    const i = S.workouts.findIndex(x => x.id === out.id);
    if (i < 0) return;
    S.workouts[i] = out;
    ui.draft = null; recomputeAllPRs(); save(); closeAllModals(); render(); toast('Treino atualizado');
  },
  backupLater() { S.backupSnooze = Date.now() + 2 * DAY; save(); render(); },
  newMeta() {
    menu('Nova meta', [
      { label: 'Carga em um exercício', fn: () => { closeModal(); openPicker(ids => { if (ids[0]) openGoalForm('carga', ids[0]); }, true); } },
      { label: 'Treinos por semana', fn: () => { closeModal(); openGoalForm('frequencia'); } }
    ]);
  },
  saveMeta() {
    const d = ui.meta, v = num(d.alvo), load = d.tipo === 'carga';
    if (load ? !(v > 0) : !(Number.isInteger(v) && v >= 1 && v <= 14)) { toast(load ? 'Digite a carga alvo' : 'Digite um número de 1 a 14'); return; }
    const m = { id: uid(), tipo: d.tipo, alvo: load ? fromDisp(v) : v, criada: Date.now() };
    if (load) m.exId = d.exId;
    S.metas = goals().concat(m);
    save(); closeModal(); render(); toast('Meta criada');
  },
  delMeta(el) {
    confirmBox('Apagar meta?', 'Seus treinos continuam salvos.', 'Apagar', () => { S.metas = goals().filter(m => m.id !== el.dataset.id); save(); render(); });
  },
  allRecords() { ui.allRecords = !ui.allRecords; render(); },
  moreHistory() { ui.histLimit += 20; render(); },
  toggleAwake() { S.settings.keepAwake = !S.settings.keepAwake; save(); syncWakeLock(); rerenderTopModal(); },
  restorePrev() {
    confirmBox('Desfazer?', 'Os dados voltam a ser como eram antes da última importação ou limpeza.', 'Desfazer', () => {
      try {
        const prev = JSON.parse(localStorage.getItem(STORE_KEY + '.prev'));
        if (!prev || !Array.isArray(prev.workouts)) throw new Error('vazio');
        localStorage.removeItem(STORE_KEY + '.prev');
        stopRest(); ui.workoutOpen = false; applyState(prev); closeAllModals(); render(); toast('Dados restaurados');
      } catch (e) { toast('Não há nada para desfazer'); }
    }, false);
  },
  addExercises(el) {
    const scope = el.dataset.scope;
    openPicker(ids => {
      const o = scopeObj(scope);
      for (const id of ids) {
        const last = lastSetsFor(id, scopeCtx(scope)).filter(working);
        const count = scope === 'draft' ? 3 : Math.max(1, last.length || 3);
        o.exercises.push({ exId: id, notes: '', rest: null, sets: Array.from({ length: count }, () => newSet()) });
      }
      if (scope === 'active') { save(); render(); } else rerenderTopModal();
    });
  },
  pickToggle(el) {
    const p = ui.pick, i = p.sel.indexOf(el.dataset.id);
    if (i >= 0) p.sel.splice(i, 1); else if (p.single) p.sel = [el.dataset.id]; else p.sel.push(el.dataset.id);
    rerenderTopModal();
  },
  pickMuscle(el) { ui.pick.m = el.dataset.m; rerenderTopModal(); },
  pickDone() { const p = ui.pick; closeModal(); p.onDone(p.sel); ui.pick = null; },
  exMuscle(el) { ui.exMuscle = el.dataset.m; render(); },
  // data-ctx="*": abre em "Todas" (Recordes mostra o máximo de todas as rotinas)
  exDetail(el) { const id = el.dataset.id, c = el.dataset.ctx; ui.detailCtx = c === '*' ? '' : c || exContexts(id)[0] || ''; openModal(() => exDetailView(id)); },
  detailCtx(el) { ui.detailCtx = el.dataset.ctx; rerenderTopModal(); },
  exMetrica(el) { ui.exMetrica = el.dataset.v; rerenderTopModal(); },
  exPeriodo(el) { ui.exPeriodo = +el.dataset.v; rerenderTopModal(); },
  workoutDetail(el) { const id = el.dataset.id; openModal(() => workoutDetailView(id)); },
  workoutMenu(el) {
    const w = S.workouts.find(x => x.id === el.dataset.id);
    if (!w) return;
    menu(w.name, [
      { label: 'Editar treino', fn: () => { closeAllModals(); openWorkoutEditor(w); } },
      { label: 'Repetir este treino', fn: () => { closeAllModals(); startWorkout(w.name, w.exercises.map(e => ({ exId: e.exId, notes: e.notes, rest: e.rest, prog: e.prog, sets: startSets(e, ctxOf(w)) })), w.routineId); } },
      { label: 'Salvar como rotina', fn: () => { S.routines.push({ id: uid(), name: w.name, exercises: w.exercises.map(e => ({ exId: e.exId, rest: e.rest, notes: e.notes || '', prog: e.prog, sets: e.sets.map(s => ({ type: s.type, w: s.w, r: s.r })) })) }); save(); closeAllModals(); render(); toast('Rotina criada'); } },
      { label: 'Apagar treino', danger: true, fn: () => { closeModal(); confirmBox('Apagar treino?', 'Isso não pode ser desfeito.', 'Apagar', () => { S.workouts = S.workouts.filter(x => x !== w); recomputeAllPRs(); save(); closeAllModals(); render(); }); } }
    ]);
  },
  newExercise() { openExerciseEditor({}); },
  editExercise(el) {
    const ex = S.customExercises.find(e => e.id === el.dataset.id);
    if (ex) openExerciseEditor({ ex });
  },
  pickCreate() {
    // cria um exercício no meio do treino/rotina e já deixa ele selecionado
    openExerciseEditor({ name: ui.pick.q, onSaved: id => { ui.pick.sel.push(id); ui.pick.q = ''; rerenderTopModal(); } });
  },
  saveExercise() {
    const n = ui.newEx;
    const name = n.name.trim();
    if (!name) { toast('Dê um nome ao exercício'); return; }
    const dup = allExercises().find(e => e.id !== n.id && norm(e.name) === norm(name));
    if (dup) { toast('Já existe um exercício com esse nome'); return; }
    let id = n.id;
    if (id) {
      Object.assign(S.customExercises.find(e => e.id === id), { name, muscle: n.muscle, equipment: n.equipment, kind: n.kind });
    } else {
      id = 'c-' + uid();
      S.customExercises.push({ id, name, muscle: n.muscle, equipment: n.equipment, kind: n.kind, custom: true, created: Date.now() });
    }
    invalidateEx(); save();
    const onSaved = n.onSaved;
    closeModal();
    if (onSaved) onSaved(id);
    else { render(); rerenderTopModal(); }
    toast(n.id ? 'Exercício atualizado' : 'Exercício criado');
  },
  delExercise(el) {
    const id = el.dataset.id;
    const ex = S.customExercises.find(e => e.id === id);
    if (!ex) return;
    const used = S.workouts.some(w => w.exercises.some(e => e.exId === id)) || S.routines.some(r => r.exercises.some(e => e.exId === id))
      || (S.active && S.active.exercises.some(e => e.exId === id));
    if (used) { toast('Ele já está no seu histórico ou em rotinas. Você pode editá-lo.'); return; }
    confirmBox('Apagar exercício?', `“${ex.name}” será apagado.`, 'Apagar', () => {
      S.customExercises = S.customExercises.filter(e => e.id !== id); invalidateEx(); save(); closeAllModals(); render();
    });
  },
  exView(el) { ui.exView = el.dataset.v; render(); },
  // séries
  toggleSet(el) {
    const ei = +el.dataset.e, si = +el.dataset.s;
    const e = S.active.exercises[ei], s = e.sets[si];
    if (!s.done) {
      const row = el.closest('.setrow');
      const [wi, ri] = row.querySelectorAll('input');
      if (s.w === null || s.w === undefined) { const v = num(wi.placeholder); s.w = v === null ? null : fromDisp(v); }
      if (s.r === null || s.r === undefined) { const v = num(ri.placeholder); s.r = v === null ? null : Math.round(v); }
      if (!s.r) { toast('Informe as repetições'); return; }
      s.done = true;
      checkPR(ei, si);
      unlockAudio();
      startRest(e.rest ?? S.settings.rest);
      if (rest) { rest.after = s; keepRest(); }
    } else { s.done = false; s.pr = []; }
    save(); render();
    if (s.done && PROX) showSet(PROX.proximaSerie(S.active.exercises, ei, si));
  },
  usePrev(el) {
    const ei = +el.dataset.e, si = +el.dataset.s;
    const e = S.active.exercises[ei], p = prevForSet(e, si);
    if (!p) return;
    e.sets[si].w = p.w; e.sets[si].r = p.r; save(); render();
  },
  addSet(el) {
    const o = scopeObj(el.dataset.scope), e = o.exercises[+el.dataset.e];
    const last = e.sets[e.sets.length - 1];
    e.sets.push(newSet('N', last ? last.w : null, last ? last.r : null));
    if (el.dataset.scope === 'active') { save(); render(); } else rerenderTopModal();
  },
  setMenu(el) {
    const scope = el.dataset.scope, ei = +el.dataset.e, si = +el.dataset.s;
    const after = () => { if (scope === 'active') { save(); render(); } else rerenderTopModal(); };
    const set = t => () => { closeModal(); scopeObj(scope).exercises[ei].sets[si].type = t; after(); };
    menu('Tipo de série', [
      { label: 'Normal', fn: set('N') }, { label: 'Aquecimento (A)', fn: set('W') },
      { label: 'Drop set (D)', fn: set('D') }, { label: 'Até a falha (F)', fn: set('F') },
      { label: 'Remover série', danger: true, fn: () => { closeModal(); scopeObj(scope).exercises[ei].sets.splice(si, 1); after(); } }
    ]);
  },
  exMenu(el) {
    const scope = el.dataset.scope, ei = +el.dataset.e;
    const o = scopeObj(scope), e = o.exercises[ei];
    const after = () => { if (scope === 'active') { save(); render(); } else rerenderTopModal(); };
    const items = [
      { label: 'Adicionar séries de aquecimento', fn: () => { closeModal(); addWarmups(e, scopeCtx(scope)); after(); } },
      { label: 'Calculadora de anilhas', fn: () => { closeModal(); const ws = e.sets.find(s => working(s) && s.w) || lastSetsFor(e.exId, scopeCtx(scope)).find(s => working(s) && s.w); ui.plateKg = ws ? ws.w : 0; openModal(() => plateView(ui.plateKg)); } },
      { label: 'Trocar exercício', fn: () => { closeModal(); openPicker(ids => { if (ids[0]) { if (ids[0] !== e.exId) delete e.prog; e.exId = ids[0]; e.sets.forEach(s => { s.pr = []; }); after(); } }, true); } }
    ];
    if (ei > 0) items.push({ label: 'Mover para cima', fn: () => { closeModal(); o.exercises.splice(ei - 1, 0, o.exercises.splice(ei, 1)[0]); after(); } });
    if (ei < o.exercises.length - 1) items.push({ label: 'Mover para baixo', fn: () => { closeModal(); o.exercises.splice(ei + 1, 0, o.exercises.splice(ei, 1)[0]); after(); } });
    items.push({ label: 'Remover exercício', danger: true, fn: () => {
      closeModal();
      const remove = () => { o.exercises.splice(ei, 1); after(); };
      if (scope === 'active' && e.sets.some(x => x.done)) confirmBox('Remover exercício?', 'As séries já marcadas deste exercício serão perdidas.', 'Remover', remove);
      else remove();
    } });
    menu(EX(e.exId).name, items);
  },
  restMenu(el) {
    const scope = el.dataset.scope, e = scopeObj(scope).exercises[+el.dataset.e];
    const opts = [0, 30, 45, 60, 90, 120, 150, 180, 240, 300];
    menu('Timer de descanso', opts.map(sec => ({ label: fmtRest(sec) + (sec === S.settings.rest ? ' (padrão)' : ''), fn: () => {
      closeModal(); e.rest = sec; if (scope === 'active') { save(); render(); } else rerenderTopModal(); } })));
  },
  paradoDicas(el) {
    const e = S.active && S.active.exercises[+el.dataset.e];
    const p = e && paradoDe(exHistory(e.exId, ctxOf(S.active)), e.exId);
    if (!p) return;
    openModal(() => sheetHead(paradoTitulo(p)) + `<div class="pad parado-janela">${paradoCorpo(p)}
      <button class="btn primary block" data-a="closeModal">Entendi</button></div>`);
  },
  progMenu(el) {
    const scope = el.dataset.scope, ei = +el.dataset.e, e = scopeObj(scope).exercises[ei];
    ui.progEdit = { scope, ei, ...progOf(e) };
    openModal(progView);
  },
  progStep(el) {
    const d = ui.progEdit, k = el.dataset.k;
    d[k] = Math.max(1, Math.min(30, d[k] + (+el.dataset.d)));
    if (d.min > d.max) { if (k === 'min') d.max = d.min; else d.min = d.max; }
    rerenderTopModal();
  },
  progInc(el) { ui.progEdit.inc = +el.dataset.v; rerenderTopModal(); },
  progSave() {
    const d = ui.progEdit, o = scopeObj(d.scope), e = o && o.exercises[d.ei];
    if (!e) { closeModal(); return; }
    e.prog = { min: d.min, max: d.max, inc: d.inc };
    closeModal(); progAfter(d.scope);
  },
  progReset() {
    const d = ui.progEdit, o = scopeObj(d.scope), e = o && o.exercises[d.ei];
    if (!e) { closeModal(); return; }
    delete e.prog;
    closeModal(); progAfter(d.scope);
  },
  restAdj(el) { if (!rest) return; rest.end += (+el.dataset.d) * 1000; rest.total = Math.max(rest.total, Math.ceil((rest.end - Date.now()) / 1000)); keepRest(); tickRest(); },
  restSkip() { stopRest(); },
  restNext() {
    const pos = nextAfterRest();
    if (!ui.workoutOpen) { ui.workoutOpen = true; render(); }
    showSet(pos);
  },
  finish() {
    const w = S.active;
    const pending = w.exercises.reduce((a, e) => a + e.sets.filter(s => !s.done).length, 0);
    const routine = w.routineId && S.routines.find(r => r.id === w.routineId);
    const changes = routine ? routineChanges(w, routine) : [];
    // Mudou exercícios da rotina durante o treino: mostra o que mudou e pede confirmação para guardar na rotina.
    const actions = routine && changes.length
      ? `<div class="card changes"><b>Você mudou a rotina “${esc(routine.name)}” neste treino</b>
          <ul>${changes.map(c => `<li class="${c.kind}">${esc(c.text)}</li>`).join('')}</ul>
          <p class="muted small">Quer que a rotina fique assim das próximas vezes?</p></div>
        <button class="btn primary block" data-a="doFinish" data-upd="1">Salvar e manter as mudanças na rotina</button>
        <button class="btn block" data-a="doFinish">Salvar só este treino</button>`
      : `<button class="btn primary block" data-a="doFinish">Salvar treino</button>
        ${routine ? `<button class="btn block" data-a="doFinish" data-upd="1">Salvar e atualizar pesos da rotina “${esc(routine.name)}”</button>` : ''}`;
    openModal(() => sheetHead('Concluir treino') + `<div class="pad stack">
      <dl class="facts"><div><dt>Duração</dt><dd class="num">${fmtDur(Date.now() - w.start)}</dd></div>
        <div><dt>Volume</dt><dd class="num">${fmtVol(wVolume(w))}</dd></div><div><dt>Séries</dt><dd class="num">${wSetCount(w)}</dd></div></dl>
      ${pending ? `<p class="muted">${pending === 1 ? '1 série não marcada não entra' : pending + ' séries não marcadas não entram'} no histórico.</p>` : ''}
      ${actions}
      <button class="btn ghost block" data-a="closeModal">Continuar treinando</button></div>`);
  },
  doFinish(el) { finishWorkout(!!el.dataset.upd); },
  shareSummary() { return shareSummary(); },
  discard() {
    const drop = () => { S.active = null; ui.workoutOpen = false; stopRest(); save(); render(); };
    // Início sem querer: se nenhuma série foi marcada, descarta direto, sem perguntar.
    // (Antes, os pesos e reps que vêm preenchidos da rotina contavam como "mexido" e ele sempre perguntava.)
    const touched = S.active.exercises.some(e => e.sets.some(s => s.done));
    if (!touched) { drop(); toast('Treino descartado'); return; }
    confirmBox('Descartar treino?', 'Tudo o que você registrou neste treino será perdido.', 'Descartar', drop);
  },
  delSet(el) {
    const scope = el.dataset.scope, e = scopeObj(scope).exercises[+el.dataset.e];
    e.sets.splice(+el.dataset.s, 1);
    if (scope === 'active') { save(); render(); } else rerenderTopModal();
  },
  // perfil
  chartMetric(el) { ui.chartMetric = el.dataset.k; render(); },
  volSemana(el) { ui.volSemana = +el.dataset.v; render(); },
  cal(el) { ui.calOffset = Math.min(0, ui.calOffset + (+el.dataset.d)); render(); },
  addBody() {
    const v = num($('#bodyw').value);
    if (!v || v <= 0) { toast('Informe o peso'); return; }
    const t = startOfDay(Date.now());
    S.body = S.body.filter(b => b.t !== t); S.body.push({ t, kg: fromDisp(v) });
    save(); render(); toast('Peso registrado');
  },
  objetivo(el) { S.settings.objetivo = el.dataset.v; save(); render(); },
  delBody(el) { const t = +el.dataset.t; S.body = S.body.filter(b => b.t !== t); save(); render(); },
  settings() { openModal(settingsView); },
  setUnit(el) { S.settings.unit = el.dataset.u; save(); render(); },
  toggleSound() { S.settings.sound = !S.settings.sound; save(); rerenderTopModal(); },
  defaultRest() {
    menu('Descanso padrão', [0, 30, 45, 60, 90, 120, 150, 180, 240, 300].map(sec => ({ label: fmtRest(sec), fn: () => { S.settings.rest = sec; save(); closeModal(); render(); } })));
  },
  async exportData() {
    const name = `fit-training-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const text = JSON.stringify(S, null, 2);
    // No celular, abre a folha de compartilhar (Drive, e-mail, WhatsApp...); no computador, baixa o arquivo.
    try {
      const file = new File([text], name, { type: 'application/json' });
      // só em tela de toque: no Windows o Chrome também "compartilha", e lá a pessoa espera o download
      const touch = matchMedia('(pointer: coarse)').matches;
      if (touch && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Backup Fit Training' });
        S.lastBackup = Date.now(); save();
        if (ui.modals.length) rerenderTopModal(); else render(); // o resumo (ou as configurações) continua aberto
        toast('Backup salvo');
        return;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return; // a pessoa cancelou: não conta como backup feito
      /* outro erro: cai no download */
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    S.lastBackup = Date.now(); save();
    if (ui.modals.length) rerenderTopModal(); else render();
  },
  wipe() {
    confirmBox('Apagar todos os dados?', 'Treinos, rotinas, metas, peso corporal e exercícios personalizados serão apagados deste aparelho. As fotos da Evolução e a alimentação continuam: cada uma tem backup próprio.', 'Apagar tudo', () => {
      snapshotPrev();
      S = defaultState(); invalidateEx(); stopRest(); ui.workoutOpen = false; save(); closeAllModals(); render();
      toast('Dados apagados. Dá para desfazer em Configurações.');
    });
  },
  async persist() {
    await requestPersist();
    toast(ui.persisted === true ? 'Dados protegidos' : 'O navegador ainda não autorizou', ui.persisted === true ? 'check' : '');
  },
  plateCalc() { const v = num($('#platein').value); ui.plateKg = v ? fromDisp(v) : 0; rerenderTopModal(); },
  // modais
  closeModal() { closeModal(); },
  backdrop() { closeModal(); },
  menuPick(el) { const it = ui.menuItems[+el.dataset.i]; if (it) it.fn(); },
  confirmOk() { const fn = ui.confirmOk; closeModal(); fn && fn(); }
};

function addWarmups(e, ctx) {
  const first = e.sets.find(s => working(s) && s.w);
  const prevFirst = lastSetsFor(e.exId, ctx).find(s => working(s) && s.w);
  const W = first ? first.w : prevFirst ? prevFirst.w : 0;
  if (!W) { toast('Coloque o peso da primeira série antes'); return; }
  const step = unit() === 'lb' ? 5 / KG_LB : 2.5;
  const bar = S.settings.bar || 20;
  const sets = [[0.4, 10], [0.6, 6], [0.8, 3]].map(([p, r]) => newSet('W', Math.max(bar, Math.round(W * p / step) * step), r));
  e.sets = sets.concat(e.sets.filter(s => s.type !== 'W'));
}

function defaultWorkoutName() {
  const h = new Date().getHours();
  return h < 12 ? 'Treino da manhã' : h < 18 ? 'Treino da tarde' : 'Treino da noite';
}

/* ---------- Evolução: fotos do físico, peso e medidas todo mês (aba Perfil) ---------- */
// As fotos ficam só neste aparelho, no IndexedDB (evolucao-dados.js), nunca em S nem no localStorage.
// As regras (lembrete de 30 dias, medidas, backup) ficam em evolucao.js. Do registro, só o peso vai
// para S: entra no peso corporal, um por dia, como o botão "Registrar" faz.
const EVO = window.Evolucao || null, EVD = window.EvolucaoDados || null; // sem eles, o Perfil avisa e o resto segue
const EVO_POSE = { frente: 'Frente', lado: 'Lado', costas: 'Costas' };
const EVO_MEDIDA = { cintura: 'Cintura', peito: 'Peito', braco: 'Braço', coxa: 'Coxa' };
ICON.camera = '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>';
// lista: registros do mais novo para o mais antigo (null até carregar). urls: endereços locais das fotos já abertas.
ui.evo = { lista: null, erro: false, carregando: false, urls: new Map() };

const evoData = t => fmtDate(t, { day: 'numeric', month: 'short', year: 'numeric' });
const evoHoje = () => toLocalInput(Date.now()).slice(0, 10);
const evoNoTopo = fn => ui.modals[ui.modals.length - 1] === fn;
const evoComFoto = () => (ui.evo.lista || []).filter(EVO.temFoto);
const evoAchar = id => (ui.evo.lista || []).find(c => c.id === id);
function evoOrdenar() { ui.evo.lista.sort((a, b) => b.t - a.t); }
function evoCarregar() {
  if (!EVO || !EVD || ui.evo.carregando) return;
  ui.evo.carregando = true; ui.evo.erro = false;
  EVD.listar()
    .then(l => { ui.evo.lista = l; evoOrdenar(); })
    .catch(() => { ui.evo.erro = true; })
    .finally(() => { ui.evo.carregando = false; evoRedesenhar(); });
}
// Redesenha só a seção, sem apagar o que está sendo digitado no resto do Perfil.
function evoRedesenhar() { const el = $('#evo'); if (el) el.outerHTML = evolucaoSection(); }
// Endereço local (blob:) de uma foto guardada: criado uma vez e reaproveitado a cada redesenho.
function evoUrl(c, pose) {
  const k = c.id + ':' + pose, b = pose === 'mini' ? c.mini : c.fotos && c.fotos[pose];
  if (!ui.evo.urls.has(k)) {
    if (!(b instanceof Blob)) return '';
    ui.evo.urls.set(k, URL.createObjectURL(b));
  }
  return ui.evo.urls.get(k);
}
function evoSoltar(id) {
  for (const p of EVO.POSES.concat('mini')) {
    const k = id + ':' + p, u = ui.evo.urls.get(k);
    if (u) { URL.revokeObjectURL(u); ui.evo.urls.delete(k); }
  }
}

function evolucaoSection() {
  const head = '<div class="card-title"><b>Evolução</b>';
  const box = body => `<section class="card evo" id="evo" aria-label="Evolução">${body}</section>`;
  if (!EVO || !EVD) return box(`${head}</div><p class="muted">Não foi possível carregar a parte de fotos. Feche e abra o app de novo com internet.</p>`);
  if (ui.evo.erro) return box(`${head}</div>
    <p class="evo-aviso">${icon('camera')}<span>Não foi possível abrir as fotos neste aparelho.</span></p>
    <p class="muted small">No modo anônimo do navegador as fotos não podem ser guardadas. O resto do app continua funcionando.</p>
    <button class="btn block" data-a="evoTentar">Tentar de novo</button>`);
  if (!ui.evo.lista) { evoCarregar(); return box(`${head}</div><p class="muted small">Carregando fotos…</p>`); }
  const lista = ui.evo.lista, fotos = evoComFoto(), ultima = fotos[0];
  const aviso = EVO.textoLembrete(fotos, Date.now());
  const linha = lista.map(c => {
    const capa = EVO.POSES.find(p => c.fotos && c.fotos[p] instanceof Blob);
    const n = EVO.POSES.filter(p => c.fotos && c.fotos[p]).length;
    return `<button class="evo-tile" data-a="evoVer" data-id="${esc(c.id)}" aria-label="Registro de ${evoData(c.t)}">
      <span class="evo-mini">${capa ? `<img src="${c.mini instanceof Blob ? evoUrl(c, 'mini') : evoUrl(c, capa)}" alt="" loading="lazy" decoding="async" draggable="false">` : icon('camera')}${n > 1 ? `<i class="num">${n}</i>` : ''}</span>
      <b class="num">${EVO.rotuloCurto(c.t)}</b>${c.kg ? `<small class="muted num">${fmtW(c.kg)} ${unit()}</small>` : ''}</button>`;
  }).join('');
  return box(`${head}${ultima ? `<span class="muted">Última foto: <b class="fg">${evoData(ultima.t)}</b></span>` : ''}</div>
    ${aviso ? `<p class="evo-aviso">${icon('camera')}<span>${aviso}</span></p>` : ''}
    ${lista.length ? '' : '<p class="muted small">Uma vez por mês, tire fotos de frente, de lado e de costas, no mesmo lugar e com a mesma luz. Peso e medidas são opcionais.</p>'}
    <button class="btn primary block" data-a="evoNova">${icon('plus')} Nova foto do mês</button>
    ${lista.length ? `<div class="evo-linha">${linha}</div>` : ''}
    ${fotos.length > 1 ? '<button class="btn block evo-comparar" data-a="evoComparar">Comparar fotos</button>' : ''}
    <div class="evo-acoes">
      ${lista.length ? '<button class="btn" data-a="evoExportar">Exportar fotos</button>' : ''}
      <label class="btn">Importar fotos<input class="evo-arquivo" type="file" accept="application/json,.json" data-f="evoimport"></label>
    </div>
    <p class="muted small evo-nota">As fotos ficam só neste aparelho e não entram no backup dos treinos. <b class="fg">Remover ou reinstalar o app apaga as fotos também.</b> Use Exportar fotos para guardar uma cópia.</p>`);
}

// Janela "Nova foto do mês": ui.evoForm guarda o que foi escolhido e digitado (as fotos já reduzidas).
function evoNovoForm() {
  evoLimparForm();
  ui.evoForm = { data: evoHoje(), kg: '', medidas: {}, fotos: {}, preparando: {}, salvando: false };
}
// Solta as prévias de um registro que ficou sem salvar.
function evoLimparForm() {
  const f = ui.evoForm;
  if (f) for (const p in f.fotos) URL.revokeObjectURL(f.fotos[p].url);
  ui.evoForm = null;
}
function evoSlot(p) {
  const f = ui.evoForm, foto = f && f.fotos[p], nome = EVO_POSE[p], low = nome.toLowerCase();
  const dentro = foto ? `<img src="${foto.url}" alt="Foto de ${low}">` : f && f.preparando[p] ? '<span class="muted small">Preparando…</span>' : icon('camera');
  return `<div class="evo-slot" data-pose="${p}">
    <label class="evo-foto${foto ? ' on' : ''}">${dentro}<span class="evo-pose">${nome}</span>
      <input class="evo-arquivo" type="file" accept="image/*" data-f="evofoto" data-pose="${p}"></label>
    ${foto ? `<button class="icon-btn evo-tirar" data-a="evoTirar" data-pose="${p}" aria-label="Remover a foto de ${low}">${icon('close')}</button>` : ''}</div>`;
}
// Troca só o quadro da foto (sem redesenhar a janela, para não fechar o teclado de quem está digitando).
function evoAtualizarSlot(p) { const el = $(`#modal-root .evo-slot[data-pose="${p}"]`); if (el) el.outerHTML = evoSlot(p); }
function evoFormView() {
  const f = ui.evoForm;
  if (!f) return sheetHead('Nova foto do mês') + '<p class="pad muted">Abra de novo pelo Perfil.</p>';
  return sheetHead('Nova foto do mês', `<button class="btn primary small evo-salvar" data-a="evoSalvar" ${f.salvando ? 'disabled' : ''}>Salvar</button>`) + `<div class="pad stack">
    <p class="muted small">Tudo é opcional. Tire as fotos no mesmo lugar e com a mesma luz todo mês para comparar melhor.</p>
    <div class="evo-slots">${EVO.POSES.map(evoSlot).join('')}</div>
    <div class="grid2 fields">
      <label class="field"><span>Data</span><input class="input" type="date" value="${esc(f.data)}" max="${evoHoje()}" data-f="evodata"></label>
      <label class="field"><span>Peso (${unit()})</span><input class="input" inputmode="decimal" placeholder="Opcional" value="${esc(f.kg)}" data-f="evokg" autocomplete="off"></label>
      ${EVO.MEDIDAS.map(k => `<label class="field"><span>${EVO_MEDIDA[k]} (cm)</span><input class="input" inputmode="decimal" placeholder="Opcional" value="${esc(f.medidas[k] || '')}" data-f="evom" data-k="${k}" autocomplete="off"></label>`).join('')}
    </div>
    <p class="muted small">O peso também entra no seu registro de peso corporal.</p>
  </div>`;
}
// Foto escolhida (câmera ou galeria): reduzida no aparelho antes de aparecer no quadro.
async function evoEscolherFoto(el) {
  const f = ui.evoForm, p = el.dataset.pose, file = el.files && el.files[0];
  el.value = ''; // permite escolher a mesma foto de novo
  if (!f || !file || !EVO.POSES.includes(p)) return;
  f.preparando[p] = true; evoAtualizarSlot(p);
  try {
    const blob = await EVD.comprimir(file);
    if (f.fotos[p]) URL.revokeObjectURL(f.fotos[p].url);
    f.fotos[p] = { blob, url: URL.createObjectURL(blob) };
  } catch (err) { toast('Não foi possível usar essa foto. Tente outra.'); }
  delete f.preparando[p];
  if (ui.evoForm === f) evoAtualizarSlot(p);
  else if (f.fotos[p]) URL.revokeObjectURL(f.fotos[p].url); // a janela foi fechada nesse meio tempo
}

function evoVerView() {
  const c = evoAchar(ui.evoVer);
  if (!c) return sheetHead('Registro') + '<p class="pad muted">Registro não encontrado.</p>';
  const dados = [];
  if (c.kg) dados.push(['Peso', fmtW(c.kg) + ' ' + unit()]);
  for (const k of EVO.MEDIDAS) if (c.medidas && c.medidas[k]) dados.push([EVO_MEDIDA[k], fmtNum(c.medidas[k]) + ' cm']);
  const poses = EVO.POSES.filter(p => c.fotos && c.fotos[p] instanceof Blob);
  return sheetHead(evoData(c.t)) + `<div class="pad">
    ${dados.length ? `<dl class="facts two">${dados.map(([k, v]) => `<div><dt>${k}</dt><dd class="num">${v}</dd></div>`).join('')}</dl>` : ''}
    ${poses.map(p => `<figure class="evo-grande"><img src="${evoUrl(c, p)}" alt="Foto de ${EVO_POSE[p].toLowerCase()}, ${evoData(c.t)}"><figcaption class="muted">${EVO_POSE[p]}</figcaption></figure>`).join('')
      || '<p class="muted">Sem fotos neste registro.</p>'}
    <button class="btn danger-ghost block" data-a="evoApagar" data-id="${esc(c.id)}">${icon('trash')} Apagar registro</button>
  </div>`;
}

// Comparar: duas datas, a mesma pose, lado a lado e uma sobre a outra com a régua.
function evoCompararView() {
  const k = ui.evoCmp, fotos = evoComFoto();
  const a = k && evoAchar(k.antes), b = k && evoAchar(k.agora);
  if (!a || !b || fotos.length < 2) return sheetHead('Comparar fotos') + '<p class="pad muted">Você precisa de fotos em duas datas.</p>';
  const comum = EVO.posesEmComum(a, b);
  const opcoes = sel => fotos.map(c => `<option value="${esc(c.id)}" ${c.id === sel ? 'selected' : ''}>${evoData(c.t)}</option>`).join('');
  const legenda = (nome, c) => `${nome}: ${evoData(c.t)}${c.kg ? ', ' + fmtW(c.kg) + ' ' + unit() : ''}`;
  let fotosHtml = '<p class="muted">Essas duas datas não têm foto da mesma pose. Escolha outra data.</p>';
  if (comum.includes(k.pose)) {
    const ua = evoUrl(a, k.pose), ub = evoUrl(b, k.pose);
    fotosHtml = `<div class="evo-par">
        <figure><img src="${ua}" alt="Antes, ${evoData(a.t)}"><figcaption class="muted">${legenda('Antes', a)}</figcaption></figure>
        <figure><img src="${ub}" alt="Agora, ${evoData(b.t)}"><figcaption class="muted">${legenda('Agora', b)}</figcaption></figure></div>
      <h3 class="sec">Uma sobre a outra</h3>
      <div class="evo-sobre" id="evosobre" style="--x:${k.x}%"><img src="${ua}" alt=""><img class="evo-agora" src="${ub}" alt="">
        <i class="evo-regua"></i><span class="evo-tag antes">Antes</span><span class="evo-tag agora">Agora</span></div>
      <input class="evo-range" type="range" min="0" max="100" step="1" value="${k.x}" data-f="evocmp" aria-label="Régua: arraste para mostrar mais da foto de antes ou da de agora">`;
  }
  return sheetHead('Comparar fotos') + `<div class="pad">
    <div class="grid2 fields">
      <label class="field"><span>Antes</span><select class="input" data-f="evoantes">${opcoes(k.antes)}</select></label>
      <label class="field"><span>Agora</span><select class="input" data-f="evoagora">${opcoes(k.agora)}</select></label></div>
    <div class="chips wrap">${EVO.POSES.map(p => `<button class="chip ${p === k.pose ? 'on' : ''}" data-a="evoPose" data-p="${p}" ${comum.includes(p) ? '' : 'disabled'}>${EVO_POSE[p]}</button>`).join('')}</div>
    ${fotosHtml}
  </div>`;
}

// Backup só das fotos: um arquivo separado do backup dos treinos.
function evoExportView() {
  const j = ui.evoExp || {}, n = (ui.evo.lista || []).length;
  const tam = b => b < 1048576 ? Math.max(1, Math.round(b / 1024)) + ' KB' : fmtNum(b / 1048576, 1) + ' MB';
  const estado = j.erro ? '<p>Não foi possível preparar o arquivo. Feche e tente de novo.</p>'
    : j.pronto ? `<p class="muted small">${j.pronto.fotos} ${j.pronto.fotos === 1 ? 'foto' : 'fotos'}, <span class="num">${tam(j.pronto.arquivo.size)}</span>.</p>`
    : '<p class="muted small">Preparando o arquivo…</p>';
  return sheetHead('Exportar fotos') + `<div class="pad stack">
    <p class="muted">Um arquivo com ${n} ${n === 1 ? 'registro' : 'registros'} (fotos, peso e medidas). Guarde no Drive ou no e-mail: <b class="fg">remover ou reinstalar o app apaga as fotos também</b>, e só este arquivo traz elas de volta.</p>
    ${estado}
    <button class="btn primary block" data-a="evoSalvarArquivo" ${j.pronto ? '' : 'disabled'}>Salvar arquivo</button>
  </div>`;
}
// Importar: junta as fotos do arquivo às que já estão no aparelho (nada é apagado; registro repetido fica de fora).
async function evoImportar(file) {
  if (!ui.evo.lista) { toast('As fotos ainda não carregaram. Tente de novo.'); return; }
  toast('Importando fotos…');
  let d;
  try { d = JSON.parse(await EVD.lerTexto(file)); } catch (err) { toast('Arquivo inválido'); return; }
  const doArquivo = EVO.checkinsDoBackup(d);
  if (!doArquivo) { toast(d && Array.isArray(d.workouts) ? 'Esse é o backup dos treinos. Use o arquivo de Exportar fotos.' : 'Esse arquivo não é um backup de fotos'); return; }
  const { novos, repetidos } = EVO.mesclar(ui.evo.lista, doArquivo);
  if (!novos.length) { toast(repetidos ? 'Essas fotos já estão no aparelho' : 'O arquivo não tem registros'); return; }
  let entrou;
  const prontos = novos.map(EVD.paraGuardar);
  for (const c of prontos) { // miniatura da linha do tempo (o arquivo de backup não leva)
    delete c.mini;
    const p = EVO.POSES.find(q => c.fotos && c.fotos[q] instanceof Blob);
    if (p) { try { c.mini = await EVD.miniatura(c.fotos[p]); } catch (e) { /* segue sem */ } }
  }
  try { entrou = await EVD.adicionarVarios(prontos); }
  catch (err) { toast(err && err.name === 'QuotaExceededError' ? 'Sem espaço no aparelho para as fotos' : 'Não foi possível importar as fotos'); return; }
  ui.evo.lista = ui.evo.lista.concat(entrou); evoOrdenar();
  render();
  const ja = repetidos ? `, ${repetidos} já ${repetidos === 1 ? 'existia' : 'existiam'}` : '';
  toast(`${entrou.length} ${entrou.length === 1 ? 'registro importado' : 'registros importados'}${ja}`, 'check');
}

Object.assign(A, {
  evoTentar() { evoCarregar(); evoRedesenhar(); },
  evoNova() { if (!ui.evo.lista) return; evoNovoForm(); openModal(evoFormView); },
  evoTirar(el) {
    const f = ui.evoForm, p = el.dataset.pose;
    if (!f || !f.fotos[p]) return;
    URL.revokeObjectURL(f.fotos[p].url); delete f.fotos[p];
    evoAtualizarSlot(p);
  },
  async evoSalvar() {
    const f = ui.evoForm;
    if (!f || f.salvando) return;
    if (Object.keys(f.preparando).length) { toast('Espere a foto terminar de carregar'); return; }
    const kg = EVO.lerNumero(f.kg);
    if (Number.isNaN(kg)) { toast('Confira o peso'); return; }
    const { medidas, invalidos } = EVO.lerMedidas(f.medidas);
    if (invalidos.length) { toast('Confira: ' + invalidos.map(k => EVO_MEDIDA[k].toLowerCase()).join(', ')); return; }
    const t = EVO.momentoDoRegistro(f.data, Date.now());
    if (t === null) { toast('Escolha uma data até hoje'); return; }
    const fotos = {};
    for (const p of EVO.POSES) if (f.fotos[p]) fotos[p] = f.fotos[p].blob;
    if (!Object.keys(fotos).length && kg === null && !medidas) { toast('Adicione uma foto, o peso ou uma medida'); return; }
    const c = { id: uid(), t, fotos };
    if (kg !== null) c.kg = fromDisp(kg);
    if (medidas) c.medidas = medidas;
    f.salvando = true; rerenderTopModal();
    const capa = EVO.POSES.find(p => fotos[p]);
    if (capa) { try { c.mini = await EVD.miniatura(fotos[capa]); } catch (e) { /* sem miniatura: a linha do tempo usa a foto */ } }
    try { await EVD.salvar(c); } catch (err) {
      f.salvando = false;
      if (evoNoTopo(evoFormView)) rerenderTopModal();
      toast(err && err.name === 'QuotaExceededError' ? 'Sem espaço no aparelho para guardar as fotos' : 'Não foi possível guardar as fotos neste aparelho');
      return;
    }
    for (const p in f.fotos) ui.evo.urls.set(c.id + ':' + p, f.fotos[p].url); // a prévia vira a miniatura
    if (ui.evoForm === f) ui.evoForm = null;
    ui.evo.lista.push(c); evoOrdenar();
    let pesoMantido = null;
    if (c.kg) { // peso corporal: um por dia, no mesmo formato de "Registrar"; um peso já anotado nesse dia não é trocado
      const dia = startOfDay(t), ja = S.body.find(b => b.t === dia);
      if (!ja) { S.body.push({ t: dia, kg: c.kg }); save(); }
      else if (ja.kg !== c.kg) pesoMantido = ja.kg;
    }
    if (evoNoTopo(evoFormView)) closeModal();
    render(); toast(pesoMantido === null ? 'Registro do mês salvo' : `Registro salvo. O peso corporal desse dia continua ${fmtW(pesoMantido)} ${unit()}`, 'check');
  },
  evoVer(el) { ui.evoVer = el.dataset.id; openModal(evoVerView); },
  evoApagar(el) {
    const c = evoAchar(el.dataset.id);
    if (!c) return;
    const peso = c.kg ? ' O peso continua no registro de peso corporal.' : '';
    confirmBox('Apagar este registro?', `As fotos e medidas de ${evoData(c.t)} serão apagadas deste aparelho. Isso não pode ser desfeito.${peso}`, 'Apagar', async () => {
      try { await EVD.apagar(c.id); } catch (err) { toast('Não foi possível apagar. Tente de novo.'); return; }
      ui.evo.lista = ui.evo.lista.filter(x => x.id !== c.id); evoSoltar(c.id);
      closeAllModals(); render(); toast('Registro apagado');
    });
  },
  evoComparar() {
    const par = EVO.parParaComparar(ui.evo.lista);
    if (!par) { toast('Você precisa de fotos em duas datas'); return; }
    ui.evoCmp = { antes: par.antes.id, agora: par.agora.id, pose: par.pose || EVO.POSES[0], x: 50 };
    openModal(evoCompararView);
  },
  evoPose(el) { if (ui.evoCmp) { ui.evoCmp.pose = el.dataset.p; rerenderTopModal(); } },
  evoExportar() {
    const lista = ui.evo.lista || [];
    if (!lista.length) { toast('Nenhum registro para exportar'); return; }
    const job = ui.evoExp = { pronto: null, erro: false };
    openModal(evoExportView);
    EVD.arquivoDeBackup(lista, `fit-training-fotos-${evoHoje()}.json`)
      .then(r => { job.pronto = r; })
      .catch(() => { job.erro = true; })
      .finally(() => { if (ui.evoExp === job && evoNoTopo(evoExportView)) rerenderTopModal(); });
  },
  // Toque direto no botão (o arquivo já está pronto): no celular abre a folha de compartilhar; no computador, baixa.
  async evoSalvarArquivo() {
    const j = ui.evoExp;
    if (!j || !j.pronto) return;
    const file = j.pronto.arquivo;
    const fim = msg => { if (ui.evoExp === j) ui.evoExp = null; if (evoNoTopo(evoExportView)) closeModal(); toast(msg, 'check'); };
    try {
      const touch = matchMedia('(pointer: coarse)').matches;
      if (touch && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Fotos Fit Training' });
        fim('Backup das fotos salvo');
        return;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return; // a pessoa cancelou
      /* outro erro: cai no download */
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    fim('Arquivo das fotos baixado');
  }
});

/* ---------- Comida: diário com calorias e macros ---------- */
// Guardada à parte ("fit.comida.v1"), longe dos treinos ("forja.v1"): nada aqui lê ou grava S.
// Regras e contas em comida.js; alimentos da tabela TACO em alimentos-taco.js.
const COMIDA = window.Comida || null; // sem o arquivo, a aba avisa e o resto do app segue normal
const COMIDA_KEY = 'fit.comida.v1';
function loadComida() {
  if (!COMIDA) return null;
  let raw = null;
  try { raw = localStorage.getItem(COMIDA_KEY); } catch (e) { return COMIDA.estadoVazio(); }
  if (!raw) return COMIDA.estadoVazio();
  try { return COMIDA.normalizar(JSON.parse(raw)); }
  catch (e) {
    // ilegível: guarda uma cópia antes que o próximo salvamento escreva por cima
    try { localStorage.setItem(COMIDA_KEY + '.corrupt', raw); } catch (e2) { /* ignorado */ }
    return COMIDA.estadoVazio();
  }
}
// O diário fica no IndexedDB (comida-dados.js), para não disputar com os treinos o espaço do localStorage.
// Sem IndexedDB (modo anônimo, navegador antigo) ele segue no localStorage, como antes.
let SC = null, comidaModo = null; // comidaModo: 'idb' ou 'local'; SC fica null até carregar
const comidaCanal = 'BroadcastChannel' in window ? new BroadcastChannel('fit-comida') : null;
async function comidaCarregar() {
  if (!COMIDA) return;
  try {
    if (!window.ComidaDados) throw new Error('comida-dados.js ausente');
    let estado = COMIDA.normalizar((await ComidaDados.ler()) || COMIDA.estadoVazio());
    let raw = null;
    try { raw = localStorage.getItem(COMIDA_KEY); } catch (e) { /* sem localStorage */ }
    if (raw) {
      // diário que estava no localStorage (versão anterior ou um dia sem IndexedDB): junta, sem apagar nada
      let r = null;
      try { r = COMIDA.importar(estado, JSON.parse(raw)); } catch (e) { /* ilegível: fica onde está */ }
      if (r) {
        estado = r.estado;
        await ComidaDados.gravar(estado);
        if (await ComidaDados.ler()) localStorage.removeItem(COMIDA_KEY); // só sai do localStorage depois de conferido
      }
    }
    SC = estado; comidaModo = 'idb';
  } catch (e) {
    SC = loadComida(); comidaModo = 'local';
  }
  if (ui.tab === 'comida' && !(S.active && ui.workoutOpen)) render();
}
// O aviso de falha vem depois do "Adicionado" da própria ação, para não ficar escondido por ele.
function comidaFalhou() { setTimeout(() => toast('Não foi possível salvar a alimentação. Verifique o espaço do aparelho.'), 80); }
function saveComida() {
  if (!SC) return;
  if (comidaModo === 'idb') {
    ComidaDados.gravar(SC).then(() => { if (comidaCanal) comidaCanal.postMessage('salvo'); nuvemMudou('comida'); }, comidaFalhou);
    return;
  }
  try { localStorage.setItem(COMIDA_KEY, JSON.stringify(SC)); nuvemMudou('comida'); } catch (e) { comidaFalhou(); }
}

// Base da busca: meus alimentos e a TACO (nome sem acento calculado uma vez só).
let tacoCache = null;
function tacoBase() {
  if (!tacoCache) tacoCache = (window.TACO || []).map(l => Object.assign(COMIDA.daTaco(l), { n: COMIDA.norm(l[1]) }));
  return tacoCache;
}
function meuFood(m) { return { ref: 'm:' + m.id, nome: m.nome, kcal: m.kcal, p: m.p, c: m.c, g: m.g, porcao: m.porcao, meu: true }; }
function comidaBase() { return SC.meus.map(meuFood).concat(tacoBase()); }
function comidaFood(ref) {
  if (ref.startsWith('m:')) { const m = SC.meus.find(x => 'm:' + x.id === ref); return m ? meuFood(m) : null; }
  return tacoBase().find(a => a.ref === ref) || null;
}
const comidaHoje = () => COMIDA.diaKey(Date.now());
// Dia aberto no diário: hoje, ou um dia anterior escolhido nas setas (nunca depois de hoje).
function comidaKey() { const h = comidaHoje(); return ui.comidaDia && ui.comidaDia < h ? ui.comidaDia : h; }
const mealOf = id => COMIDA.REFEICOES.find(r => r.id === id) || COMIDA.REFEICOES[0];
const fmtG = v => fmtNum(v, 1);
// Mais usados nos últimos 30 dias, com os valores atuais do alimento e a última quantidade.
function comidaRecentes() {
  return COMIDA.recentes(SC.dias, comidaHoje(), 8).map(r => {
    const a = comidaFood(r.ref) || (r.ref.startsWith('m:') ? null : r); // um meu apagado sai da lista
    return a && Object.assign({}, a, { gramas: r.gramas });
  }).filter(Boolean);
}

// Linha de alimento: nome e kcal; embaixo, gramas e P, C, G alinhados em colunas.
function foodRowHtml(a, gramas, attrs, tag = '', verbo = '') {
  const v = COMIDA.valores(a, gramas);
  const label = `${verbo}${a.nome}: ${fmtG(gramas)} gramas, ${fmtNum(v.kcal, 0)} kcal, proteína ${fmtG(v.p)} g, carboidrato ${fmtG(v.c)} g, gordura ${fmtG(v.g)} g`;
  return `<button class="frow" ${attrs} aria-label="${esc(label)}">
    <span class="frow-name">${esc(a.nome)}${tag}</span><b class="frow-kcal num">${fmtNum(v.kcal, 0)}</b>
    <span class="frow-mac num"><span>${fmtG(gramas)} g</span><span><i>P</i>${fmtG(v.p)}</span><span><i>C</i>${fmtG(v.c)}</span><span><i>G</i>${fmtG(v.g)}</span></span>
    <span class="frow-un">kcal</span></button>`;
}

function viewComida() {
  const head = `<header class="head"><h1>Comida</h1>${COMIDA ? `<button class="icon-btn" data-a="comidaConfig" aria-label="Metas e dados da comida">${icon('gear')}</button>` : ''}</header>`;
  if (!COMIDA) return head + '<p class="muted card">Não foi possível abrir a alimentação. Feche o app e abra de novo com internet.</p>';
  if (!SC) return head + '<p class="muted card">Carregando…</p>';
  ui.comidaVisto = comidaHoje(); // para perceber a virada do dia quando o app volta à tela
  const hoje = comidaHoje(), key = comidaKey(), dia = SC.dias[key] || {};
  return head + `<div class="daynav">
      <button class="icon-btn" data-a="comidaDia" data-d="-1" aria-label="Dia anterior">${icon('left')}</button>
      <div class="grow"><b>${esc(COMIDA.rotuloDia(key, hoje))}</b>${key !== hoje ? '<button class="linkbtn" data-a="comidaVoltar">Voltar para hoje</button>' : ''}</div>
      <button class="icon-btn" data-a="comidaDia" data-d="1" aria-label="Próximo dia" ${key >= hoje ? 'disabled' : ''}>${icon('right')}</button>
    </div>
    ${comidaTotal(COMIDA.totalDia(dia))}
    ${COMIDA.REFEICOES.map(r => mealHtml(r, dia, key, hoje)).join('')}`;
}
// Metas que valem hoje: com "calcular pelo meu peso" ligado, a proteína acompanha o peso registrado no Perfil.
function metasDoDia() { return COMIDA.metasEfetivas ? COMIDA.metasEfetivas(SC, S.body, Date.now()) : SC.metas; }
// Total do dia contra as metas: barra só onde há meta, roxa; proteína fica verde ao bater a meta.
function comidaTotal(t) {
  const pr = COMIDA.progresso(t, metasDoDia());
  const bar = p => p ? `<div class="track" aria-hidden="true"><i style="width:${(p.frac * 100).toFixed(0)}%"></i></div>` : '';
  const mac = [['p', 'Proteína'], ['c', 'Carboidrato'], ['g', 'Gordura']].map(([k, nome]) => {
    const p = pr[k];
    return `<div><span>${nome}</span><b class="num${k === 'p' && p && p.bateu ? ' up' : ''}">${fmtG(t[k])}${p ? '' : ' <small>g</small>'}</b>${p ? `<small class="ctot-de">de ${fmtNum(p.meta, 0)} g</small>` : ''}${bar(p)}</div>`;
  }).join('');
  const semMeta = !pr.kcal && !pr.p && !pr.c && !pr.g;
  return `<section class="card ctot" aria-label="Total do dia">
    <div class="ctot-top"><b class="ctot-kcal num">${fmtNum(t.kcal, 0)}</b><span class="muted">${pr.kcal ? `de ${fmtNum(pr.kcal.meta, 0)} kcal` : 'kcal'}</span></div>
    ${bar(pr.kcal)}
    <div class="ctot-mac">${mac}</div>
    ${semMeta ? '<button class="linkbtn ctot-hint" data-a="comidaConfig">Definir metas do dia</button>' : ''}
  </section>`;
}
function mealHtml(r, dia, key, hoje) {
  const itens = dia[r.id] || [];
  const ontem = !itens.length && ((SC.dias[COMIDA.somaDias(key, -1)] || {})[r.id] || []).length > 0;
  const meal = r.nome.toLowerCase();
  return `<section class="meal">
    <div class="meal-head"><h2 class="sec">${r.nome}</h2>${itens.length ? `<span class="num">${fmtNum(COMIDA.totalRefeicao(itens).kcal, 0)} <small>kcal</small></span>` : ''}</div>
    ${itens.length ? `<div class="flist">${itens.map(it => foodRowHtml(it, it.gramas, `data-a="foodEdit" data-m="${r.id}" data-id="${esc(it.id)}"`, '', 'Editar ')).join('')}</div>` : ''}
    <div class="meal-actions">
      <button class="restlink" data-a="foodAdd" data-m="${r.id}" aria-label="Adicionar alimento ao ${meal}">${icon('plus')} Alimento</button>
      ${ontem ? `<button class="restlink addlink" data-a="foodRepeat" data-m="${r.id}">${key === hoje ? 'Repetir ontem' : 'Repetir dia anterior'}</button>` : ''}
    </div>
  </section>`;
}

// Janela de adicionar: busca e mais usados; depois de escolher, a quantidade em gramas.
function foodSheet() {
  const f = ui.food;
  if (f.sel) return foodAmountView();
  return sheetHead(esc('Adicionar ao ' + mealOf(f.meal).nome.toLowerCase())) +
    `<label class="search">${icon('search')}<input type="search" placeholder="Buscar alimento" value="${esc(f.q)}" data-f="foodq" autocomplete="off" enterkeyhint="search" aria-label="Buscar alimento"></label>
    <div class="list" id="foodlist">${foodPickRows()}</div>`;
}
function foodPickRows() {
  const q = ui.food.q.trim();
  const create = `<button class="exrow create" data-a="foodCreate"><span class="avatar plus">${icon('plus')}</span>
    <span class="grow"><b>${q ? `Criar “${esc(q)}”` : 'Criar alimento'}</b><small class="muted">Com os valores do rótulo ou da sua receita</small></span></button>`;
  const row = a => {
    const g = a.gramas || a.porcao || 100;
    return foodRowHtml(a, g, `data-a="foodPick" data-ref="${esc(a.ref)}" data-g="${g}"`, a.meu ? ' <span class="tag">Meu</span>' : '');
  };
  if (!q) {
    const rec = comidaRecentes();
    return create + (rec.length ? `<p class="flist-h">Mais usados nos últimos 30 dias</p><div class="flist">${rec.map(row).join('')}</div>`
      : '<p class="muted pad">Busque pelo nome, como arroz, frango ou banana. Os valores vêm da tabela TACO.</p>');
  }
  const list = COMIDA.buscar(comidaBase(), q, 40);
  return create + (list.length ? `<div class="flist">${list.map(row).join('')}</div>`
    : '<p class="muted pad">Nenhum alimento com esse nome. Tente outra palavra ou crie o seu.</p>');
}
function foodAmountView() {
  const f = ui.food, a = f.sel, meal = mealOf(f.meal).nome.toLowerCase();
  const src = String(a.ref || '').startsWith('m:') ? 'Meu alimento' : 'Tabela TACO';
  return sheetHead(f.edit ? 'Editar quantidade' : esc('Adicionar ao ' + meal)) + `<div class="pad stack">
    <div class="fsel"><b>${esc(a.nome)}</b><small class="muted">${src}: ${fmtNum(a.kcal, 0)} kcal em 100 g</small></div>
    <label class="field"><span>Quantidade em gramas</span>
      <input class="cell qty num" inputmode="decimal" enterkeyhint="done" value="${f.gramas ? String(f.gramas).replace('.', ',') : ''}" data-f="foodg" id="foodg" autocomplete="off"></label>
    <dl class="facts two" id="foodvals">${foodVals()}</dl>
    ${f.edit
      ? `<button class="btn primary block" data-a="foodUpdate">Salvar quantidade</button>
        <button class="btn danger-ghost block" data-a="foodRemove">${esc('Remover do ' + meal)}</button>`
      : `<button class="btn primary block" data-a="foodSave">${esc('Adicionar ao ' + meal)}</button>
        <button class="btn ghost block" data-a="foodBack">Escolher outro alimento</button>`}
  </div>`;
}
function foodVals() {
  const v = COMIDA.valores(ui.food.sel, ui.food.gramas || 0);
  return `<div><dt>Calorias</dt><dd class="num">${fmtNum(v.kcal, 0)} kcal</dd></div>
    <div><dt>Proteína</dt><dd class="num">${fmtG(v.p)} g</dd></div>
    <div><dt>Carboidrato</dt><dd class="num">${fmtG(v.c)} g</dd></div>
    <div><dt>Gordura</dt><dd class="num">${fmtG(v.g)} g</dd></div>`;
}

// Configurações da comida: metas do dia, meus alimentos, exportar e importar, fonte da tabela.
function comidaConfigView() {
  const m = metasDoDia();
  const row = (k, nome, un) => `<div class="trow"><span class="grow">${nome}<small class="muted">${un} por dia</small></span>
    <input class="cell num" inputmode="numeric" value="${m[k] ?? ''}" placeholder="—" data-f="cmeta" data-k="${k}" aria-label="Meta de ${nome.toLowerCase()} em ${un} por dia"${k === 'p' && m.pAuto ? ' disabled' : ''}></div>`;
  return sheetHead('Comida') + `<div class="pad stack">
    <div><b class="cfg-t">Metas do dia</b><p class="muted small">Deixe em branco o que você não quer acompanhar.</p>
      ${row('kcal', 'Calorias', 'kcal')}${row('p', 'Proteína', 'g')}${protPesoHtml(m.pAuto)}${row('c', 'Carboidrato', 'g')}${row('g', 'Gordura', 'g')}</div>
    <button class="btn block" data-a="foodMine">Meus alimentos (${SC.meus.length})</button>
    <hr>
    <button class="btn block" data-a="comidaExport">Exportar alimentação (JSON)</button>
    <label class="btn block">Importar alimentação<input type="file" accept="application/json,.json" hidden data-f="comidaImport"></label>
    <p class="muted small">Importar só adiciona registros, alimentos e metas vazias: nada do que já está aqui é apagado. A alimentação não entra no backup dos treinos, então exporte ela aqui.</p>
    <hr>
    <p class="muted small">Valores dos alimentos: Tabela Brasileira de Composição de Alimentos (TACO), 4ª edição revisada e ampliada. NEPA/Unicamp, Campinas, 2011. Valores por 100 g da parte comestível.</p>
  </div>`;
}
// Proteína calculada pelo peso: interruptor, gramas por kg e de onde saiu o número.
function protPesoHtml(auto) {
  if (!COMIDA.metasEfetivas) return '';
  const fator = SC.metas.pFator;
  return `<div class="trow"><span class="grow">Calcular pelo meu peso</span><button class="toggle ${fator ? 'on' : ''}" data-a="protAuto" aria-label="Calcular a proteína pelo meu peso"><i></i></button></div>
    ${fator ? `<div class="chips wrap prot-fatores">${COMIDA.FATORES.map(v => `<button class="chip ${fator === v ? 'on' : ''}" data-a="protFator" data-v="${v.toFixed(1)}">${v.toFixed(1).replace('.', ',')} g/kg</button>`).join('')}</div>
    <p class="small prot-txt">${auto ? `Seu peso: ${fmtW(auto.kg)} ${unit()} (${fmtDate(auto.t, { day: 'numeric', month: 'short' })}). Meta: ${metasDoDia().p} g por dia.`
      : 'Registre seu peso em Perfil → Peso corporal para a meta acompanhar o seu peso.'}</p>` : ''}
    <p class="muted small prot-txt">Até 1,6 g por kg já ajuda a maioria; até 2,2 g pode ajudar mais, principalmente quando você está perdendo peso.</p>`;
}
function protPesoSalvar(fator) {
  SC.metas.pFator = fator;
  saveComida(); rerenderTopModal(); comidaViewOnly();
}
function foodMineView() {
  const list = SC.meus.slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return sheetHead('Meus alimentos') + `<div class="pad"><button class="btn primary block" data-a="foodMineNew">${icon('plus')} Criar alimento</button></div>
    ${list.length ? `<div class="flist">${list.map(m => foodRowHtml(meuFood(m), m.porcao || 100, `data-a="foodMineEdit" data-id="${esc(m.id)}"`, '', 'Editar ')).join('')}</div>`
      : '<p class="muted pad">Crie aqui o que você come e não está na tabela: o pão da padaria, um suplemento, uma receita sua. Use os valores do rótulo.</p>'}`;
}
function openFoodEditor(m, nome, onSaved) {
  if (m && m.porcao) { const v = COMIDA.valores(m, m.porcao); ui.newFood = { id: m.id, nome: m.nome, modo: 'porcao', porcao: m.porcao, ...v }; }
  else if (m) ui.newFood = { id: m.id, nome: m.nome, modo: '100', porcao: null, kcal: m.kcal, p: m.p, c: m.c, g: m.g };
  else ui.newFood = { id: null, nome: nome || '', modo: '100', porcao: null, kcal: null, p: null, c: null, g: null, onSaved };
  openModal(foodEditorView);
}
function foodEditorView() {
  const n = ui.newFood, val = v => v === null || v === undefined ? '' : String(v).replace('.', ',');
  const row = (k, nome, un) => `<div class="trow"><span class="grow">${nome} (${un})</span>
    <input class="cell num" inputmode="decimal" value="${val(n[k])}" placeholder="0" data-f="nf" data-k="${k}" aria-label="${nome} em ${un}"></div>`;
  const porcao = n.modo === 'porcao';
  return sheetHead(n.id ? 'Editar alimento' : 'Criar alimento') + `<div class="pad stack">
    <label class="field"><span>Nome</span><input class="input" placeholder="Ex.: Pão de queijo da padaria" value="${esc(n.nome)}" data-f="nf" data-k="nome" maxlength="60" autocomplete="off"></label>
    <div class="nf-modo"><span class="muted small">Os valores do rótulo são de</span>
      <div class="seg"><button class="${porcao ? '' : 'on'}" data-a="nfModo" data-v="100">100 g</button><button class="${porcao ? 'on' : ''}" data-a="nfModo" data-v="porcao">Uma porção</button></div></div>
    ${porcao ? `<label class="field"><span>Tamanho da porção (g)</span><input class="input" inputmode="decimal" value="${val(n.porcao)}" placeholder="Ex.: 30" data-f="nf" data-k="porcao" autocomplete="off"></label>` : ''}
    <div>${row('kcal', 'Calorias', 'kcal')}${row('p', 'Proteína', 'g')}${row('c', 'Carboidrato', 'g')}${row('g', 'Gordura', 'g')}</div>
    <button class="btn primary block" data-a="foodMineSave">Salvar alimento</button>
    ${n.id ? `<p class="muted small">Mudar os valores não muda o que você já registrou no diário.</p>
      <button class="btn danger-ghost block" data-a="foodMineDel">Apagar alimento</button>` : ''}
  </div>`;
}
// Atualiza só a tela da Comida por trás da janela (sem redesenhar a janela e perder o campo em foco).
function comidaViewOnly() { if (ui.tab === 'comida' && !(S.active && ui.workoutOpen)) $('#view').innerHTML = viewComida(); }
const gramasOk = g => g > 0 && g <= 5000;

Object.assign(A, {
  comidaDia(el) {
    const k = COMIDA.somaDias(comidaKey(), +el.dataset.d);
    ui.comidaDia = k < comidaHoje() ? k : null; render();
  },
  comidaVoltar() { ui.comidaDia = null; render(); },
  protAuto() { if (SC) protPesoSalvar(SC.metas.pFator ? null : COMIDA.FATOR_PADRAO); },
  protFator(el) { if (SC) protPesoSalvar(+el.dataset.v); },
  comidaConfig() { if (SC) openModal(comidaConfigView); }, // antes de carregar o diário não há o que mostrar
  foodAdd(el) { ui.food = { key: comidaKey(), meal: el.dataset.m, q: '', sel: null, gramas: 100, edit: null }; openModal(foodSheet); },
  foodPick(el) {
    const ref = el.dataset.ref;
    const a = comidaFood(ref) || comidaRecentes().find(x => x.ref === ref);
    if (!a) return;
    ui.food.sel = a; ui.food.gramas = num(el.dataset.g) || a.porcao || 100;
    rerenderTopModal();
    const g = $('#foodg'); if (g) g.focus();
  },
  foodBack() { ui.food.sel = null; rerenderTopModal(); },
  foodSave() {
    const f = ui.food, a = f.sel;
    if (!gramasOk(f.gramas)) { toast('Informe a quantidade em gramas'); return; }
    const dia = SC.dias[f.key] = SC.dias[f.key] || {};
    (dia[f.meal] = dia[f.meal] || []).push({ id: uid(), ref: a.ref, nome: a.nome, gramas: f.gramas, kcal: a.kcal, p: a.p, c: a.c, g: a.g });
    saveComida(); ui.food = null; closeModal(); render();
    toast('Adicionado ao ' + mealOf(f.meal).nome.toLowerCase(), 'check');
  },
  foodEdit(el) {
    const key = comidaKey(), it = ((SC.dias[key] || {})[el.dataset.m] || []).find(x => x.id === el.dataset.id);
    if (!it) { render(); return; } // tela de outro dia (virou a meia-noite): mostra o dia certo
    ui.food = { key, meal: el.dataset.m, q: '', sel: it, gramas: it.gramas, edit: it.id };
    openModal(foodSheet);
  },
  foodUpdate() {
    const f = ui.food;
    if (!gramasOk(f.gramas)) { toast('Informe a quantidade em gramas'); return; }
    const it = ((SC.dias[f.key] || {})[f.meal] || []).find(x => x.id === f.edit);
    if (it) { it.gramas = f.gramas; saveComida(); }
    ui.food = null; closeModal(); render();
  },
  foodRemove() {
    const f = ui.food, dia = SC.dias[f.key];
    if (dia && dia[f.meal]) {
      dia[f.meal] = dia[f.meal].filter(x => x.id !== f.edit);
      if (!dia[f.meal].length) delete dia[f.meal];
      if (!Object.keys(dia).length) delete SC.dias[f.key];
      saveComida();
    }
    ui.food = null; closeModal(); render();
    toast('Removido do ' + mealOf(f.meal).nome.toLowerCase());
  },
  foodRepeat(el) {
    const key = comidaKey(), meal = el.dataset.m;
    const copia = COMIDA.repetir(SC.dias, key, meal, uid);
    if (!copia.length) return;
    const dia = SC.dias[key] = SC.dias[key] || {};
    dia[meal] = (dia[meal] || []).concat(copia);
    saveComida(); render();
    toast(copia.length === 1 ? '1 alimento copiado' : `${copia.length} alimentos copiados`, 'check');
  },
  foodCreate() {
    // cria um alimento no meio do registro e já deixa ele escolhido
    openFoodEditor(null, ui.food.q.trim(), id => {
      const a = comidaFood('m:' + id);
      if (a) { ui.food.sel = a; ui.food.gramas = a.porcao || 100; }
      rerenderTopModal();
    });
  },
  foodMine() { openModal(foodMineView); },
  foodMineNew() { openFoodEditor(null, ''); },
  foodMineEdit(el) { const m = SC.meus.find(x => x.id === el.dataset.id); if (m) openFoodEditor(m); },
  nfModo(el) { ui.newFood.modo = el.dataset.v; rerenderTopModal(); },
  foodMineSave() {
    const n = ui.newFood, porcao = n.modo === 'porcao' ? n.porcao : 100;
    const a = { nome: (n.nome || '').trim(), kcal: n.kcal, p: n.p || 0, c: n.c || 0, g: n.g || 0, porcao };
    const err = COMIDA.validarAlimento(a);
    if (err) { toast(err); return; }
    if (SC.meus.some(m => m.id !== n.id && norm(m.nome) === norm(a.nome))) { toast('Você já tem um alimento com esse nome'); return; }
    const v = COMIDA.porCem(a, porcao);
    const dados = { nome: a.nome, kcal: v.kcal, p: v.p, c: v.c, g: v.g };
    if (n.modo === 'porcao') dados.porcao = porcao;
    let id = n.id;
    if (id) { const m = SC.meus.find(x => x.id === id); if (!m) return; delete m.porcao; Object.assign(m, dados); }
    else { id = uid(); SC.meus.push({ id, ...dados }); }
    saveComida();
    const onSaved = n.onSaved;
    ui.newFood = null; closeModal();
    if (onSaved) onSaved(id); else renderModals(true); // a lista e a contagem nas janelas de baixo
    toast(n.id ? 'Alimento atualizado' : 'Alimento criado', 'check');
  },
  foodMineDel() {
    const m = SC.meus.find(x => x.id === ui.newFood.id);
    if (!m) return;
    confirmBox('Apagar alimento?', `“${m.nome}” sai de Meus alimentos. O que você já registrou no diário continua igual.`, 'Apagar', () => {
      SC.meus = SC.meus.filter(x => x.id !== m.id); saveComida();
      ui.newFood = null; closeModal(); renderModals(true); toast('Alimento apagado');
    });
  },
  async comidaExport() {
    const name = `fit-training-alimentacao-${comidaHoje()}.json`;
    const text = JSON.stringify(COMIDA.exportar(SC, Date.now()), null, 2);
    // No celular, abre a folha de compartilhar; no computador, baixa o arquivo (como o backup dos treinos).
    try {
      const file = new File([text], name, { type: 'application/json' });
      const touch = matchMedia('(pointer: coarse)').matches;
      if (touch && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Alimentação Fit Training' });
        toast('Alimentação exportada', 'check');
        return;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      /* outro erro: cai no download */
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast('Alimentação exportada', 'check');
  }
});

document.addEventListener('input', e => {
  const el = e.target, f = el.dataset && el.dataset.f;
  if (!f || !f.startsWith('evo')) return;
  if (f === 'evocmp') { // régua do comparar: move sem redesenhar a janela
    if (ui.evoCmp) ui.evoCmp.x = +el.value;
    const s = $('#evosobre');
    if (s) s.style.setProperty('--x', el.value + '%');
    return;
  }
  const fo = ui.evoForm;
  if (!fo) return;
  if (f === 'evokg') fo.kg = el.value;
  else if (f === 'evom') fo.medidas[el.dataset.k] = el.value;
  else if (f === 'evodata') fo.data = el.value;
});
document.addEventListener('change', e => {
  const el = e.target, f = el.dataset && el.dataset.f;
  if (!f || !f.startsWith('evo')) return;
  if (f === 'evodata' && ui.evoForm) ui.evoForm.data = el.value; // alguns celulares só avisam a data no fim
  else if (f === 'evofoto') evoEscolherFoto(el);
  else if (f === 'evoimport' && el.files && el.files[0]) { const file = el.files[0]; el.value = ''; evoImportar(file); }
  else if ((f === 'evoantes' || f === 'evoagora') && ui.evoCmp) {
    const k = ui.evoCmp;
    k[f === 'evoantes' ? 'antes' : 'agora'] = el.value;
    const comum = EVO.posesEmComum(evoAchar(k.antes), evoAchar(k.agora));
    if (!comum.includes(k.pose) && comum.length) k.pose = comum[0];
    rerenderTopModal();
  }
});
document.addEventListener('input', e => {
  const el = e.target, f = el.dataset.f;
  if (!COMIDA || !SC || !f) return;
  if (f === 'foodq' && ui.food) { ui.food.q = el.value; const l = $('#foodlist'); if (l) l.innerHTML = foodPickRows(); }
  else if (f === 'foodg' && ui.food) {
    const v = num(el.value);
    ui.food.gramas = v === null ? 0 : Math.round(v * 10) / 10;
    const d = $('#foodvals'); if (d) d.innerHTML = foodVals();
  } else if (f === 'cmeta') {
    const v = num(el.value.replace(/\.(?=\d{3}(?!\d))/g, '')); // "2.000" é dois mil, não 2
    SC.metas[el.dataset.k] = v && v > 0 ? Math.round(v) : null;
    saveComida(); comidaViewOnly();
  } else if (f === 'nf' && ui.newFood) { const k = el.dataset.k; ui.newFood[k] = k === 'nome' ? el.value : num(el.value); }
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || !COMIDA || !e.target.dataset) return;
  const f = e.target.dataset.f;
  if (f === 'foodg' && ui.food) { e.preventDefault(); if (ui.food.edit) A.foodUpdate(); else A.foodSave(); }
  else if (f === 'foodq') { e.preventDefault(); e.target.blur(); }
});
// Importar só adiciona (regra em comida.js); recusa o backup dos treinos com um aviso.
document.addEventListener('change', e => {
  const el = e.target;
  if (!COMIDA || !SC || el.dataset.f !== 'comidaImport' || !el.files[0]) return;
  const file = el.files[0];
  el.value = ''; // permite escolher o mesmo arquivo de novo
  const rd = new FileReader();
  rd.onload = () => {
    let d;
    try { d = JSON.parse(rd.result); } catch (err) { toast('Arquivo inválido'); return; }
    let r;
    try { r = COMIDA.importar(SC, d); } catch (err) { toast(err.message || 'Arquivo inválido'); return; }
    SC = r.estado; saveComida(); renderModals(true); comidaViewOnly();
    toast(r.itens || r.alimentos || r.metas ? `Importado: ${r.itens} registro(s) e ${r.alimentos} alimento(s)` : 'Nada novo nesse arquivo', 'check');
  };
  rd.onerror = () => toast('Não foi possível ler o arquivo');
  rd.readAsText(file);
});
// App aberto em duas abas: quando uma salva a alimentação, a outra passa a usar os dados novos.
addEventListener('storage', e => {
  if (!COMIDA || e.key !== COMIDA_KEY || comidaModo !== 'local') return;
  SC = loadComida();
  if (ui.tab === 'comida') render();
});
// No IndexedDB a outra aba avisa pelo canal.
if (comidaCanal) comidaCanal.onmessage = () => {
  if (comidaModo !== 'idb') return;
  ComidaDados.ler().then(d => { if (d) { SC = COMIDA.normalizar(d); comidaViewOnly(); } }).catch(() => { /* segue com o que tem */ });
};
// Voltou ao app depois da meia-noite: o diário passa para o dia novo.
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !COMIDA || !SC || ui.tab !== 'comida' || ui.comidaVisto === comidaHoje()) return;
  if (!(S.active && ui.workoutOpen) && !ui.modals.length) render();
});

/* ---------- Nuvem: cópia automática no GitHub da própria pessoa ---------- */
// Repositório PRIVADO da pessoa e a chave de acesso que ela mesma criou. A chave fica só neste aparelho
// (fora do backup). Envia sozinho: os treinos 2 s depois de salvar (fora de um treino em andamento) e a
// comida 4 s depois da última mudança. Sem internet, espera e envia quando ela volta. Nunca troca sozinho
// a cópia da nuvem por um aparelho vazio ou com bem menos dados. Regras e conversa com o GitHub: nuvem.js.
function nuvemCfg() { try { return JSON.parse(localStorage.getItem(NUVEM_KEY)) || null; } catch (e) { return null; } }
function nuvemGuardar(c) { try { if (c) localStorage.setItem(NUVEM_KEY, JSON.stringify(c)); else localStorage.removeItem(NUVEM_KEY); } catch (e) { /* sem espaço: segue */ } }
function nuvemQtd(qual, texto) {
  try { const d = JSON.parse(texto); return qual === 'treinos' ? (Array.isArray(d.workouts) ? d.workouts.length : null) : Object.keys(d.dias || {}).length; }
  catch (e) { return null; }
}
function nuvemDados(qual) {
  if (qual === 'treinos') return { texto: JSON.stringify(S), qtd: S.workouts.length };
  if (!COMIDA || !SC) return null;
  return { texto: JSON.stringify(COMIDA.exportar(SC, Date.now())), qtd: Object.keys(SC.dias).length };
}
function nuvemMudou(qual) {
  const c = NUV && nuvemCfg();
  if (!c) return;
  nuvem.mudancas[qual]++;
  c.pendente = c.pendente || {};
  if (!c.pendente[qual]) { c.pendente[qual] = true; nuvemGuardar(c); }
  clearTimeout(nuvem.timers[qual]);
  if (qual === 'treinos' && S.active) return; // durante o treino espera ele acabar
  nuvem.timers[qual] = setTimeout(() => nuvemEnviar(qual), qual === 'treinos' ? 2000 : 4000);
}
const NUVEM_AVISO = {
  treinos: 'A nuvem tem mais treinos que este aparelho, então não enviei sozinho. Baixe da nuvem ou toque em Enviar agora.',
  comida: 'A nuvem tem mais dias de comida que este aparelho, então não enviei a comida sozinho. Baixe da nuvem para juntar.'
};
// op.forcar: a pessoa escolheu trocar a cópia da nuvem; op.avisar: mostra o erro na tela.
async function nuvemEnviar(qual, op = {}) {
  const c = NUV && nuvemCfg();
  if (!c || nuvem.enviando[qual]) return false;
  const dados = nuvemDados(qual);
  if (!dados) return false;
  const antes = (c.enviado || {})[qual] || null, versao = nuvem.mudancas[qual];
  const atualizar = fn => { const c2 = nuvemCfg(); if (c2 && c2.repo === c.repo && c2.token === c.token) { fn(c2); nuvemGuardar(c2); } };
  if (!op.forcar && !NUV.podeEnviarSozinho(dados.qtd, antes ? antes.qtd : null)) {
    atualizar(c2 => {
      if (antes && antes.qtd) c2.avisos = Object.assign({}, c2.avisos, { [qual]: NUVEM_AVISO[qual] });
      else if (c2.pendente) delete c2.pendente[qual]; // nada a enviar
    });
    nuvemRedesenhar(); return false;
  }
  nuvem.enviando[qual] = true; nuvemRedesenhar();
  const cli = NUV.cliente({ repo: c.repo, token: c.token }), arq = qual + '.json';
  const msg = (qual === 'treinos' ? 'Treinos' : 'Alimentação') + ', ' + new Date().toLocaleString('pt-BR');
  try {
    let sha;
    try { sha = await cli.gravar(arq, dados.texto, antes && antes.sha, msg); }
    catch (e) {
      if (!e.conflito) throw e;
      // a cópia mudou em outro aparelho: relê e confere de novo antes de gravar por cima
      const la = await cli.ler(arq), qtdLa = la ? nuvemQtd(qual, la.texto) : null;
      if (!op.forcar && !NUV.podeEnviarSozinho(dados.qtd, qtdLa)) {
        if (la) atualizar(c2 => {
          c2.enviado = Object.assign({}, c2.enviado, { [qual]: { sha: la.sha, qtd: qtdLa, t: antes && antes.t } });
          c2.avisos = Object.assign({}, c2.avisos, { [qual]: NUVEM_AVISO[qual] });
        });
        return false;
      }
      sha = await cli.gravar(arq, dados.texto, la ? la.sha : null, msg);
    }
    atualizar(c2 => {
      c2.enviado = Object.assign({}, c2.enviado, { [qual]: { sha, qtd: dados.qtd, t: Date.now() } });
      if (c2.avisos) delete c2.avisos[qual];
      if (c2.pendente && nuvem.mudancas[qual] === versao) delete c2.pendente[qual];
      c2.erro = null; c2.semRede = false;
    });
    if (nuvem.mudancas[qual] !== versao) nuvemMudou(qual); // mudou de novo durante o envio
    return true;
  } catch (e) {
    atualizar(c2 => { c2.semRede = !!e.rede; c2.erro = e.rede ? null : e.message; });
    if (op.avisar) toast(e.message);
    return false;
  } finally { nuvem.enviando[qual] = false; nuvemRedesenhar(); }
}
// Ficou algo para enviar (app fechado, sem internet): tenta de novo.
function nuvemRetomar() {
  const c = NUV && nuvemCfg();
  if (!c || !c.pendente) return;
  for (const q of ['treinos', 'comida']) if (c.pendente[q] && !(q === 'treinos' && S.active)) nuvemEnviar(q);
}
addEventListener('online', nuvemRetomar);
document.addEventListener('visibilitychange', () => { if (!document.hidden) nuvemRetomar(); });
function nuvemStatus(c) {
  if (!c) return 'Desligada';
  if (nuvem.enviando.treinos || nuvem.enviando.comida) return 'Enviando…';
  if (c.erro) return c.erro;
  const av = c.avisos && (c.avisos.treinos || c.avisos.comida);
  if (av) return av;
  const pend = c.pendente && (c.pendente.treinos || c.pendente.comida);
  if (pend && c.semRede) return 'Sem internet. Envia sozinho quando ela voltar.';
  const ts = Object.values(c.enviado || {}).map(x => x && x.t).filter(Boolean);
  if (!ts.length) return pend ? 'Enviando em instantes.' : 'Ainda não enviou nada.';
  const t = Math.max(...ts);
  return 'Último envio: ' + fmtDate(t, { day: 'numeric', month: 'short' }) + ', ' + new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}
function nuvemRedesenhar() {
  const c = nuvemCfg();
  for (const el of document.querySelectorAll('#nuvemstatus, #nuvemcurto')) el.textContent = nuvemStatus(c);
}
function nuvemView() {
  if (!NUV) return sheetHead('Cópia na nuvem') + '<p class="pad muted">Não foi possível abrir a parte da nuvem. Feche o app e abra de novo com internet.</p>';
  const c = nuvemCfg();
  if (!c) return sheetHead('Cópia na nuvem') + `<div class="pad stack">
    <p class="muted">Guarda uma cópia dos treinos e da alimentação num repositório <b class="fg">privado</b> do seu GitHub, sozinho, depois de cada treino. É grátis. As fotos não vão.</p>
    <label class="field"><span>Repositório</span><input class="input" id="nuvemrepo" placeholder="seu-usuario/fit-training-dados" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
    <label class="field"><span>Chave de acesso</span><input class="input" id="nuvemchave" type="password" placeholder="github_pat_…" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
    <button class="btn primary block" data-a="nuvemConectar">Conectar</button>
    <h3 class="sec">Como criar (uma vez só)</h3>
    <ol class="nuvem-passos">
      <li>No GitHub, crie um repositório <b class="fg">privado</b> (por exemplo, fit-training-dados).</li>
      <li>Abra Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token.</li>
      <li>Em Repository access, escolha <b class="fg">Only select repositories</b> e marque só esse repositório. Em Permissions → Contents, escolha <b class="fg">Read and write</b>.</li>
      <li>Gere a chave, copie e cole aqui. Ela fica só neste aparelho e não vai no backup.</li>
    </ol></div>`;
  return sheetHead('Cópia na nuvem') + `<div class="pad stack">
    <p>Conectado a <b>${esc(c.repo)}</b></p>
    <p class="muted" id="nuvemstatus">${esc(nuvemStatus(c))}</p>
    <button class="btn primary block" data-a="nuvemEnviarAgora">Enviar agora</button>
    <button class="btn block" data-a="nuvemBaixar">Baixar da nuvem</button>
    <button class="btn ghost block" data-a="nuvemDesconectar">Desconectar</button>
    <p class="muted small">Cada envio fica no histórico do repositório: dá para voltar uma versão antiga pelo GitHub. As fotos não vão; use Exportar fotos.</p></div>`;
}
Object.assign(A, {
  nuvem() { openModal(nuvemView); },
  async nuvemConectar(el) {
    if (!NUV) return;
    const repo = NUV.lerRepo(($('#nuvemrepo') || {}).value), token = (($('#nuvemchave') || {}).value || '').trim();
    if (!repo) { toast('Escreva o repositório assim: seu-usuario/nome'); return; }
    if (!token) { toast('Cole a chave de acesso do GitHub'); return; }
    el.disabled = true; el.textContent = 'Conectando…';
    const volta = msg => { el.disabled = false; el.textContent = 'Conectar'; toast(msg); };
    const cli = NUV.cliente({ repo, token });
    let t, f;
    try {
      const v = await cli.verificar();
      if (!v.privado) { volta('Esse repositório é público. Use um repositório privado para os seus dados.'); return; }
      if (!v.podeEscrever) { volta('A chave não pode gravar nesse repositório. Dê a permissão Contents: Read and write.'); return; }
      [t, f] = await Promise.all([cli.ler('treinos.json'), cli.ler('comida.json')]);
    } catch (e) { volta(e.message); return; }
    const c = { repo, token, enviado: {}, pendente: {}, avisos: {}, erro: null };
    if (t) c.enviado.treinos = { sha: t.sha, qtd: nuvemQtd('treinos', t.texto), t: null };
    if (f) c.enviado.comida = { sha: f.sha, qtd: nuvemQtd('comida', f.texto), t: null };
    nuvemGuardar(c);
    // a comida da nuvem é juntada à deste aparelho (só adiciona); depois vai de volta, junta
    if (f && COMIDA && SC) { try { SC = COMIDA.importar(SC, JSON.parse(f.texto)).estado; } catch (e) { /* ilegível: fica a daqui */ } }
    if (COMIDA && SC) saveComida();
    rerenderTopModal(); toast('Nuvem conectada', 'check');
    const local = S.workouts.length, la = t ? c.enviado.treinos.qtd : null;
    if (!la) { if (local) nuvemEnviar('treinos', { avisar: true }); return; }
    // a nuvem já tem treinos: a pessoa escolhe qual fica
    menu(`A nuvem já tem ${la} ${la === 1 ? 'treino' : 'treinos'}`, [
      { label: `Baixar da nuvem (troca os ${local} deste aparelho)`, fn: () => { closeModal(); A.nuvemBaixar(); } },
      ...(local ? [{ label: `Enviar este aparelho (${local}) para a nuvem`, fn: () => { closeModal(); nuvemEnviar('treinos', { forcar: true, avisar: true }); } }] : []),
      { label: 'Decidir depois', fn: () => closeModal() }
    ]);
  },
  nuvemEnviarAgora() {
    const c = NUV && nuvemCfg();
    if (!c) return;
    const qtd = S.workouts.length, la = c.enviado && c.enviado.treinos ? c.enviado.treinos.qtd : null;
    if (!qtd && !(SC && Object.keys(SC.dias).length)) { toast('Nada para enviar: este aparelho ainda não tem treinos nem comida.'); return; }
    const vai = async forcar => {
      const a = await nuvemEnviar('treinos', { forcar, avisar: true }), b = await nuvemEnviar('comida', { avisar: true });
      if (a || b) toast('Enviado para a nuvem', 'check');
    };
    if (la && !NUV.podeEnviarSozinho(qtd, la)) {
      confirmBox('Enviar mesmo assim?', `A nuvem tem ${la} treinos e este aparelho tem ${qtd}. A cópia da nuvem será trocada pela deste aparelho (a anterior continua no histórico do GitHub).`, 'Enviar', () => vai(true));
    } else vai(false);
  },
  async nuvemBaixar() {
    const c = NUV && nuvemCfg();
    if (!c) return;
    const cli = NUV.cliente({ repo: c.repo, token: c.token });
    let t, f;
    try { [t, f] = await Promise.all([cli.ler('treinos.json'), cli.ler('comida.json')]); } catch (e) { toast(e.message); return; }
    let d = null;
    try { d = t ? JSON.parse(t.texto) : null; } catch (e) { d = null; }
    if (d && !Array.isArray(d.workouts)) d = null;
    if (!d && !f) { toast('A nuvem ainda não tem cópia'); return; }
    const n = d ? d.workouts.length : 0;
    confirmBox('Baixar da nuvem?', (d ? `Os ${S.workouts.length} treinos deste aparelho serão trocados pelos ${n} da nuvem. Dá para desfazer em Configurações. ` : '') +
      (f ? 'A alimentação da nuvem será juntada à deste aparelho, sem apagar nada.' : ''), 'Baixar', () => {
      if (d) { snapshotPrev(); stopRest(); ui.workoutOpen = false; applyState(d); }
      if (f && COMIDA && SC) { try { SC = COMIDA.importar(SC, JSON.parse(f.texto)).estado; saveComida(); } catch (e) { /* ilegível: fica a daqui */ } }
      const c2 = nuvemCfg();
      if (c2) {
        c2.enviado = Object.assign({}, c2.enviado);
        if (t) c2.enviado.treinos = { sha: t.sha, qtd: n, t: (c2.enviado.treinos || {}).t || null };
        if (f) c2.enviado.comida = { sha: f.sha, qtd: nuvemQtd('comida', f.texto), t: (c2.enviado.comida || {}).t || null };
        c2.avisos = {}; nuvemGuardar(c2);
      }
      closeAllModals(); render(); toast(d ? `Baixado da nuvem: ${n} ${n === 1 ? 'treino' : 'treinos'}` : 'Alimentação baixada da nuvem', 'check');
    });
  },
  nuvemDesconectar() {
    confirmBox('Desconectar da nuvem?', 'A chave sai deste aparelho e o app para de enviar. A cópia que já está no GitHub continua lá.', 'Desconectar', () => {
      for (const q in nuvem.timers) clearTimeout(nuvem.timers[q]);
      nuvemGuardar(null); closeAllModals(); toast('Nuvem desconectada');
    });
  }
});

/* ---------- eventos ---------- */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]');
  if (!el || el.disabled) return;
  const fn = A[el.dataset.a];
  if (fn) { e.preventDefault(); fn(el, e); }
});

document.addEventListener('input', e => {
  const el = e.target, f = el.dataset.f;
  if (!f) return;
  const scope = el.dataset.scope;
  switch (f) {
    case 'w': case 'r': {
      const s = scopeObj(scope).exercises[+el.dataset.e].sets[+el.dataset.s];
      const v = num(el.value);
      if (f === 'w') s.w = v === null ? null : fromDisp(Math.max(0, v));
      else s.r = v === null ? null : Math.max(0, Math.round(v));
      if (scope === 'active') {
        save(); refreshWorkoutStats();
        const ei = +el.dataset.e, si = +el.dataset.s, e2 = S.active.exercises[ei];
        const p = prevForSet(e2, si);
        const d = document.querySelector(`[data-delta="${ei}-${si}"]`);
        if (d) d.innerHTML = deltaHtml(s, p);
        // verde ao superar a última vez, atualizado enquanto digita
        const row = el.closest('.setrow');
        if (row && PROG) {
          const pg = progOf(e2), t = PROG.progTarget(p, PROG.progAllTop(lastSetsFor(e2.exId, ctxOf(S.active)), pg), pg);
          const u = PROG.progUp({ w: s.w ?? (t ? t.w : null), r: s.r }, p);
          row.querySelector('[data-f="w"]').classList.toggle('up', u.w);
          row.querySelector('[data-f="r"]').classList.toggle('up', u.r);
        }
      }
      break;
    }
    case 'note': scopeObj(scope).exercises[+el.dataset.e].notes = el.value; if (scope === 'active') save(); autoGrow(el); break;
    case 'wname': S.active.name = el.value; save(); break;
    case 'rname': ui.draft.name = el.value; break;
    case 'wstart': { const t = new Date(el.value).getTime(); if (!isNaN(t)) ui.draft.start = t; break; }
    case 'wdur': { const v = num(el.value); ui.draft._dur = v && v > 0 ? Math.round(v) : 1; break; }
    case 'exq': ui.exQ = el.value; $('#exlist').innerHTML = exListHtml(); break;
    case 'metaalvo': ui.meta.alvo = el.value; break;
    case 'pickq': ui.pick.q = el.value; $('#picklist').innerHTML = pickRows(); break;
    case 'nxname': ui.newEx.name = el.value; break;
    case 'bar': { const v = num(el.value); if (v !== null && v >= 0) { S.settings.bar = fromDisp(v); save(); } break; }
  }
});
document.addEventListener('change', e => {
  const el = e.target, f = el.dataset.f;
  if (f === 'nxmuscle') ui.newEx.muscle = el.value;
  if (f === 'nxequip') ui.newEx.equipment = el.value;
  if (f === 'nxkind') ui.newEx.kind = el.value;
  if (f === 'import' && el.files[0]) {
    const file = el.files[0];
    el.value = ''; // permite escolher o mesmo arquivo de novo
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const d = JSON.parse(rd.result);
        if (!d || !Array.isArray(d.workouts)) throw new Error('formato');
        snapshotPrev();
        stopRest(); ui.workoutOpen = false;
        applyState(d); closeAllModals(); render();
        toast(`Backup importado: ${S.workouts.length} treino(s)`);
      } catch (err) { toast('Arquivo inválido'); }
    };
    rd.onerror = () => toast('Não foi possível ler o arquivo');
    rd.readAsText(file);
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && ui.modals.length) closeModal();
  if (e.key === 'Enter' && e.target.id === 'bodyw') A.addBody();
  if (e.key === 'Enter' && e.target.id === 'metaalvo') A.saveMeta();
  if (e.key === 'Enter' && e.target.id === 'platein') A.plateCalc();
  if (e.key === 'Enter' && e.target.classList.contains('cell') && e.target.dataset.f) {
    const row = e.target.closest('.setrow');
    if (!row) return;
    e.preventDefault();
    if (e.target.dataset.f === 'w') row.querySelector('[data-f="r"]').focus();
    else { const chk = row.querySelector('.chk:not(.on)'); if (chk) chk.click(); else e.target.blur(); }
  }
});
document.addEventListener('focusin', e => { if (e.target.classList.contains('cell')) e.target.select(); });
function autoGrow(el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; }

/* ---------- gestos: deslizar série para remover / segurar exercício para reordenar ---------- */
const SWIPE_W = 92;
let swipe = null, openSwipe = null, dragEx = null, suppressClickUntil = 0;

function closeSwipe(except) {
  if (openSwipe && openSwipe !== except) {
    const r = openSwipe.querySelector('.setrow');
    openSwipe.classList.remove('open'); if (r) r.style.transform = '';
    openSwipe = null;
  }
}
function swipeSet(wrap, x, animate) {
  const row = wrap.querySelector('.setrow');
  row.style.transition = animate ? 'transform .2s cubic-bezier(.2, .8, .2, 1)' : 'none';
  row.style.transform = x ? `translateX(${x}px)` : '';
  wrap.classList.toggle('open', x < 0);
}
document.addEventListener('pointerdown', e => {
  const wrap = e.target.closest('.swipe');
  if (!e.target.closest('.swipe-del')) closeSwipe(wrap && wrap.classList.contains('open') ? wrap : null);
  if (!wrap || e.target.closest('.swipe-del') || (e.pointerType === 'mouse' && (e.button !== 0 || e.target.closest('input')))) return;
  swipe = { wrap, id: e.pointerId, x0: e.clientX, y0: e.clientY, base: wrap.classList.contains('open') ? -SWIPE_W : 0, on: false };
});
document.addEventListener('pointermove', e => {
  if (!swipe || e.pointerId !== swipe.id) return;
  const dx = e.clientX - swipe.x0, dy = e.clientY - swipe.y0;
  if (!swipe.on) {
    if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { swipe = null; return; } // é rolagem
    if (Math.abs(dx) < 10) return;
    swipe.on = true; swipe.wrap.classList.add('swiping');
    try { swipe.wrap.querySelector('.setrow').setPointerCapture(e.pointerId); } catch (err) { /* ignorado */ }
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }
  swipeSet(swipe.wrap, Math.max(-SWIPE_W * 1.25, Math.min(0, swipe.base + dx)), false);
});
function endSwipe(e) {
  if (!swipe || e.pointerId !== swipe.id) return;
  const s = swipe; swipe = null;
  if (!s.on) { if (s.base) closeSwipe(); return; }
  suppressClickUntil = Date.now() + 350;
  s.wrap.classList.remove('swiping');
  const cur = new DOMMatrix(getComputedStyle(s.wrap.querySelector('.setrow')).transform).m41;
  const open = cur < -SWIPE_W / 2;
  swipeSet(s.wrap, open ? -SWIPE_W : 0, true);
  openSwipe = open ? s.wrap : null;
}
document.addEventListener('pointerup', endSwipe);
document.addEventListener('pointercancel', endSwipe);

function scrollParentOf(el) {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return document.scrollingElement;
}
function dragMove() {
  const d = dragEx; if (!d || !d.on) return;
  const { card, parent } = d;
  card.style.transform = 'none';
  let top = card.getBoundingClientRect().top;
  const cy = d.y;
  // troca de lugar com o vizinho quando o dedo passa do meio dele
  for (const sib of [...parent.querySelectorAll(':scope > .excard')]) {
    if (sib === card) continue;
    const r = sib.getBoundingClientRect(), mid = r.top + r.height / 2;
    const after = card.compareDocumentPosition(sib) & Node.DOCUMENT_POSITION_FOLLOWING;
    if (after && cy > mid) { parent.insertBefore(card, sib.nextSibling); top = card.getBoundingClientRect().top; }
    else if (!after && cy < mid) { parent.insertBefore(card, sib); top = card.getBoundingClientRect().top; }
  }
  card.style.transform = `translateY(${d.y - d.grab - top}px) scale(1.02)`;
}
function dragLoop() {
  const d = dragEx; if (!d || !d.on) return;
  const sc = d.scroller, vh = sc === document.scrollingElement ? innerHeight : sc.getBoundingClientRect().bottom;
  const vt = sc === document.scrollingElement ? 0 : sc.getBoundingClientRect().top;
  let v = 0;
  if (d.y < vt + 90) v = -Math.min(14, (vt + 90 - d.y) / 5);
  else if (d.y > vh - 90) v = Math.min(14, (d.y - (vh - 90)) / 5);
  if (v) { sc.scrollTop += v; dragMove(); }
  d.raf = requestAnimationFrame(dragLoop);
}
function endDrag(commit) {
  const d = dragEx; if (!d) return;
  dragEx = null;
  clearTimeout(d.timer); cancelAnimationFrame(d.raf);
  if (!d.on) return;
  suppressClickUntil = Date.now() + 400;
  d.card.classList.remove('dragging'); d.card.style.transform = '';
  document.body.classList.remove('dragging-ex');
  const order = [...d.parent.querySelectorAll(':scope > .excard')].map(c => +c.dataset.e);
  const changed = order.some((v, i) => v !== i);
  if (commit && changed) {
    const o = scopeObj(d.scope);
    o.exercises = order.map(i => o.exercises[i]);
    if (d.scope === 'active') { save(); render(); } else rerenderTopModal();
  } else if (changed) { if (d.scope === 'active') render(); else rerenderTopModal(); }
}
document.addEventListener('pointerdown', e => {
  const head = e.target.closest('.excard-head');
  if (!head || e.target.closest('.icon-btn') || (e.pointerType === 'mouse' && e.button !== 0)) return;
  const card = head.closest('.excard');
  if (!card || card.parentElement.querySelectorAll(':scope > .excard').length < 2) return;
  const d = dragEx = { card, parent: card.parentElement, scope: card.dataset.scope, id: e.pointerId, x0: e.clientX, y0: e.clientY, y: e.clientY, on: false };
  d.timer = setTimeout(() => {
    d.on = true; d.grab = d.y0 - card.getBoundingClientRect().top; d.scroller = scrollParentOf(card);
    card.classList.add('dragging'); document.body.classList.add('dragging-ex');
    if (navigator.vibrate) try { navigator.vibrate(18); } catch (err) { /* ignorado */ }
    closeSwipe(); dragMove(); d.raf = requestAnimationFrame(dragLoop);
  }, 380);
});
document.addEventListener('pointermove', e => {
  const d = dragEx; if (!d || e.pointerId !== d.id) return;
  d.y = e.clientY;
  if (!d.on) { if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > 9) { clearTimeout(d.timer); dragEx = null; } return; }
  dragMove();
});
document.addEventListener('pointerup', e => { if (dragEx && e.pointerId === dragEx.id) endDrag(true); });
document.addEventListener('pointercancel', e => { if (dragEx && e.pointerId === dragEx.id) endDrag(true); });
document.addEventListener('touchmove', e => { if (dragEx && dragEx.on) e.preventDefault(); }, { passive: false });
document.addEventListener('contextmenu', e => { if (dragEx && (dragEx.on || e.target.closest('.excard-head'))) e.preventDefault(); });
// depois de arrastar ou deslizar, o "clique" que o navegador dispara não deve abrir nada
document.addEventListener('click', e => { if (Date.now() < suppressClickUntil) { e.stopPropagation(); e.preventDefault(); } }, true);

// relógio do treino
setInterval(() => {
  if (!S.active) return;
  const t = fmtClock(Date.now() - S.active.start);
  document.querySelectorAll('[data-elapsed]').forEach(n => { n.textContent = t; });
}, 1000);

/* ---------- armazenamento permanente ---------- */
// Pede ao navegador para não apagar os dados do app sozinho (por falta de espaço ou inatividade).
// O navegador decide sem perguntar na maioria dos casos; app instalado e uso frequente ajudam.
ui.persisted = null;
async function requestPersist() {
  try {
    if (!navigator.storage || !navigator.storage.persist) { ui.persisted = 'unsupported'; return; }
    ui.persisted = (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch (e) { ui.persisted = 'unsupported'; }
  if (ui.modals.length) rerenderTopModal();
}
function persistLabel() {
  if (ui.persisted === true) return `<span class="okc">${icon('check')}Permanente</span>`;
  if (ui.persisted === false) return '<span class="muted">Ainda não autorizado</span>';
  if (ui.persisted === 'unsupported') return '<span class="muted">Não suportado</span>';
  return '<span class="muted">Verificando…</span>';
}
requestPersist();

/* ---------- manter a tela ligada durante o treino ---------- */
let wakeLock = null, wakePending = false;
async function syncWakeLock() {
  // Um pedido de cada vez: antes, dois renders seguidos pediam duas travas e uma ficava perdida,
  // deixando a tela ligada mesmo depois de concluir o treino.
  if (wakePending) return;
  wakePending = true;
  try {
    const want = () => !!S.active && S.settings.keepAwake && !document.hidden && 'wakeLock' in navigator;
    if (want() && !wakeLock) {
      const lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => { if (wakeLock === lock) wakeLock = null; });
      wakeLock = lock;
    }
    if (!want() && wakeLock) { const l = wakeLock; wakeLock = null; await l.release(); }
  } catch (e) { /* sem suporte ou negado (ex.: bateria fraca) */ }
  finally { wakePending = false; }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  syncWakeLock();
  // ao voltar para o app, atualiza na hora o timer de descanso e o relógio do treino
  tickRest();
  if (S.active) { const t = fmtClock(Date.now() - S.active.start); document.querySelectorAll('[data-elapsed]').forEach(n => { n.textContent = t; }); }
});

/* ---------- botão voltar do celular ---------- */
// Voltar fecha a janela aberta, minimiza o treino ou volta ao Início, em vez de sair do app.
try {
  history.replaceState({ forja: 'base' }, '');
  history.pushState({ forja: 'guard' }, '');
  addEventListener('popstate', () => {
    if (ui.modals.length) closeModal();
    else if (S.active && ui.workoutOpen) { ui.workoutOpen = false; render(); }
    else if (ui.tab !== 'home') { ui.tab = 'home'; render(); scrollTo(0, 0); }
    else { history.back(); return; }
    history.pushState({ forja: 'guard' }, '');
  });
} catch (e) { /* histórico indisponível */ }

/* ---------- início ---------- */
if (S.active) ui.workoutOpen = true;
comidaCarregar();
// Cópia automática dos dados antes da primeira abertura desta versão: proteção extra, não substitui o backup.
try {
  const copia = STORE_KEY + '.copia-v21';
  if (!localStorage.getItem(copia)) { const raw = localStorage.getItem(STORE_KEY); if (raw) localStorage.setItem(copia, raw); }
} catch (e) { /* sem espaço ou sem armazenamento: segue sem a cópia */ }
// recordes passam a ser contados por rotina: refaz as marcações dos treinos já salvos
if (S.workouts.length) { recomputeAllPRs(); save(); }
if (S.active && S.active.rest) {
  if (S.active.rest.end > Date.now()) {
    const { end, total, ei, si } = S.active.rest;
    runRest(end, total);
    rest.after = S.active.exercises[ei]?.sets[si];
  }
  else delete S.active.rest;
}
render();
animateIn();
setTimeout(nuvemRetomar, 3000); // envio que ficou pendente da última vez
document.querySelectorAll('textarea.note').forEach(autoGrow);

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
