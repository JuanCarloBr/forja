// Testes da alimentação (comida.js). Rodar: node --test "tests/*.test.js"
const { test } = require('node:test');
const assert = require('node:assert/strict');
const C = require('../comida.js');

// Alimento por 100 g, no formato dos registros do diário.
const ARROZ = { ref: 't:3', nome: 'Arroz, tipo 1, cozido', kcal: 128, p: 2.5, c: 28.1, g: 0.2 };
const FEIJAO = { ref: 't:561', nome: 'Feijão, carioca, cozido', kcal: 76, p: 4.8, c: 13.6, g: 0.5 };
const FRANGO = { ref: 't:410', nome: 'Frango, peito, sem pele, grelhado', kcal: 159, p: 32, c: 0, g: 2.5 };
const item = (a, gramas, id) => ({ id: id || a.ref + '-' + gramas, ...a, gramas });

test('refeições do dia: café da manhã, almoço, lanche e jantar', () => {
  assert.deepEqual(C.REFEICOES.map(r => r.id), ['cafe', 'almoco', 'lanche', 'jantar']);
  assert.deepEqual(C.REFEICOES.map(r => r.nome), ['Café da manhã', 'Almoço', 'Lanche', 'Jantar']);
});

test('estado vazio: sem metas, sem alimentos, sem dias', () => {
  assert.deepEqual(C.estadoVazio(), { v: 1, metas: { kcal: null, p: null, c: null, g: null, pFator: null }, meus: [], dias: {} });
});

test('normalizar: dado ausente ou estranho vira estado vazio, dado bom é mantido', () => {
  assert.deepEqual(C.normalizar(null), C.estadoVazio());
  assert.deepEqual(C.normalizar('x'), C.estadoVazio());
  const bom = { v: 1, metas: { kcal: 2000, p: 150, c: null, g: null, pFator: null }, meus: [{ id: 'a', nome: 'Pão', kcal: 250, p: 8, c: 50, g: 2 }], dias: { '2026-12-25': { almoco: [item(ARROZ, 150)] } } };
  assert.deepEqual(C.normalizar(JSON.parse(JSON.stringify(bom))), bom);
  const torto = C.normalizar({ metas: { p: 120 }, meus: 'x', dias: [] });
  assert.deepEqual(torto.metas, { kcal: null, p: 120, c: null, g: null, pFator: null });
  assert.deepEqual(torto.meus, []);
  assert.deepEqual(torto.dias, {});
});

test('datas: chave do dia no horário local e soma de dias', () => {
  assert.equal(C.diaKey(new Date(2026, 11, 25, 23, 59).getTime()), '2026-12-25');
  assert.equal(C.diaKey(new Date(2026, 0, 5, 0, 1)), '2026-01-05');
  assert.equal(C.somaDias('2026-12-25', -1), '2026-12-24');
  assert.equal(C.somaDias('2026-12-31', 1), '2027-01-01');
  assert.equal(C.somaDias('2026-03-01', -1), '2026-02-28');
  assert.equal(C.somaDias('2028-03-01', -1), '2028-02-29');
  assert.equal(C.somaDias('2026-12-25', -30), '2026-11-25');
});

test('rótulo do dia: hoje, ontem ou a data', () => {
  assert.equal(C.rotuloDia('2026-12-25', '2026-12-25'), 'Hoje');
  assert.equal(C.rotuloDia('2026-12-24', '2026-12-25'), 'Ontem');
  assert.match(C.rotuloDia('2026-12-20', '2026-12-25'), /^Domingo, 20 de dez/);
});

test('valores pela quantidade: kcal inteiro, macros com 1 casa', () => {
  assert.deepEqual(C.valores(item(ARROZ, 150)), { kcal: 192, p: 3.8, c: 42.2, g: 0.3 });
  assert.deepEqual(C.valores(item(FRANGO, 120)), { kcal: 191, p: 38.4, c: 0, g: 3 });
  assert.deepEqual(C.valores(ARROZ, 100), { kcal: 128, p: 2.5, c: 28.1, g: 0.2 });
  assert.deepEqual(C.valores(item(ARROZ, 0)), { kcal: 0, p: 0, c: 0, g: 0 });
  assert.deepEqual(C.valores({ nome: 'Sem dados', gramas: 50 }), { kcal: 0, p: 0, c: 0, g: 0 });
});

test('total da refeição e do dia somam o que aparece em cada alimento', () => {
  const almoco = [item(ARROZ, 150), item(FEIJAO, 100), item(FRANGO, 120)];
  assert.deepEqual(C.totalRefeicao(almoco), { kcal: 459, p: 47, c: 55.8, g: 3.8 });
  assert.deepEqual(C.totalRefeicao([]), { kcal: 0, p: 0, c: 0, g: 0 });
  assert.deepEqual(C.totalRefeicao(undefined), { kcal: 0, p: 0, c: 0, g: 0 });
  const dia = { almoco, jantar: [item(ARROZ, 100)] };
  assert.deepEqual(C.totalDia(dia), { kcal: 587, p: 49.5, c: 83.9, g: 4 });
  assert.deepEqual(C.totalDia(undefined), { kcal: 0, p: 0, c: 0, g: 0 });
});

test('progresso das metas: sem meta não tem barra; barra para em 100%', () => {
  const tot = { kcal: 1500, p: 150, c: 300, g: 20 };
  const pr = C.progresso(tot, { kcal: 2000, p: 150, c: 250, g: null });
  assert.deepEqual(pr.kcal, { valor: 1500, meta: 2000, frac: 0.75, bateu: false });
  assert.deepEqual(pr.p, { valor: 150, meta: 150, frac: 1, bateu: true });
  assert.deepEqual(pr.c, { valor: 300, meta: 250, frac: 1, bateu: true });
  assert.equal(pr.g, null);
  const sem = C.progresso(tot, { kcal: 0, p: -5, c: undefined, g: null });
  assert.deepEqual(sem, { kcal: null, p: null, c: null, g: null });
  assert.equal(C.progresso(tot, undefined).kcal, null);
  assert.equal(C.progresso({ kcal: 0, p: 149.9, c: 0, g: 0 }, { p: 150 }).p.bateu, false);
});

test('busca sem acento e sem maiúsculas, com todas as palavras', () => {
  const base = [ARROZ, FEIJAO, FRANGO, { ref: 't:4', nome: 'Arroz, tipo 1, cru', kcal: 358, p: 7.2, c: 78.8, g: 0.3 }];
  assert.deepEqual(C.buscar(base, 'feijao').map(a => a.ref), ['t:561']);
  assert.deepEqual(C.buscar(base, 'FEIJÃO').map(a => a.ref), ['t:561']);
  assert.deepEqual(C.buscar(base, 'arroz cozido').map(a => a.ref), ['t:3']);
  assert.deepEqual(C.buscar(base, 'frango, grelhado').map(a => a.ref), ['t:410']);
  assert.deepEqual(C.buscar(base, '   '), []);
  assert.deepEqual(C.buscar(base, 'pizza'), []);
  assert.equal(C.norm('Feijão À Moda'), 'feijao a moda');
});

test('busca: começo do nome primeiro, depois começo de palavra; meus alimentos antes da tabela', () => {
  const base = [
    { ref: 't:1', nome: 'Biscoito, doce, sabor banana' },
    { ref: 't:2', nome: 'Banana, prata, crua' },
    { ref: 't:3', nome: 'Doce, de banana' },
    { ref: 't:5', nome: 'Abacabanana, inventada' },
    { ref: 'm:x', nome: 'Banana amassada com aveia' }
  ];
  assert.deepEqual(C.buscar(base, 'banana').map(a => a.ref), ['m:x', 't:2', 't:1', 't:3', 't:5']);
  assert.deepEqual(C.buscar(base, 'banana', 2).map(a => a.ref), ['m:x', 't:2']);
});

test('busca não liga para masculino, feminino e plural (como os nomes da TACO)', () => {
  const base = [
    { ref: 't:1', nome: 'Frango, asa, com pele, assada' },
    { ref: 't:2', nome: 'Ovo, de galinha, inteiro, cozido/10minutos' },
    { ref: 't:3', nome: 'Ovo, de galinha, clara, cozida/10minutos' },
    { ref: 't:4', nome: 'Arroz, integral, cru' },
    { ref: 't:5', nome: 'Banana, prata, crua' }
  ];
  assert.deepEqual(C.buscar(base, 'frango assado').map(a => a.ref), ['t:1']);
  assert.deepEqual(C.buscar(base, 'ovos cozidos').map(a => a.ref), ['t:3', 't:2']);
  assert.deepEqual(C.buscar(base, 'arroz crua').map(a => a.ref), ['t:4']);
  assert.deepEqual(C.buscar(base, 'banana cru').map(a => a.ref), ['t:5']);
});

test('mais usados recentemente: mais vezes primeiro, empate pelo mais recente, com a última quantidade', () => {
  const dias = {
    '2026-12-23': { almoco: [item(ARROZ, 100, 'a1'), item(FEIJAO, 80, 'f1')] },
    '2026-12-24': { almoco: [item(ARROZ, 150, 'a2')], jantar: [item(FRANGO, 120, 'g1')] },
    '2026-12-25': { cafe: [item(FEIJAO, 90, 'f2')], almoco: [item(ARROZ, 200, 'a3')] },
    '2026-10-01': { almoco: [item({ ref: 't:999', nome: 'Antigo', kcal: 1, p: 0, c: 0, g: 0 }, 10, 'x')] }
  };
  const r = C.recentes(dias, '2026-12-25');
  assert.deepEqual(r.map(a => a.ref), ['t:3', 't:561', 't:410']);
  assert.deepEqual(r.map(a => a.gramas), [200, 90, 120]);
  assert.deepEqual(r.map(a => a.usos), [3, 2, 1]);
  assert.equal(r[0].nome, 'Arroz, tipo 1, cozido');
  assert.equal(r[0].kcal, 128);
  assert.deepEqual(C.recentes(dias, '2026-12-25', 1).map(a => a.ref), ['t:3']);
  assert.deepEqual(C.recentes({}, '2026-12-25'), []);
  // empate de usos: o usado por último vem antes
  const emp = { '2026-12-24': { almoco: [item(ARROZ, 100, 'a')] }, '2026-12-25': { cafe: [item(FEIJAO, 50, 'f')] } };
  assert.deepEqual(C.recentes(emp, '2026-12-25').map(a => a.ref), ['t:561', 't:3']);
});

test('repetir ontem: copia a mesma refeição do dia anterior, com ids novos', () => {
  const dias = { '2026-12-24': { almoco: [item(ARROZ, 150, 'a'), item(FEIJAO, 100, 'b')] } };
  const antes = JSON.stringify(dias);
  let n = 0;
  const copia = C.repetir(dias, '2026-12-25', 'almoco', () => 'novo' + (++n));
  assert.deepEqual(copia, [{ ...item(ARROZ, 150), id: 'novo1' }, { ...item(FEIJAO, 100), id: 'novo2' }]);
  assert.equal(JSON.stringify(dias), antes);
  assert.deepEqual(C.repetir(dias, '2026-12-25', 'jantar', () => 'x'), []);
  assert.deepEqual(C.repetir(dias, '2026-12-26', 'almoco', () => 'x'), []);
});

test('meus alimentos: valores de uma porção viram valores por 100 g', () => {
  assert.deepEqual(C.porCem({ kcal: 120, p: 24, c: 3, g: 1.5 }, 30), { kcal: 400, p: 80, c: 10, g: 5 });
  assert.deepEqual(C.porCem({ kcal: 250, p: 8, c: 50, g: 2 }, 100), { kcal: 250, p: 8, c: 50, g: 2 });
  assert.deepEqual(C.porCem({ kcal: 110, p: 7, c: 0, g: 0 }, 30), { kcal: 366.67, p: 23.33, c: 0, g: 0 });
  // de volta para a porção, os números batem com o rótulo
  const v = C.valores({ ...C.porCem({ kcal: 110, p: 7, c: 0, g: 0 }, 30), gramas: 30 });
  assert.deepEqual(v, { kcal: 110, p: 7, c: 0, g: 0 });
});

test('meus alimentos: validação com mensagem simples', () => {
  const ok = { nome: 'Whey', kcal: 120, p: 24, c: 3, g: 1.5, porcao: 30 };
  assert.equal(C.validarAlimento(ok), '');
  assert.equal(C.validarAlimento({ ...ok, nome: '  ' }), 'Dê um nome ao alimento');
  assert.equal(C.validarAlimento({ ...ok, kcal: null }), 'Informe as calorias');
  assert.equal(C.validarAlimento({ ...ok, p: -1 }), 'Os valores não podem ser negativos');
  assert.equal(C.validarAlimento({ ...ok, porcao: 0 }), 'Informe o tamanho da porção em gramas');
  assert.equal(C.validarAlimento({ ...ok, p: 20, c: 10, g: 5 }), 'Proteína, carboidrato e gordura somam mais que a porção');
  assert.equal(C.validarAlimento({ nome: 'Óleo', kcal: 884, p: 0, c: 0, g: 100, porcao: 100 }), '');
});

test('linha da TACO vira alimento da base', () => {
  assert.deepEqual(C.daTaco([3, 'Arroz, tipo 1, cozido', 128, 2.5, 28.1, 0.2]), ARROZ);
});

test('exportar: arquivo próprio da alimentação, com metas, alimentos e dias', () => {
  const est = { v: 1, metas: { kcal: 2000, p: null, c: null, g: null }, meus: [], dias: { '2026-12-25': { almoco: [item(ARROZ, 150)] } } };
  const out = C.exportar(est, Date.UTC(2026, 11, 25, 12));
  assert.equal(out.app, 'Fit Training');
  assert.equal(out.tipo, 'alimentacao');
  assert.equal(out.versao, 1);
  assert.equal(out.exportadoEm, '2026-12-25T12:00:00.000Z');
  assert.deepEqual(out.metas, est.metas);
  assert.deepEqual(out.dias, est.dias);
  assert.deepEqual(out.meus, []);
});

test('importar só adiciona: nada que já existe é apagado ou trocado', () => {
  const est = {
    v: 1, metas: { kcal: 2000, p: null, c: null, g: null },
    meus: [{ id: 'm1', nome: 'Pão da padaria', kcal: 280, p: 9, c: 55, g: 3 }],
    dias: { '2026-12-25': { almoco: [item(ARROZ, 150, 'a1')] } }
  };
  const antes = JSON.stringify(est);
  const arq = {
    tipo: 'alimentacao', versao: 1,
    metas: { kcal: 1800, p: 160, c: 'x', g: -3 },
    meus: [{ id: 'm1', nome: 'Outro nome', kcal: 1, p: 0, c: 0, g: 0 }, { id: 'm2', nome: 'Whey', kcal: 400, p: 80, c: 10, g: 5, porcao: 30 }, { id: 'm3', nome: '', kcal: 10 }],
    dias: {
      '2026-12-25': { almoco: [item(ARROZ, 999, 'a1'), item(FEIJAO, 100, 'f1')], ceia: [item(ARROZ, 10, 'z')] },
      '2026-12-24': { jantar: [item(FRANGO, 120, 'g1'), { id: 'ruim', nome: 'Sem gramas', kcal: 10 }] },
      'ontem': { almoco: [item(ARROZ, 100, 'q')] }
    }
  };
  const r = C.importar(est, arq);
  assert.equal(JSON.stringify(est), antes); // não mexe no estado recebido
  assert.equal(r.itens, 2);
  assert.equal(r.alimentos, 1);
  assert.equal(r.metas, 1);
  assert.deepEqual(r.estado.metas, { kcal: 2000, p: 160, c: null, g: null, pFator: null });
  assert.deepEqual(r.estado.meus.map(m => m.nome), ['Pão da padaria', 'Whey']);
  assert.equal(r.estado.meus[1].porcao, 30);
  assert.deepEqual(r.estado.dias['2026-12-25'].almoco.map(i => [i.id, i.gramas]), [['a1', 150], ['f1', 100]]);
  assert.deepEqual(r.estado.dias['2026-12-24'].jantar.map(i => i.id), ['g1']);
  assert.equal(r.estado.dias['2026-12-25'].ceia, undefined);
  assert.equal(r.estado.dias.ontem, undefined);
  // importar o mesmo arquivo de novo não duplica nada
  const r2 = C.importar(r.estado, arq);
  assert.equal(r2.itens, 0);
  assert.equal(r2.alimentos, 0);
  assert.equal(r2.metas, 0);
});

test('importar recusa o backup dos treinos e arquivos sem dados da alimentação', () => {
  const est = C.estadoVazio();
  assert.throws(() => C.importar(est, { workouts: [], routines: [] }), /backup dos treinos/);
  assert.throws(() => C.importar(est, null), /Arquivo inválido/);
  assert.throws(() => C.importar(est, [1, 2]), /Arquivo inválido/);
  assert.throws(() => C.importar(est, { foo: 1 }), /Arquivo inválido/);
  // um arquivo exportado e importado num aparelho vazio traz tudo
  const cheio = { v: 1, metas: { kcal: 2000, p: 150, c: 250, g: 70, pFator: null }, meus: [{ id: 'm2', nome: 'Whey', kcal: 400, p: 80, c: 10, g: 5 }], dias: { '2026-12-25': { cafe: [item(ARROZ, 100, 'a')] } } };
  const r = C.importar(est, C.exportar(cheio, 0));
  assert.deepEqual(r.estado, cheio);
});

// Base de alimentos: TACO 4ª edição (NEPA/Unicamp, 2011), Tabela 1, valores por 100 g.
// [número na tabela, nome, kcal, proteína, carboidrato, lipídios]
test('TACO: 5 alimentos comuns iguais à tabela oficial', () => {
  const TACO = require('../alimentos-taco.js');
  const por = Object.fromEntries(TACO.map(l => [l[0], l]));
  assert.deepEqual(por[3], [3, 'Arroz, tipo 1, cozido', 128, 2.5, 28.1, 0.2]);
  assert.deepEqual(por[561], [561, 'Feijão, carioca, cozido', 76, 4.8, 13.6, 0.5]);
  assert.deepEqual(por[410], [410, 'Frango, peito, sem pele, grelhado', 159, 32, 0, 2.5]);
  assert.deepEqual(por[488], [488, 'Ovo, de galinha, inteiro, cozido/10minutos', 146, 13.3, 0.6, 9.5]);
  assert.deepEqual(por[182], [182, 'Banana, prata, crua', 98, 1.3, 26, 0.1]);
});

test('TACO: todos os alimentos com nome limpo e números válidos', () => {
  const TACO = require('../alimentos-taco.js');
  assert.equal(TACO.length, 593); // 597 da tabela menos 4 sem energia ("*", amostras em reavaliação)
  assert.equal(new Set(TACO.map(l => l[0])).size, TACO.length);
  for (const l of TACO) {
    assert.equal(l.length, 6);
    assert.ok(Number.isInteger(l[0]) && l[0] >= 1 && l[0] <= 597, 'número ' + l[0]);
    assert.equal(typeof l[1], 'string');
    assert.equal(l[1], l[1].trim().replace(/\s+/g, ' '), 'espaços em ' + l[1]);
    assert.doesNotMatch(l[1], /\s\d$/, 'nota de rodapé em ' + l[1]);
    for (const v of l.slice(2)) assert.ok(Number.isFinite(v) && v >= 0, `${l[1]}: ${v}`);
    assert.ok(l[3] + l[4] + l[5] <= 100.5, 'macros acima de 100 g em ' + l[1]);
  }
  const nomes = TACO.map(l => l[1]);
  for (const fora of ['Leite, de vaca, integral', 'Leite, de vaca, desnatado, UHT', 'Iogurte, sabor abacaxi', 'Coco, verde, cru']) assert.ok(!nomes.includes(fora), fora);
  assert.deepEqual(TACO.find(l => l[0] === 272), [272, 'Óleo, de soja', 884, 0, 0, 100]);
  assert.deepEqual(TACO.find(l => l[0] === 472), [472, 'Cana, aguardente', 216, 0, 0, 0]);
});
