// Aviso de estagnação: há quantos treinos um exercício não progride em carga, reps ou 1RM estimado.
// Também é progresso fazer mais reps em alguma série numa carga já usada, comparando séries de mesma
// posição (da com mais reps para a com menos): é assim que a progressão dupla do app sobe, com a 1ª série
// no máximo e as outras crescendo. Série a mais não conta. Carga nova só conta se for mais pesada ou subir o 1RM.
// Funciona no navegador (window.Estagnacao) e no Node (testes em tests/estagnacao.test.js).
(function () {
  'use strict';

  const H = typeof module !== 'undefined' && module.exports ? require('./historico.js') : window.Historico;

  const e1rm = (w, r) => (!w || !r) ? 0 : (r === 1 ? w : w * (1 + r / 30));
  const maior1rm = sets => Math.max(0, ...(sets || []).filter(s => !!s && s.type !== 'W').map(s => e1rm(s.w || 0, s.r || 0)));
  const maisPesada = (a, b) => a.w > b.w || (a.w === b.w && a.r > b.r);
  const chave = w => Math.round((w || 0) * 100); // a mesma carga, mesmo com casa decimal
  // Reps de cada carga num treino, da série com mais reps para a com menos (só séries de trabalho).
  function repsPorCarga(sets) {
    const out = new Map();
    for (const s of sets || []) {
      if (!s || s.type === 'W' || !(s.r > 0)) continue;
      const k = chave(s.w);
      if (!out.has(k)) out.set(k, []);
      out.get(k).push(s.r);
    }
    for (const l of out.values()) l.sort((a, b) => b - a);
    return out;
  }

  // hist: [{ t, sets }] em qualquer ordem. minimo: treinos sem progresso para avisar.
  function estagnacao(hist, minimo = 3) {
    const lista = (hist || []).map(h => ({ t: h.t, m: H.melhorSerie(h.sets), e: maior1rm(h.sets), tot: repsPorCarga(h.sets) }))
      .filter(h => h.m).sort((a, b) => a.t - b.t);
    if (!lista.length) return null;
    let rec = lista[0].m, recE = lista[0].e, desde = lista[0].t, sessoes = 0;
    // em cada carga, o máximo de reps já feito em cada posição de série
    const recReps = new Map([...lista[0].tot].map(([k, l]) => [k, l.slice()]));
    for (const { t, m, e, tot } of lista.slice(1)) {
      const subiu = maisPesada(m, rec);
      let maisReps = false;
      for (const [k, l] of tot) {
        const antes = recReps.get(k);
        if (antes) l.forEach((n, i) => { if (i < antes.length && n > antes[i]) maisReps = true; });
        const novo = (antes || []).slice();
        l.forEach((n, i) => { novo[i] = Math.max(novo[i] || 0, n); });
        recReps.set(k, novo);
      }
      if (!subiu && !(e > recE) && !maisReps) { sessoes++; continue; }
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
