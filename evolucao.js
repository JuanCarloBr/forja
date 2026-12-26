// Evolução: fotos do físico, peso e medidas uma vez por mês (regras puras, sem tela e sem armazenamento).
// As fotos ficam no IndexedDB (evolucao-dados.js); aqui só as contas, o lembrete e a checagem do backup das fotos.
// Funciona no navegador (window.Evolucao) e no Node (testes em tests/evolucao.test.js).
(function () {
  'use strict';

  const DIA = 86400000;
  const LIMITE_DIAS = 30; // passou disso sem foto nova: lembrete no Perfil
  const POSES = ['frente', 'lado', 'costas'];
  const MEDIDAS = ['cintura', 'peito', 'braco', 'coxa']; // em cm
  const TIPO_BACKUP = 'fit-training-fotos'; // marca do arquivo de "Exportar fotos"
  const FOTO_OK = /^data:image\/(jpeg|png|webp);base64,/;

  function inicioDoDia(t) { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }

  // Dias do calendário entre a data t e agora (ontem à noite já conta 1). Nunca negativo.
  function diasDesde(t, agora) {
    if (agora === undefined) agora = Date.now();
    if (!Number.isFinite(t) || !Number.isFinite(agora)) return null;
    return Math.max(0, Math.round((inicioDoDia(agora) - inicioDoDia(t)) / DIA)); // round: dias de 23 ou 25 horas
  }

  function ultimoT(checkins) {
    let m = null;
    for (const c of checkins || []) if (c && Number.isFinite(c.t) && (m === null || c.t > m)) m = c.t;
    return m;
  }

  // Lembrar de tirar fotos: nenhum registro ainda ou o mais recente com mais de 30 dias.
  function precisaLembrete(checkins, agora) {
    const t = ultimoT(checkins);
    return t === null || diasDesde(t, agora) > LIMITE_DIAS;
  }

  function textoLembrete(checkins, agora) {
    if (!precisaLembrete(checkins, agora)) return '';
    const t = ultimoT(checkins);
    return t === null ? 'Comece sua primeira foto' : `Faz ${diasDesde(t, agora)} dias da última foto`;
  }

  // Tamanho da foto guardada: o lado maior vai até max, sem distorcer e sem aumentar fotos pequenas.
  function tamanhoReduzido(w, h, max) {
    if (!(w > 0) || !(h > 0)) return { w: 0, h: 0 };
    const maior = Math.max(w, h);
    if (!(max > 0) || maior <= max) return { w: Math.round(w), h: Math.round(h) };
    const k = max / maior;
    return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
  }

  const temFoto = c => !!(c && c.fotos && POSES.some(p => c.fotos[p]));

  // Número digitado (aceita vírgula). null: campo vazio (é opcional). NaN: não dá para usar, avisar.
  function lerNumero(texto) {
    const s = String(texto ?? '').trim();
    if (!s) return null;
    const n = parseFloat(s.replace(',', '.'));
    return Number.isFinite(n) && n > 0 && n < 1000 ? n : NaN;
  }

  // Medidas preenchidas, em cm com 1 casa. invalidos: campos com algo que não é medida.
  function lerMedidas(valores) {
    const medidas = {}, invalidos = [];
    for (const k of MEDIDAS) {
      const n = lerNumero(valores && valores[k]);
      if (n === null) continue;
      if (Number.isNaN(n)) invalidos.push(k);
      else medidas[k] = Math.round(n * 10) / 10;
    }
    return { medidas: Object.keys(medidas).length ? medidas : null, invalidos };
  }

  // Importar fotos: entra só o que ainda não existe no aparelho (mesmo id = mesmo registro).
  function mesclar(existentes, novos) {
    const ids = new Set((existentes || []).map(c => c && c.id));
    const out = [];
    let repetidos = 0;
    for (const c of novos || []) {
      if (!c) continue;
      if (ids.has(c.id)) { repetidos++; continue; }
      ids.add(c.id); out.push(c);
    }
    return { novos: out, repetidos };
  }

  // Registros de um arquivo de "Exportar fotos", com as fotos ainda em texto (data:image/...;base64).
  // null: não é um backup de fotos (por exemplo, o backup dos treinos).
  function checkinsDoBackup(d) {
    if (!d || d.tipo !== TIPO_BACKUP || !Array.isArray(d.checkins)) return null;
    const out = [];
    for (const c of d.checkins) {
      if (!c || typeof c.id !== 'string' || !c.id || !Number.isFinite(c.t)) continue;
      const item = { id: c.id, t: c.t };
      if (Number.isFinite(c.kg) && c.kg > 0) item.kg = c.kg;
      if (c.medidas && typeof c.medidas === 'object') {
        const m = {};
        for (const k of MEDIDAS) if (Number.isFinite(c.medidas[k]) && c.medidas[k] > 0) m[k] = c.medidas[k];
        if (Object.keys(m).length) item.medidas = m;
      }
      item.fotos = {};
      if (c.fotos && typeof c.fotos === 'object') {
        for (const p of POSES) if (typeof c.fotos[p] === 'string' && FOTO_OK.test(c.fotos[p])) item.fotos[p] = c.fotos[p];
      }
      out.push(item);
    }
    return out;
  }

  // Poses com foto nas duas datas (para comparar a mesma pose).
  function posesEmComum(a, b) {
    if (!a || !b || !a.fotos || !b.fotos) return [];
    return POSES.filter(p => a.fotos[p] && b.fotos[p]);
  }

  const E = {
    POSES, MEDIDAS, LIMITE_DIAS, TIPO_BACKUP,
    diasDesde, precisaLembrete, textoLembrete, tamanhoReduzido, temFoto,
    lerNumero, lerMedidas, mesclar, checkinsDoBackup, posesEmComum
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = E;
  else window.Evolucao = E;
})();
