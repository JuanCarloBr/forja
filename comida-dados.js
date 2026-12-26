// Diário da comida guardado no aparelho, no IndexedDB (banco "fit-comida"), e não no localStorage:
// assim a comida nunca disputa o espaço dos treinos ("forja.v1"). Um registro só ("diario") com o diário inteiro.
// Nada aqui envia dados para fora do aparelho. As regras ficam em comida.js (window.Comida).
(function () {
  'use strict';

  const BANCO = 'fit-comida', STORE = 'estado', CHAVE = 'diario';
  let conexao = null; // Promise do banco aberto; volta a null quando falha ou fecha, para dar para tentar de novo

  function abrir() {
    if (conexao) return conexao;
    conexao = new Promise((ok, falha) => {
      let req;
      try { req = indexedDB.open(BANCO, 1); } catch (e) { falha(e); return; } // sem IndexedDB ou bloqueado
      // Em alguns iPhones a primeira abertura às vezes não responde: desiste em 8 s e deixa tentar de novo.
      let fim = false;
      const espera = setTimeout(() => { fim = true; falha(new Error('O armazenamento da comida não respondeu')); }, 8000);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
      };
      req.onsuccess = () => {
        const db = req.result;
        clearTimeout(espera);
        if (fim) { db.close(); return; }
        fim = true;
        db.onversionchange = () => { db.close(); conexao = null; };
        db.onclose = () => { conexao = null; };
        ok(db);
      };
      req.onerror = () => {
        clearTimeout(espera);
        if (!fim) { fim = true; falha(req.error || new Error('IndexedDB')); }
      };
    });
    conexao.catch(() => { conexao = null; });
    return conexao;
  }

  function transacao(modo, fn) {
    return abrir().then(db => new Promise((ok, falha) => {
      let t, pedido;
      try { t = db.transaction(STORE, modo); pedido = fn(t.objectStore(STORE)); } catch (e) { falha(e); return; }
      t.oncomplete = () => ok(pedido ? pedido.result : undefined);
      t.onabort = () => falha(t.error || new Error('Não foi possível guardar a alimentação'));
    }));
  }

  // O diário guardado, ou null se ainda não há nenhum.
  const ler = () => transacao('readonly', st => st.get(CHAVE)).then(r => (r && r.d) || null);
  // Grava o diário inteiro. A cópia é feita na hora: o que mudar depois entra na gravação seguinte.
  function gravar(d) {
    const copia = JSON.parse(JSON.stringify(d));
    return transacao('readwrite', st => { st.put({ id: CHAVE, d: copia, salvo: Date.now() }); });
  }

  window.ComidaDados = { ler, gravar };
})();
