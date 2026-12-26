// Séries de trabalho por músculo num período, e onde ficam em relação à faixa semanal.
// Funciona no navegador (window.Volume) e no Node (testes em tests/volume.test.js).
(function () {
  'use strict';

  const FAIXA = { min: 10, max: 20 };
  const MUSCULOS_FORA = ['Cardio', 'Corpo inteiro', 'Outro']; // aparecem, mas sem avaliar a faixa

  // Conta séries feitas (fora o aquecimento) dos treinos com desde <= start < ate.
  // musculoDe(exId) devolve o grupo ou null (null fica de fora).
  function seriesPorMusculo(workouts, desde, ate, musculoDe) {
    const total = {};
    for (const w of workouts) {
      if (!(w.start >= desde && w.start < ate)) continue;
      for (const e of w.exercises) {
        const musculo = musculoDe(e.exId);
        if (musculo == null) continue;
        const n = e.sets.filter(s => s.type !== 'W' && s.done !== false).length;
        if (n) total[musculo] = (total[musculo] || 0) + n;
      }
    }
    return total;
  }

  function situacao(n) {
    return n < FAIXA.min ? 'abaixo' : n > FAIXA.max ? 'acima' : 'ok';
  }

  const api = { FAIXA, MUSCULOS_FORA, seriesPorMusculo, situacao };
  if (typeof window !== 'undefined') window.Volume = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
