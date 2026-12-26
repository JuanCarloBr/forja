// Aviso de estagnação: há quantos treinos um exercício não progride em carga, reps ou 1RM estimado.
// Funciona no navegador (window.Estagnacao) e no Node (testes em tests/estagnacao.test.js).
(function () {
  'use strict';

  const H = typeof module !== 'undefined' && module.exports ? require('./historico.js') : window.Historico;

  const e1rm = (w, r) => (!w || !r) ? 0 : (r === 1 ? w : w * (1 + r / 30));
  const maior1rm = sets => Math.max(0, ...(sets || []).filter(s => !!s && s.type !== 'W').map(s => e1rm(s.w || 0, s.r || 0)));
  const maisPesada = (a, b) => a.w > b.w || (a.w === b.w && a.r > b.r);

  // hist: [{ t, sets }] em qualquer ordem. minimo: treinos sem progresso para avisar.
  function estagnacao(hist, minimo = 3) {
    const lista = (hist || []).map(h => ({ t: h.t, m: H.melhorSerie(h.sets), e: maior1rm(h.sets) }))
      .filter(h => h.m).sort((a, b) => a.t - b.t);
    if (!lista.length) return null;
    let rec = lista[0].m, recE = lista[0].e, desde = lista[0].t, sessoes = 0;
    for (const { t, m, e } of lista.slice(1)) {
      const subiu = maisPesada(m, rec);
      if (!subiu && !(e > recE)) { sessoes++; continue; }
      if (subiu) rec = m;
      recE = Math.max(recE, e);
      desde = t;
      sessoes = 0;
    }
    return sessoes >= minimo ? { sessoes, recorde: { w: rec.w, r: rec.r }, desde } : null;
  }

  const nivel = sessoes => sessoes >= 5 ? 'forte' : 'leve';

  const API = { estagnacao, nivel };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else window.Estagnacao = API;
})();
