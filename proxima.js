// Descanso mostrando a próxima série: qual é a próxima e o que escrever sobre ela.
// Funciona no navegador (window.Proxima) e no Node (testes em tests/proxima.test.js).
(function () {
  'use strict';

  // Primeira série não marcada depois de (ei, si): no mesmo exercício e nos seguintes;
  // se não houver, a primeira não marcada desde o início; todas marcadas: null.
  function proximaSerie(exercicios, ei, si) {
    let primeira = null;
    for (let i = 0; i < exercicios.length; i++) {
      const sets = exercicios[i].sets || [];
      for (let j = 0; j < sets.length; j++) {
        if (sets[j].done) continue;
        const pos = { ei: i, si: j };
        if (i > ei || (i === ei && j > si)) return pos;
        primeira = primeira || pos;
      }
    }
    return primeira;
  }

  const has = v => v !== null && v !== undefined;

  // Carga e reps a mostrar: o que já foi digitado na série; senão, a meta.
  function valores(serie, meta) {
    const pega = k => has(serie[k]) ? serie[k] : meta && has(meta[k]) ? meta[k] : null;
    return { w: pega('w'), r: pega('r') };
  }

  // d = { nome, tipo, n, w, r, carga (w já formatada), pesoCorporal, unidade }
  function partes(d) {
    const serie = d.tipo === 'W' ? 'aquecimento' : d.tipo === 'D' ? 'drop set'
      : d.tipo === 'F' ? 'série até a falha' : `série ${d.n}`;
    // peso corporal: carga só aparece quando há peso extra
    const carga = !has(d.w) || (d.pesoCorporal && !d.w) ? '' : `${d.pesoCorporal ? '+' : ''}${d.carga} ${d.unidade}`;
    const reps = d.r ? String(d.r) : '';
    const meta = carga && reps ? `${carga} × ${reps}` : carga || (reps && `${reps} ${d.r === 1 ? 'rep' : 'reps'}`);
    return { inicio: `Próxima: ${d.nome}`, fim: `, ${serie}${meta ? ', ' + meta : ''}` };
  }

  const texto = d => { const p = partes(d); return p.inicio + p.fim; };

  const X = { proximaSerie, valores, partes, texto };
  if (typeof module !== 'undefined' && module.exports) module.exports = X;
  else window.Proxima = X;
})();
