// Metas do usuário: de carga (maior peso num exercício) ou de frequência (treinos por semana).
// Funciona no navegador (window.Metas) e no Node (testes em tests/metas.test.js).
(function () {
  'use strict';

  // Maior carga (kg) em séries de trabalho feitas do exercício, em qualquer rotina.
  function maiorCarga(exId, workouts) {
    let max = 0;
    for (const w of workouts) for (const e of w.exercises) {
      if (e.exId !== exId) continue;
      for (const s of e.sets) if (s.done && s.type !== 'W' && s.r > 0 && s.w > max) max = s.w;
    }
    return max;
  }

  // inicioSemana(t) devolve o começo da semana de t (no app, startOfWeek).
  function progressoMeta(meta, workouts, agora, inicioSemana) {
    let atual;
    if (meta.tipo === 'frequencia') {
      const semana = inicioSemana(agora);
      atual = workouts.filter(w => inicioSemana(w.start) === semana).length;
    } else atual = maiorCarga(meta.exId, workouts);
    const alvo = meta.alvo;
    const batida = alvo > 0 && atual >= alvo - 0.005; // folga para o ruído de casas decimais (lb -> kg)
    const pct = batida ? 100 : alvo > 0 ? Math.min(99, Math.round(atual / alvo * 100)) : 0;
    return { atual, alvo, pct, batida };
  }

  const api = { progressoMeta };
  if (typeof window !== 'undefined') window.Metas = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
