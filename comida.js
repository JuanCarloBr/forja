// Alimentação: diário do dia com calorias e macros, separado dos treinos (localStorage "fit.comida.v1").
// Estado: { v, metas: { kcal, p, c, g, pFator }, meus: [alimento], dias: { 'AAAA-MM-DD': { cafe, almoco, lanche, jantar } } }
// Alimento: { ref, nome, kcal, p, c, g } por 100 g (p = proteína, c = carboidrato, g = gordura, em gramas).
// Registro no diário: o alimento copiado na hora + { id, gramas }, para o diário não mudar se a base mudar.
// Funciona no navegador (window.Comida) e no Node (testes em tests/comida.test.js).
(function () {
  'use strict';

  const REFEICOES = [
    { id: 'cafe', nome: 'Café da manhã' },
    { id: 'almoco', nome: 'Almoço' },
    { id: 'lanche', nome: 'Lanche' },
    { id: 'jantar', nome: 'Jantar' }
  ];
  const MACROS = [
    { k: 'kcal', nome: 'Calorias', curto: 'kcal', un: 'kcal' },
    { k: 'p', nome: 'Proteína', curto: 'P', un: 'g' },
    { k: 'c', nome: 'Carboidrato', curto: 'C', un: 'g' },
    { k: 'g', nome: 'Gordura', curto: 'G', un: 'g' }
  ];
  const CHAVES = ['kcal', 'p', 'c', 'g'];
  const DIA = /^\d{4}-\d{2}-\d{2}$/;
  // Proteína pelo peso: gramas por kg oferecidos; pFator null = meta manual.
  const FATORES = [1.6, 1.8, 2.0, 2.2];
  const FATOR_PADRAO = 1.8;

  const isObj = o => !!o && typeof o === 'object' && !Array.isArray(o);
  const n0 = v => (typeof v === 'number' && isFinite(v) ? v : 0);
  const arred = (v, d) => { const f = Math.pow(10, d); return Math.round(v * f) / f; };
  const okNum = v => typeof v === 'number' && isFinite(v) && v >= 0;
  const okFator = v => okNum(v) && v >= 1 && v <= 3;

  function estadoVazio() { return { v: 1, metas: { kcal: null, p: null, c: null, g: null, pFator: null }, meus: [], dias: {} }; }
  // Garante a forma do estado lido do aparelho (sem perder campos desconhecidos).
  function normalizar(d) {
    const e = estadoVazio();
    if (!isObj(d)) return e;
    const out = Object.assign(e, d);
    out.metas = Object.assign(estadoVazio().metas, isObj(d.metas) ? d.metas : {});
    if (!okFator(out.metas.pFator)) out.metas.pFator = null;
    if (!Array.isArray(out.meus)) out.meus = [];
    if (!isObj(out.dias)) out.dias = {};
    return out;
  }

  // Mesma regra de busca do app: sem acento e sem maiúsculas.
  function norm(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }

  /* ---------- datas (dia no horário do aparelho) ---------- */
  const pad = n => String(n).padStart(2, '0');
  function diaKey(t) { const d = new Date(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function somaDias(key, n) { const [y, m, d] = key.split('-').map(Number); return diaKey(new Date(y, m - 1, d + n)); }
  function rotuloDia(key, hoje) {
    if (key === hoje) return 'Hoje';
    if (key === somaDias(hoje, -1)) return 'Ontem';
    const [y, m, d] = key.split('-').map(Number);
    const s = new Date(y, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'short' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  /* ---------- contas ---------- */
  // Valores da quantidade comida: kcal inteiro, macros com 1 casa (como aparecem na tela).
  function valores(item, gramas) {
    const q = n0(gramas === undefined ? item.gramas : gramas) / 100;
    return { kcal: Math.round(n0(item.kcal) * q), p: arred(n0(item.p) * q, 1), c: arred(n0(item.c) * q, 1), g: arred(n0(item.g) * q, 1) };
  }
  // Soma o que aparece em cada alimento, para o total bater com a lista.
  function totalRefeicao(itens) {
    const t = { kcal: 0, p: 0, c: 0, g: 0 };
    for (const it of itens || []) { const v = valores(it); for (const k of CHAVES) t[k] += v[k]; }
    return { kcal: t.kcal, p: arred(t.p, 1), c: arred(t.c, 1), g: arred(t.g, 1) };
  }
  function totalDia(dia) {
    const t = { kcal: 0, p: 0, c: 0, g: 0 };
    for (const r of REFEICOES) { const v = totalRefeicao(dia && dia[r.id]); for (const k of CHAVES) t[k] += v[k]; }
    return { kcal: t.kcal, p: arred(t.p, 1), c: arred(t.c, 1), g: arred(t.g, 1) };
  }
  // Barra só para o que tem meta; a barra para em 100% (passar da meta não pinta nada de vermelho).
  function progresso(total, metas) {
    const out = {};
    for (const k of CHAVES) {
      const meta = metas && metas[k];
      if (typeof meta !== 'number' || !isFinite(meta) || meta <= 0) { out[k] = null; continue; }
      const valor = n0(total && total[k]);
      out[k] = { valor, meta, frac: Math.min(1, valor / meta), bateu: valor >= meta };
    }
    return out;
  }

  /* ---------- proteína pelo peso ---------- */
  // Meta em gramas por dia, de 5 em 5.
  function metaProteina(pesoKg, fator) {
    if (!(okNum(pesoKg) && pesoKg > 0 && okNum(fator) && fator > 0)) return null;
    return Math.round(pesoKg * fator / 5) * 5;
  }
  // Registro de peso mais novo dos últimos `dias` dias; registros com data futura não contam.
  function pesoRecente(body, agora, dias = 60) {
    const desde = agora - dias * 86400000;
    let r = null;
    for (const x of body || []) {
      if (!x || !(x.t >= desde && x.t <= agora) || !(okNum(x.kg) && x.kg > 0)) continue;
      if (!r || x.t > r.t) r = { kg: x.kg, t: x.t };
    }
    return r;
  }
  // Metas que valem hoje: a proteína sai do peso quando há pFator e peso recente. Não altera o estado.
  function metasEfetivas(estado, body, agora) {
    const m = estado.metas;
    const peso = m.pFator ? pesoRecente(body, agora) : null;
    const pAuto = peso ? { kg: peso.kg, t: peso.t, fator: m.pFator } : null;
    return { kcal: m.kcal, p: pAuto ? metaProteina(peso.kg, m.pFator) : m.p, c: m.c, g: m.g, pAuto };
  }

  /* ---------- busca ---------- */
  // Palavra sem o final de masculino, feminino e plural: "grelhado" acha "grelhada", "ovos" acha "ovo".
  const raiz = t => (t.length >= 4 ? t.replace(/(?:a|o)s?$|s$/, '') : t);
  // Todas as palavras têm que aparecer. Ordem: nome começa com a 1ª palavra, depois alguma palavra
  // começa com ela, depois o resto; no empate, os alimentos do usuário vêm antes dos da tabela.
  function buscar(lista, q, limite) {
    const toks = norm(q).split(/[\s,]+/).filter(Boolean).map(raiz);
    if (!toks.length) return [];
    const first = toks[0];
    const wordStart = new RegExp('(^|[\\s,(/-])' + first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const hits = [];
    for (const a of lista || []) {
      const n = a.n || norm(a.nome);
      if (!toks.every(t => n.includes(t))) continue;
      const rank = n.startsWith(first) ? 0 : wordStart.test(n) ? 1 : 2;
      const mine = String(a.ref || '').startsWith('m:') ? 0 : 1;
      hits.push({ a, n, rank, mine });
    }
    hits.sort((x, y) => x.rank - y.rank || x.mine - y.mine || (x.n < y.n ? -1 : x.n > y.n ? 1 : 0));
    return hits.slice(0, limite || 40).map(h => h.a);
  }

  /* ---------- mais usados recentemente ---------- */
  // Últimos `janela` dias até hoje: mais vezes primeiro; empate, o usado por último. Traz a última quantidade.
  function recentes(dias, hoje, limite, janela) {
    const desde = somaDias(hoje, -((janela || 30) - 1));
    const keys = Object.keys(dias || {}).filter(k => DIA.test(k) && k >= desde && k <= hoje).sort();
    const por = {};
    let ordem = 0;
    for (const k of keys) for (const r of REFEICOES) for (const it of (dias[k] && dias[k][r.id]) || []) {
      if (!it || !it.ref) continue;
      const x = por[it.ref] = por[it.ref] || { usos: 0 };
      x.usos++; x.ultimo = ++ordem; x.item = it;
    }
    return Object.keys(por)
      .sort((a, b) => por[b].usos - por[a].usos || por[b].ultimo - por[a].ultimo)
      .slice(0, limite || 8)
      .map(ref => {
        const it = por[ref].item;
        return { ref, nome: it.nome, kcal: n0(it.kcal), p: n0(it.p), c: n0(it.c), g: n0(it.g), gramas: n0(it.gramas), usos: por[ref].usos };
      });
  }

  // "Repetir ontem": cópia da mesma refeição do dia anterior ao dia `key`, com ids novos.
  function repetir(dias, key, refeicao, novoId) {
    const ontem = dias && dias[somaDias(key, -1)];
    const itens = (ontem && ontem[refeicao]) || [];
    return itens.map(it => Object.assign({}, it, { id: novoId() }));
  }

  /* ---------- meus alimentos ---------- */
  // Valores de uma porção de `porcao` gramas para valores por 100 g (2 casas, para voltar certo à porção).
  function porCem(v, porcao) {
    const f = 100 / porcao, out = {};
    for (const k of CHAVES) out[k] = arred(n0(v[k]) * f, 2);
    return out;
  }
  function validarAlimento(a) {
    if (!String(a.nome || '').trim()) return 'Dê um nome ao alimento';
    if (typeof a.kcal !== 'number' || !isFinite(a.kcal)) return 'Informe as calorias';
    if ([a.kcal, a.p, a.c, a.g].some(v => typeof v === 'number' && v < 0)) return 'Os valores não podem ser negativos';
    if (!(typeof a.porcao === 'number' && isFinite(a.porcao) && a.porcao > 0)) return 'Informe o tamanho da porção em gramas';
    if (n0(a.p) + n0(a.c) + n0(a.g) > a.porcao + 0.05) return 'Proteína, carboidrato e gordura somam mais que a porção';
    return '';
  }

  // Linha de alimentos-taco.js: [número, nome, kcal, proteína, carboidrato, lipídios].
  function daTaco(l) { return { ref: 't:' + l[0], nome: l[1], kcal: l[2], p: l[3], c: l[4], g: l[5] }; }

  /* ---------- exportar e importar ---------- */
  function exportar(estado, agora) {
    return { app: 'Fit Training', tipo: 'alimentacao', versao: 1, exportadoEm: new Date(agora).toISOString(),
      metas: estado.metas, meus: estado.meus, dias: estado.dias };
  }
  // Cópia limpa de um alimento ou registro do arquivo; null se faltar o essencial.
  function limpo(o, registro) {
    if (!isObj(o) || typeof o.id !== 'string' || !o.id) return null;
    const nome = typeof o.nome === 'string' ? o.nome.trim().slice(0, 80) : '';
    if (!nome || !okNum(o.kcal)) return null;
    const out = { id: o.id };
    if (registro) {
      if (!okNum(o.gramas) || !o.gramas) return null;
      if (typeof o.ref === 'string') out.ref = o.ref;
    }
    out.nome = nome;
    if (registro) out.gramas = o.gramas;
    out.kcal = o.kcal;
    for (const k of ['p', 'c', 'g']) out[k] = okNum(o[k]) ? o[k] : 0;
    if (!registro && okNum(o.porcao) && o.porcao > 0) out.porcao = o.porcao;
    return out;
  }
  // Só adiciona: registros e alimentos novos (pelo id) e metas que estão vazias. Nunca apaga nem troca nada.
  function importar(estado, dados) {
    if (!isObj(dados)) throw new Error('Arquivo inválido');
    if (Array.isArray(dados.workouts) && !isObj(dados.dias)) throw new Error('Esse arquivo é o backup dos treinos. Importe ele em Perfil, Configurações.');
    if (!isObj(dados.dias) && !Array.isArray(dados.meus) && !isObj(dados.metas)) throw new Error('Arquivo inválido');
    const out = normalizar(JSON.parse(JSON.stringify(estado)));
    let itens = 0, alimentos = 0, metas = 0;
    for (const k of CHAVES) {
      const v = isObj(dados.metas) ? dados.metas[k] : null;
      if (out.metas[k] == null && typeof v === 'number' && isFinite(v) && v > 0) { out.metas[k] = v; metas++; }
    }
    const fator = isObj(dados.metas) ? dados.metas.pFator : null;
    if (out.metas.pFator == null && okFator(fator)) { out.metas.pFator = fator; metas++; }
    for (const f of Array.isArray(dados.meus) ? dados.meus : []) {
      const a = limpo(f, false);
      if (a && !out.meus.some(m => m.id === a.id)) { out.meus.push(a); alimentos++; }
    }
    for (const key of Object.keys(isObj(dados.dias) ? dados.dias : {})) {
      const src = dados.dias[key];
      if (!DIA.test(key) || !isObj(src)) continue;
      for (const r of REFEICOES) {
        if (!Array.isArray(src[r.id])) continue;
        for (const it of src[r.id]) {
          const x = limpo(it, true);
          if (!x) continue;
          const dia = out.dias[key] = isObj(out.dias[key]) ? out.dias[key] : {};
          const existe = REFEICOES.some(q => Array.isArray(dia[q.id]) && dia[q.id].some(y => y && y.id === x.id));
          if (existe) continue;
          (dia[r.id] = Array.isArray(dia[r.id]) ? dia[r.id] : []).push(x);
          itens++;
        }
      }
    }
    return { estado: out, itens, alimentos, metas };
  }

  const API = { REFEICOES, MACROS, estadoVazio, normalizar, norm, diaKey, somaDias, rotuloDia, valores, totalRefeicao, totalDia,
    progresso, buscar, recentes, repetir, porCem, validarAlimento, daTaco, exportar, importar,
    FATORES, FATOR_PADRAO, metaProteina, pesoRecente, metasEfetivas };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else window.Comida = API;
})();
