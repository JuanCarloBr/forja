// Tendência do peso: média de 7 dias, ritmo por semana e se o ritmo combina com o objetivo.
// Funciona no navegador (window.Peso) e no Node (testes em tests/peso.test.js).
(function () {
  'use strict';

  const DIA = 86400000;
  const soma = lista => lista.reduce((a, b) => a + b, 0);
  const porData = body => body.slice().sort((a, b) => a.t - b.t);

  // Para cada registro, a média dos pesos dos 7 dias que terminam nele.
  function media7(body) {
    const pts = porData(body);
    return pts.map(({ t, kg }) => {
      const janela = pts.filter(p => p.t > t - 7 * DIA && p.t <= t).map(p => p.kg);
      return { t, kg, media: soma(janela) / janela.length };
    });
  }

  // Inclinação da reta (mínimos quadrados) dos últimos 28 dias, em kg e em % por semana.
  function ritmo(body, agora) {
    const pts = porData(body).filter(p => p.t >= agora - 28 * DIA && p.t <= agora);
    const n = pts.length;
    if (n < 4) return null;
    const span = pts[n - 1].t - pts[0].t;
    if (span < 10 * DIA) return null;
    const mt = soma(pts.map(p => p.t)) / n;
    const mkg = soma(pts.map(p => p.kg)) / n;
    const inclinacao = soma(pts.map(p => (p.t - mt) * (p.kg - mkg))) / soma(pts.map(p => (p.t - mt) ** 2));
    const kgSemana = inclinacao * 7 * DIA;
    return { kgSemana, pctSemana: kgSemana / mkg * 100, registros: n, dias: Math.round(span / DIA) };
  }

  // pctSemana é o ritmo em % do peso por semana.
  function avaliar(pctSemana, objetivo) {
    const p = pctSemana;
    if (!Number.isFinite(p)) return null;
    // até 0,05% por semana no sentido contrário é praticamente parado (aparece como "0,0"): conta como devagar
    if (objetivo === 'ganhar') return p < -0.05 ? 'contrario' : p < 0.1 ? 'lento' : p <= 0.5 ? 'bom' : 'rapido';
    if (objetivo === 'perder') return p > 0.05 ? 'contrario' : p > -0.25 ? 'lento' : p >= -1 ? 'bom' : 'rapido';
    if (objetivo === 'manter') return Math.abs(p) <= 0.25 ? 'bom' : 'fora';
    return null;
  }

  const api = { media7, ritmo, avaliar };
  if (typeof window !== 'undefined') window.Peso = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
