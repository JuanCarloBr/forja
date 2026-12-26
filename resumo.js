// Resumo depois do treino: totais, comparação com a última vez da mesma rotina, progresso e recordes.
// Funciona no navegador (window.Resumo) e no Node (testes em tests/resumo.test.js).
(function () {
  'use strict';

  const working = s => s.type !== 'W';
  const has = v => v !== null && v !== undefined;
  const cents = v => Math.round((v || 0) * 100); // compara cargas sem ruído de casas decimais

  // Séries feitas por exercício (o mesmo exercício duas vezes no treino é somado, como no histórico).
  function porExercicio(t) {
    const m = new Map();
    for (const e of t.exercises) {
      const done = e.sets.filter(s => s.done);
      if (done.length) m.set(e.exId, (m.get(e.exId) || []).concat(done));
    }
    return m;
  }

  function totais(t) {
    let volume = 0, series = 0;
    for (const sets of porExercicio(t).values()) {
      for (const s of sets.filter(working)) { volume += (s.w || 0) * (s.r || 0); series++; }
    }
    return { volume, series };
  }

  // Carga maior, ou mais reps sem a carga ter caído, que a série equivalente da última vez.
  // Série a mais compara com a última de trabalho (a mesma regra do verde durante o treino).
  function subiu(sets, antes) {
    const prev = antes.filter(working);
    const reserva = prev.filter(p => !p.type || p.type === 'N' || p.type === 'F').pop();
    return sets.filter(working).some((s, i) => {
      const p = prev[i] || reserva;
      if (!p) return false;
      return (has(s.w) && cents(s.w) > cents(p.w)) || (has(s.r) && has(p.r) && s.r > p.r && cents(s.w) >= cents(p.w));
    });
  }

  function resumoTreino(treino, anterior) {
    const hoje = porExercicio(treino), { volume, series } = totais(treino);
    const antes = anterior ? porExercicio(anterior) : new Map();
    const a = anterior ? totais(anterior) : null;
    return {
      volume, series,
      duracaoMs: Math.max(0, (treino.end || 0) - (treino.start || 0)),
      volumeDeltaPct: a && a.volume > 0 ? Math.round((volume - a.volume) / a.volume * 1000) / 10 : null,
      seriesDelta: a ? series - a.series : null,
      progrediu: [...hoje].filter(([id, sets]) => antes.has(id) && subiu(sets, antes.get(id))).map(([id]) => id),
      recordes: [...hoje].filter(([, sets]) => sets.some(s => s.pr && s.pr.length)).map(([id]) => id)
    };
  }

  // Versão em texto, usada se a imagem não puder ser criada. Recebe os valores já formatados.
  function textoResumo(d) {
    return [`${d.nome} (${d.data})`, `Duração: ${d.duracao}`, `Volume: ${d.volume}`, `Séries: ${d.series}`,
      d.recordes.length ? 'Recordes: ' + d.recordes.join(', ') : '', 'Fit Training'].filter(Boolean).join('\n');
  }

  const R = { resumoTreino, textoResumo };
  if (typeof module !== 'undefined' && module.exports) module.exports = R;
  else window.Resumo = R;
})();
