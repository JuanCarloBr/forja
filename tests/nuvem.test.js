// Testes da cópia na nuvem (GitHub) em nuvem.js, com um GitHub de mentira. Rodar: node --test "tests/*.test.js"
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Nuvem = require('../nuvem.js');

// GitHub de mentira: guarda os pedidos e responde o que o teste mandar
function falso(respostas) {
  const pedidos = [];
  const fetch = async (url, op = {}) => {
    pedidos.push({ url, metodo: op.method || 'GET', headers: op.headers || {}, corpo: op.body ? JSON.parse(op.body) : null });
    const r = respostas.shift();
    return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => r.json, text: async () => r.text ?? JSON.stringify(r.json) };
  };
  return { fetch, pedidos };
}

test('nome do repositório: aceita usuario/repo e o endereço do GitHub', () => {
  assert.equal(Nuvem.lerRepo('juan/fit-dados'), 'juan/fit-dados');
  assert.equal(Nuvem.lerRepo('  https://github.com/juan/fit-dados  '), 'juan/fit-dados');
  assert.equal(Nuvem.lerRepo('github.com/juan/fit-dados.git/'), 'juan/fit-dados');
  assert.equal(Nuvem.lerRepo('juan'), null);
  assert.equal(Nuvem.lerRepo('juan/fit/dados'), null);
  assert.equal(Nuvem.lerRepo(''), null);
});

test('texto vai e volta em base64 com acentos', () => {
  const t = 'Supino çãõ ✓ 100 kg';
  assert.equal(Nuvem.paraBase64(t), Buffer.from(t, 'utf8').toString('base64'));
  assert.equal(Nuvem.deBase64(Nuvem.paraBase64(t)), t);
  const comQuebra = Buffer.from(t, 'utf8').toString('base64').replace(/(.{8})/g, '$1\n');
  assert.equal(Nuvem.deBase64(comQuebra), t);
});

test('envio automático nunca troca a nuvem por um aparelho vazio ou com bem menos treinos', () => {
  assert.equal(Nuvem.podeEnviarSozinho(5, null), true);   // nuvem ainda vazia
  assert.equal(Nuvem.podeEnviarSozinho(0, null), false);  // nada para enviar
  assert.equal(Nuvem.podeEnviarSozinho(0, 10), false);    // aparelho novo ou apagado
  assert.equal(Nuvem.podeEnviarSozinho(4, 10), false);    // menos da metade
  assert.equal(Nuvem.podeEnviarSozinho(5, 10), true);
  assert.equal(Nuvem.podeEnviarSozinho(9, 10), true);     // apagou um treino
  assert.equal(Nuvem.podeEnviarSozinho(12, 10), true);
});

test('verificar: repositório privado com permissão de escrita', async () => {
  const g = falso([{ status: 200, json: { private: true, permissions: { push: true } } }]);
  const c = Nuvem.cliente({ repo: 'juan/fit-dados', token: 'tk', fetch: g.fetch });
  assert.deepEqual(await c.verificar(), { privado: true, podeEscrever: true });
  assert.equal(g.pedidos[0].url, 'https://api.github.com/repos/juan/fit-dados');
  assert.equal(g.pedidos[0].headers.Authorization, 'Bearer tk');
});

test('verificar: chave errada e repositório inexistente dão mensagens claras', async () => {
  let c = Nuvem.cliente({ repo: 'juan/x', token: 'tk', fetch: falso([{ status: 401, json: {} }]).fetch });
  await assert.rejects(c.verificar(), /chave/i);
  c = Nuvem.cliente({ repo: 'juan/x', token: 'tk', fetch: falso([{ status: 404, json: {} }]).fetch });
  await assert.rejects(c.verificar(), /não encontrado/i);
});

test('ler: arquivo que não existe é null; existente vem com sha e texto', async () => {
  const conteudo = Buffer.from('{"workouts":[1,2]}', 'utf8').toString('base64').replace(/(.{10})/g, '$1\n');
  const g = falso([{ status: 404, json: {} }, { status: 200, json: { sha: 'abc', content: conteudo, encoding: 'base64' } }]);
  const c = Nuvem.cliente({ repo: 'juan/fit-dados', token: 'tk', fetch: g.fetch });
  assert.equal(await c.ler('treinos.json'), null);
  assert.deepEqual(await c.ler('treinos.json'), { sha: 'abc', texto: '{"workouts":[1,2]}' });
  assert.equal(g.pedidos[0].url, 'https://api.github.com/repos/juan/fit-dados/contents/treinos.json');
});

test('ler: arquivo grande (mais de 1 MB) busca o conteúdo cru', async () => {
  const g = falso([{ status: 200, json: { sha: 'big', content: '', encoding: 'none' } }, { status: 200, text: '{"grande":true}' }]);
  const c = Nuvem.cliente({ repo: 'juan/fit-dados', token: 'tk', fetch: g.fetch });
  assert.deepEqual(await c.ler('treinos.json'), { sha: 'big', texto: '{"grande":true}' });
  assert.match(g.pedidos[1].headers.Accept, /raw/);
});

test('gravar: manda o conteúdo em base64 com o sha anterior e devolve o novo sha', async () => {
  const g = falso([{ status: 200, json: { content: { sha: 'novo' } } }]);
  const c = Nuvem.cliente({ repo: 'juan/fit-dados', token: 'tk', fetch: g.fetch });
  assert.equal(await c.gravar('treinos.json', 'olá', 'velho', 'Backup'), 'novo');
  const p = g.pedidos[0];
  assert.equal(p.metodo, 'PUT');
  assert.deepEqual(p.corpo, { message: 'Backup', content: Buffer.from('olá', 'utf8').toString('base64'), sha: 'velho' });
});

test('gravar: arquivo mudou em outro aparelho é um conflito', async () => {
  const c = Nuvem.cliente({ repo: 'juan/fit-dados', token: 'tk', fetch: falso([{ status: 409, json: {} }]).fetch });
  await assert.rejects(c.gravar('treinos.json', 'x', 'velho', 'Backup'), e => e.conflito === true);
});
