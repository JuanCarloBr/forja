// Progressão dupla: cada exercício tem uma faixa de repetições (min a max) e um passo de carga (inc, em kg).
// A carga só sobe quando TODAS as séries de trabalho da última vez chegaram no máximo da faixa;
// senão, a meta é a mesma carga com 1 repetição a mais (sem passar do máximo).
// Funciona no navegador (window.Prog) e no Node (testes em tests/progressao.test.js).
(function () {
  'use strict';

  // Padrões por equipamento, usados enquanto o exercício não tem uma faixa própria.
  function progDefault(equipment, kind) {
    if (kind === 'reps') return { min: 5, max: 15, inc: 0 }; // peso corporal: só sobe as reps
    switch (equipment) {
      case 'Barra': case 'Smith': return { min: 4, max: 6, inc: 5 };
      case 'Cabo': case 'Máquina': return { min: 5, max: 9, inc: 10 };
      case 'Halter': case 'Kettlebell': return { min: 6, max: 10, inc: 2 };
      case 'Peso corporal': return { min: 5, max: 15, inc: 0 };
      default: return { min: 8, max: 12, inc: 2.5 };
    }
  }

  // Séries que contam para o "topo": normais e até a falha (aquecimento e drop set ficam de fora).
  const counts = s => !s.type || s.type === 'N' || s.type === 'F';
  const has = v => v !== null && v !== undefined;
  const cents = v => Math.round((v || 0) * 100); // compara cargas sem ruído de casas decimais

  function progAllTop(lastSets, prog) {
    const rule = (lastSets || []).filter(s => counts(s) && has(s.r));
    return rule.length > 0 && rule.every(s => s.r >= prog.max);
  }

  // Meta de hoje para uma série, a partir da série equivalente da última vez (p).
  function progTarget(p, allTop, prog) {
    if (!p) return null;
    const w = has(p.w) ? p.w : null;
    const r = has(p.r) ? p.r : null;
    if (!counts(p)) return { w, r }; // aquecimento e drop set: repete o que foi feito
    const reps = Math.min((r || 0) + 1, prog.max);
    if (w === null || !prog.inc) return { w, r: reps }; // só reps
    if (allTop) return { w: cents(w + prog.inc) / 100, r: prog.min };
    return { w, r: reps };
  }

  // Verde: carga maior que da última vez; reps maiores sem a carga ter caído.
  function progUp(s, p) {
    if (!p || !s) return { w: false, r: false };
    const sw = cents(s.w), pw = cents(p.w);
    return {
      w: has(s.w) && sw > pw,
      r: has(s.r) && has(p.r) && s.r > p.r && sw >= pw
    };
  }

  const P = { progDefault, progAllTop, progTarget, progUp };
  if (typeof module !== 'undefined' && module.exports) module.exports = P;
  else window.Prog = P;
})();
