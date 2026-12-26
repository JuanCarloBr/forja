// Progressão de um exercício ao longo do tempo: a melhor série de cada treino, a comparação
// "antes x agora" e os pontos do gráfico (carga, reps ou 1RM estimado).
// Funciona no navegador (window.Historico) e no Node (testes em tests/historico.test.js).
(function () {
  'use strict';

  const trabalho = s => !!s && s.type !== 'W'; // aquecimento não conta
  const e1rm = (w, r) => (!w || !r) ? 0 : (r === 1 ? w : w * (1 + r / 30)); // mesma conta do app.js

  // Melhor série de um treino: a mais pesada; no empate, a com mais reps. Sem carga (peso corporal): a com mais reps.
  function melhorSerie(sets) {
    let best = null;
    for (const s of sets || []) {
      if (!trabalho(s)) continue;
      const w = s.w || 0, r = s.r || 0;
      if (!w && !r) continue;
      if (!best || w > best.w || (w === best.w && r > best.r)) best = { w, r };
    }
    return best;
  }
  const maior1rm = sets => Math.max(0, ...(sets || []).filter(trabalho).map(s => e1rm(s.w || 0, s.r || 0)));
  const resumo = h => ({ t: h.t, w: h.melhor.w, r: h.melhor.r, e1rm: maior1rm(h.sets) });

  // hist: [{ t, sets }] em qualquer ordem. desde: momento de corte em ms, ou null para todo o histórico.
  // antes = último treino feito até o corte (ou o primeiro, se todos são mais novos); agora = o último treino.
  // treinos: do "antes" até o "agora", em ordem de data (é o que o gráfico mostra).
  function progresso(hist, desde) {
    const lista = (hist || []).map(h => ({ t: h.t, sets: h.sets, melhor: melhorSerie(h.sets) }))
      .filter(h => h.melhor).sort((a, b) => a.t - b.t);
    if (!lista.length) return null;
    let i0 = 0;
    if (desde !== null && desde !== undefined) for (let i = 0; i < lista.length; i++) if (lista[i].t <= desde) i0 = i;
    const treinos = lista.slice(i0), agora = lista[lista.length - 1];
    return { antes: treinos.length > 1 ? resumo(treinos[0]) : null, agora: resumo(agora), treinos };
  }

  // Pontos { x: data, y: valor } de uma métrica: 'carga', 'reps' ou '1rm'. Treino sem o valor fica de fora.
  function pontos(treinos, metrica) {
    const val = h => metrica === 'carga' ? h.melhor.w : metrica === 'reps' ? h.melhor.r : maior1rm(h.sets);
    return (treinos || []).map(h => ({ x: h.t, y: val(h) })).filter(p => p.y > 0);
  }

  const API = { melhorSerie, progresso, pontos };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else window.Historico = API;
})();
