// Testes da evolução (evolucao.js): lembrete das fotos do mês, tamanho das fotos, medidas e backup das fotos.
// Rodar: node --test "tests/*.test.js"
const { test } = require('node:test');
const assert = require('node:assert/strict');
const E = require('../evolucao.js');

// data e hora no fuso do aparelho (mês de 1 a 12)
const dia = (a, m, d, h = 10) => new Date(a, m - 1, d, h, 0).getTime();

test('dias desde a última foto, contando os dias do calendário', () => {
  const agora = dia(2026, 12, 25, 9);
  assert.equal(E.diasDesde(dia(2026, 12, 25, 8), agora), 0);
  assert.equal(E.diasDesde(dia(2026, 12, 24, 23), agora), 1); // ontem à noite já é 1 dia
  assert.equal(E.diasDesde(dia(2026, 11, 25, 20), agora), 30);
  assert.equal(E.diasDesde(dia(2026, 1, 1), agora), 358);
  assert.equal(E.diasDesde(dia(2026, 12, 26), agora), 0); // relógio adiantado: nunca negativo
  assert.equal(E.diasDesde(null, agora), null);
  assert.equal(E.diasDesde(NaN, agora), null);
});

test('lembrete: nenhum registro ou o último com mais de 30 dias', () => {
  const agora = dia(2026, 12, 25);
  assert.equal(E.precisaLembrete([], agora), true);
  assert.equal(E.precisaLembrete(undefined, agora), true);
  assert.equal(E.precisaLembrete([{ t: dia(2026, 11, 25) }], agora), false); // 30 dias: ainda não
  assert.equal(E.precisaLembrete([{ t: dia(2026, 11, 24) }], agora), true); // 31 dias
  // vale o mais recente, em qualquer ordem
  assert.equal(E.precisaLembrete([{ t: dia(2026, 12, 20) }, { t: dia(2026, 10, 1) }], agora), false);
  assert.equal(E.precisaLembrete([{ t: dia(2026, 10, 1) }, { t: dia(2026, 12, 20) }], agora), false);
});

test('texto do lembrete', () => {
  const agora = dia(2026, 12, 25);
  assert.equal(E.textoLembrete([], agora), 'Comece sua primeira foto');
  assert.equal(E.textoLembrete([{ t: dia(2026, 11, 10) }], agora), 'Faz 45 dias da última foto');
  assert.equal(E.textoLembrete([{ t: dia(2026, 12, 1) }], agora), '');
});

test('tamanho reduzido: lado maior até o máximo, sem distorcer nem aumentar', () => {
  assert.deepEqual(E.tamanhoReduzido(4000, 3000, 1280), { w: 1280, h: 960 });
  assert.deepEqual(E.tamanhoReduzido(3024, 4032, 1280), { w: 960, h: 1280 });
  assert.deepEqual(E.tamanhoReduzido(800, 600, 1280), { w: 800, h: 600 });
  assert.deepEqual(E.tamanhoReduzido(1280, 1280, 1280), { w: 1280, h: 1280 });
  assert.deepEqual(E.tamanhoReduzido(1000, 333, 500), { w: 500, h: 167 });
  assert.deepEqual(E.tamanhoReduzido(9000, 3, 1280), { w: 1280, h: 1 });
  assert.deepEqual(E.tamanhoReduzido(0, 100, 1280), { w: 0, h: 0 });
});

test('tem foto: pelo menos uma das poses', () => {
  assert.equal(E.temFoto({ fotos: { frente: {} } }), true);
  assert.equal(E.temFoto({ fotos: { costas: 'x' } }), true);
  assert.equal(E.temFoto({ fotos: {} }), false);
  assert.equal(E.temFoto({ kg: 80 }), false);
  assert.equal(E.temFoto(null), false);
});

test('números digitados: vírgula ou ponto; vazio é opcional; inválido vira NaN para avisar', () => {
  assert.equal(E.lerNumero('80,5'), 80.5);
  assert.equal(E.lerNumero(' 81.2 '), 81.2);
  assert.equal(E.lerNumero(''), null);
  assert.equal(E.lerNumero('   '), null);
  assert.equal(E.lerNumero(undefined), null);
  assert.ok(Number.isNaN(E.lerNumero('abc')));
  assert.ok(Number.isNaN(E.lerNumero('0')));
  assert.ok(Number.isNaN(E.lerNumero('-3')));
  assert.ok(Number.isNaN(E.lerNumero('1500')));
});

test('medidas: só as preenchidas, em cm com 1 casa', () => {
  assert.deepEqual(E.lerMedidas({ cintura: '82,25', peito: '', braco: '38', coxa: ' ' }), { medidas: { cintura: 82.3, braco: 38 }, invalidos: [] });
  assert.deepEqual(E.lerMedidas({}), { medidas: null, invalidos: [] });
  assert.deepEqual(E.lerMedidas({ cintura: 'x', coxa: '0' }), { medidas: null, invalidos: ['cintura', 'coxa'] });
});

test('importar: junta sem apagar e ignora ids repetidos', () => {
  const existentes = [{ id: 'a', t: 1 }, { id: 'b', t: 2 }];
  const r = E.mesclar(existentes, [{ id: 'b', t: 2 }, { id: 'c', t: 3 }, { id: 'c', t: 3 }, { id: 'd', t: 4 }]);
  assert.deepEqual(r.novos.map(c => c.id), ['c', 'd']);
  assert.equal(r.repetidos, 2);
  assert.deepEqual(E.mesclar([], []), { novos: [], repetidos: 0 });
  assert.deepEqual(E.mesclar(undefined, [{ id: 'x', t: 1 }]).novos.map(c => c.id), ['x']);
});

test('backup das fotos: só aceita o arquivo de fotos e deixa de fora o que não reconhece', () => {
  const jpg = 'data:image/jpeg;base64,/9j/4AAQ';
  const d = { tipo: E.TIPO_BACKUP, versao: 1, checkins: [
    { id: 'a', t: 100, kg: 80.5, medidas: { cintura: 82, peito: 'x', outra: 5 },
      fotos: { frente: jpg, lado: 'http://site/foto.jpg', costas: 'data:text/html;base64,PGI+', extra: jpg } },
    { id: '', t: 5 }, { id: 'b' }, { id: 'c', t: 200, kg: -1 }, null
  ] };
  assert.deepEqual(E.checkinsDoBackup(d), [
    { id: 'a', t: 100, kg: 80.5, medidas: { cintura: 82 }, fotos: { frente: jpg } },
    { id: 'c', t: 200, fotos: {} }
  ]);
  assert.equal(E.checkinsDoBackup({ workouts: [] }), null); // backup dos treinos não é backup de fotos
  assert.equal(E.checkinsDoBackup(null), null);
  assert.equal(E.checkinsDoBackup({ tipo: E.TIPO_BACKUP }), null);
});

test('data do registro: hoje é agora; dia passado fica ao meio-dia; futuro ou inválida não vale', () => {
  const agora = dia(2026, 12, 25, 9);
  assert.equal(E.momentoDoRegistro('2026-12-25', agora), agora);
  assert.equal(E.momentoDoRegistro('', agora), agora);
  assert.equal(E.momentoDoRegistro('2026-12-01', agora), dia(2026, 12, 1, 12));
  assert.equal(E.momentoDoRegistro('2026-12-26', agora), null);
  assert.equal(E.momentoDoRegistro('2026-02-30', agora), null);
  assert.equal(E.momentoDoRegistro('25/12/2026', agora), null);
});

test('rótulo curto da linha do tempo', () => {
  assert.equal(E.rotuloCurto(dia(2026, 12, 25)), '25 dez. 2026');
  assert.equal(E.rotuloCurto(dia(2027, 5, 3)), '3 mai. 2027');
});

test('comparar: começa pela foto mais antiga que tem a mesma pose da mais nova', () => {
  const c = (id, t, ...poses) => ({ id, t, fotos: Object.fromEntries(poses.map(p => [p, 1])) });
  const ids = r => r && { antes: r.antes.id, agora: r.agora.id, pose: r.pose };
  const lista = [c('nov', 3, 'frente'), c('set', 1, 'costas'), c('out', 2, 'lado', 'frente'), { id: 'peso', t: 4, kg: 80, fotos: {} }];
  assert.deepEqual(ids(E.parParaComparar(lista)), { antes: 'out', agora: 'nov', pose: 'frente' });
  // nenhuma pose em comum: as duas datas mesmo assim, sem pose
  assert.deepEqual(ids(E.parParaComparar([c('b', 2, 'frente'), c('a', 1, 'costas')])), { antes: 'a', agora: 'b', pose: null });
  assert.equal(E.parParaComparar([c('a', 1, 'frente'), { id: 'p', t: 2, fotos: {} }]), null);
  assert.equal(E.parParaComparar([]), null);
});

test('comparar: poses que as duas datas têm', () => {
  const a = { fotos: { frente: 1, lado: 1 } }, b = { fotos: { lado: 1, costas: 1, frente: null } };
  assert.deepEqual(E.posesEmComum(a, b), ['lado']);
  assert.deepEqual(E.posesEmComum(a, { fotos: {} }), []);
  assert.deepEqual(E.posesEmComum(a, a), ['frente', 'lado']);
  assert.deepEqual(E.posesEmComum(null, a), []);
});
