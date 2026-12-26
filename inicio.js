// Cartão "Próximo treino" do Início: qual rotina vem agora e há quanto tempo foi feita.
// Só lê os dados, não altera nada.
// Funciona no navegador (window.Inicio) e no Node (testes em tests/inicio.test.js).
(function () {
  'use strict';

  // Início do treino mais recente dentre os aceitos pelo filtro (ou null).
  function maisRecente(workouts, aceita) {
    let achado = null;
    for (const w of workouts || []) if (aceita(w) && (!achado || w.start > achado.start)) achado = w;
    return achado;
  }

  // A rotina seguinte à do último treino de rotina, na ordem da lista (volta ao começo no fim).
  function nextRoutine(routines, workouts) {
    if (!routines || !routines.length) return null;
    const indice = w => routines.findIndex(r => r.id === w.routineId);
    const ultimo = maisRecente(workouts, w => w.routineId && indice(w) >= 0);
    return routines[ultimo ? (indice(ultimo) + 1) % routines.length : 0];
  }

  function ultimaVez(routineId, workouts) {
    const w = maisRecente(workouts, x => x.routineId === routineId);
    return w ? w.start : null;
  }

  // Dias de calendário entre t e agora (arredonda por causa do horário de verão).
  function diasDesde(t, agora) {
    const meiaNoite = x => new Date(x).setHours(0, 0, 0, 0);
    return Math.max(0, Math.round((meiaNoite(agora) - meiaNoite(t)) / 86400000));
  }

  function quando(dias) {
    if (dias === null) return 'ainda não feita';
    return dias === 0 ? 'hoje' : dias === 1 ? 'ontem' : `há ${dias} dias`;
  }

  const api = { nextRoutine, ultimaVez, diasDesde, quando };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.Inicio = api;
})();
