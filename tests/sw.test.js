// Todo arquivo que o index.html carrega precisa estar na lista do cache offline (sw.js).
// Sem isso, o app abre sem internet com partes faltando. Rodar: node --test "tests/*.test.js"
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ler = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('scripts, estilo e ícones do index.html estão no cache offline', () => {
  const lista = JSON.parse(ler('sw.js').match(/const ASSETS = (\[[^\]]*\])/)[1].replace(/'/g, '"'));
  const usados = [...ler('index.html').matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]+)"/g)]
    .map(m => m[1].replace(/^\.\//, ''))
    .filter(u => !/^([a-z]+:)?\/\//i.test(u) && !u.startsWith('data:'));
  assert.ok(usados.includes('app.js'), 'não achei os scripts no index.html');
  assert.deepEqual(usados.filter(u => !lista.includes(u)), []);
});
