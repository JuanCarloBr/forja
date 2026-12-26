// Meta de proteína pelo peso: testes escritos só a partir do contrato.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const C = require('../comida.js');

const DIA = 86400000;
const AGORA = new Date(2026, 11, 26, 12).getTime();
const ha = (dias, kg) => ({ t: AGORA - dias * DIA, kg });
const comMetas = metas => { const e = C.estadoVazio(); Object.assign(e.metas, metas); return e; };

test('fatores e fator padrão', () => {
  assert.deepEqual(C.FATORES, [1.6, 1.8, 2.0, 2.2]);
  assert.equal(C.FATOR_PADRAO, 1.8);
});

test('metaProteina: exemplos do contrato', () => {
  assert.equal(C.metaProteina(80, 1.8), 145);
  assert.equal(C.metaProteina(72.5, 2.2), 160);
  assert.equal(C.metaProteina(0, 1.8), null);
});

test('metaProteina: arredonda para o múltiplo de 5 mais próximo', () => {
  assert.equal(C.metaProteina(80, 1.6), 130);     // 128
  assert.equal(C.metaProteina(80, 2.0), 160);
  assert.equal(C.metaProteina(80, 2.2), 175);     // 176
  assert.equal(C.metaProteina(70, 1.6), 110);     // 112
  assert.equal(C.metaProteina(46.25, 2.0), 95);   // 92,5 sobe
  assert.equal(C.metaProteina(45.5, 2.0), 90);    // 91
});

test('metaProteina: peso ou fator inválido dá null', () => {
  for (const ruim of [0, -80, NaN, null, undefined, '80', {}]) {
    assert.equal(C.metaProteina(ruim, 1.8), null, 'peso ' + String(ruim));
    assert.equal(C.metaProteina(80, ruim), null, 'fator ' + String(ruim));
  }
});

test('pesoRecente: o mais recente, em qualquer ordem', () => {
  const body = [ha(10, 81), ha(3, 80), ha(30, 83)];
  assert.deepEqual(C.pesoRecente(body, AGORA), ha(3, 80));
  assert.deepEqual(C.pesoRecente(body.slice().reverse(), AGORA), ha(3, 80));
  assert.deepEqual(body, [ha(10, 81), ha(3, 80), ha(30, 83)], 'não reordena a lista recebida');
});

test('pesoRecente: ignora o futuro', () => {
  assert.deepEqual(C.pesoRecente([ha(-1, 90), ha(5, 80)], AGORA), ha(5, 80));
  assert.equal(C.pesoRecente([ha(-1, 90)], AGORA), null);
});

test('pesoRecente: janela de 60 dias com as bordas incluídas', () => {
  assert.deepEqual(C.pesoRecente([ha(0, 79)], AGORA), ha(0, 79));
  assert.deepEqual(C.pesoRecente([ha(60, 82)], AGORA), ha(60, 82));
  assert.equal(C.pesoRecente([{ t: AGORA - 60 * DIA - 1, kg: 82 }], AGORA), null);
  assert.equal(C.pesoRecente([ha(61, 82), ha(200, 85)], AGORA), null);
});

test('pesoRecente: aceita outro número de dias e lista vazia', () => {
  assert.equal(C.pesoRecente([ha(10, 80)], AGORA, 7), null);
  assert.deepEqual(C.pesoRecente([ha(90, 80)], AGORA, 90), ha(90, 80));
  assert.equal(C.pesoRecente([], AGORA), null);
});

test('estado vazio e estado antigo: pFator null', () => {
  assert.equal(C.estadoVazio().metas.pFator, null);
  assert.equal(C.normalizar(null).metas.pFator, null);
  const antigo = C.normalizar({ v: 1, metas: { kcal: 2000, p: 150, c: null, g: null }, meus: [], dias: {} });
  assert.deepEqual(antigo.metas, { kcal: 2000, p: 150, c: null, g: null, pFator: null });
});

test('normalizar: pFator entre 1 e 3 fica', () => {
  for (const f of [1, 1.6, 1.8, 2.2, 3]) assert.equal(C.normalizar({ metas: { pFator: f } }).metas.pFator, f);
});

test('normalizar: pFator inválido ou fora da faixa vira null', () => {
  for (const f of [0, 0.99, 3.01, 5, -1.8, NaN, '1.8', true, {}, null]) {
    const e = C.normalizar({ metas: { p: 120, pFator: f } });
    assert.equal(e.metas.pFator, null, String(f));
    assert.equal(e.metas.p, 120, 'a meta manual continua');
  }
});

test('importar: preenche pFator quando está null e conta nas metas', () => {
  const r = C.importar(C.estadoVazio(), { metas: { pFator: 2.0 } });
  assert.equal(r.estado.metas.pFator, 2.0);
  assert.equal(r.metas, 1);
});

test('importar: não troca o pFator que já existe', () => {
  const atual = comMetas({ pFator: 1.6 });
  const r = C.importar(atual, { metas: { pFator: 2.2 } });
  assert.equal(r.estado.metas.pFator, 1.6);
  assert.equal(r.metas, 0);
  assert.equal(atual.metas.pFator, 1.6);
});

test('importar: arquivo antigo (sem pFator) ou com pFator inválido não liga o cálculo', () => {
  assert.equal(C.importar(C.estadoVazio(), { metas: { p: 150 } }).estado.metas.pFator, null);
  for (const f of [5, 0.5, '2']) {
    const r = C.importar(C.estadoVazio(), { metas: { pFator: f } });
    assert.equal(r.estado.metas.pFator, null, String(f));
    assert.equal(r.metas, 0, String(f));
  }
});

test('exportar e importar levam o pFator', () => {
  const arq = JSON.parse(JSON.stringify(C.exportar(comMetas({ pFator: 2.2 }), AGORA)));
  assert.equal(C.importar(C.estadoVazio(), arq).estado.metas.pFator, 2.2);
});

test('metasEfetivas: com fator e peso recente, a proteína vem do peso', () => {
  const e = comMetas({ kcal: 2500, p: 100, c: 300, g: 70, pFator: 1.8 });
  const antes = JSON.stringify(e);
  assert.deepEqual(C.metasEfetivas(e, [ha(20, 90), ha(3, 80)], AGORA),
    { kcal: 2500, p: 145, c: 300, g: 70, pAuto: { kg: 80, t: AGORA - 3 * DIA, fator: 1.8 } });
  assert.equal(JSON.stringify(e), antes, 'a meta manual não é sobrescrita');
});

test('metasEfetivas: ligado sem peso recente, vale a meta manual', () => {
  const e = comMetas({ kcal: 2500, p: 100, pFator: 2.2 });
  const manual = { kcal: 2500, p: 100, c: null, g: null, pAuto: null };
  assert.deepEqual(C.metasEfetivas(e, [], AGORA), manual);
  assert.deepEqual(C.metasEfetivas(e, [ha(61, 80), ha(-2, 80)], AGORA), manual);
});

test('metasEfetivas: desligado, vale a meta manual mesmo com peso', () => {
  assert.deepEqual(C.metasEfetivas(comMetas({ p: 120 }), [ha(1, 80)], AGORA),
    { kcal: null, p: 120, c: null, g: null, pAuto: null });
  assert.deepEqual(C.metasEfetivas(C.estadoVazio(), [ha(1, 80)], AGORA),
    { kcal: null, p: null, c: null, g: null, pAuto: null });
});
