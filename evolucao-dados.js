// Fotos do físico guardadas no aparelho (só navegador): banco IndexedDB "fit-evolucao", store "checkins",
// com { id, t, kg?, medidas?, fotos: { frente?, lado?, costas? } } e as fotos como Blob.
// As fotos nunca vão para o localStorage nem para o estado S, e nada aqui envia dados para fora do aparelho:
// só o arquivo de "Exportar fotos", que a própria pessoa salva ou compartilha.
// As regras (tamanho, poses, formato do backup) ficam em evolucao.js (window.Evolucao).
(function () {
  'use strict';

  const BANCO = 'fit-evolucao', STORE = 'checkins';
  const LADO_MAX = 1280, QUALIDADE = 0.8, LADO_MINI = 240, QUALIDADE_MINI = 0.7;
  let conexao = null; // Promise do banco aberto; volta a null quando falha, para dar para tentar de novo

  function abrir() {
    if (conexao) return conexao;
    conexao = new Promise((ok, falha) => {
      let req;
      try { req = indexedDB.open(BANCO, 1); } catch (e) { falha(e); return; } // sem IndexedDB ou bloqueado
      // Em alguns iPhones a primeira abertura às vezes não responde: desiste em 8 s e deixa tentar de novo.
      let fim = false;
      const espera = setTimeout(() => { fim = true; falha(new Error('O armazenamento de fotos não respondeu')); }, 8000);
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

  // Uma transação. fn recebe a store e devolve o pedido cujo resultado interessa (ou nada).
  // Só cancelamento conta como falha: erro de um pedido que foi tratado (ex.: id repetido) não derruba os outros.
  function transacao(modo, fn) {
    return abrir().then(db => new Promise((ok, falha) => {
      let t, pedido;
      try { t = db.transaction(STORE, modo); pedido = fn(t.objectStore(STORE)); } catch (e) { falha(e); return; }
      t.oncomplete = () => ok(pedido ? pedido.result : undefined);
      t.onabort = () => falha(t.error || new Error('Não foi possível guardar'));
    }));
  }

  const listar = () => transacao('readonly', st => st.getAll()).then(l => l || []);
  // add, não put: um registro guardado nunca é escrito por cima.
  const salvar = c => transacao('readwrite', st => st.add(c)).then(() => c);
  const apagar = id => transacao('readwrite', st => { st.delete(id); });

  // Vários de uma vez (importar). Um id que já existe fica de fora sem cancelar os outros.
  function adicionarVarios(lista) {
    const entrou = [];
    return transacao('readwrite', st => {
      for (const c of lista) {
        const r = st.add(c);
        r.onsuccess = () => entrou.push(c);
        r.onerror = e => { e.preventDefault(); e.stopPropagation(); };
      }
    }).then(() => entrou);
  }

  // Abre a foto escolhida. O navegador já deixa em pé conforme a câmera gravou (orientação EXIF).
  function abrirImagem(arquivo) {
    return new Promise((ok, falha) => {
      const url = URL.createObjectURL(arquivo);
      const img = new Image();
      img.onload = () => ok({ img, url });
      img.onerror = () => { URL.revokeObjectURL(url); falha(new Error('Não foi possível abrir a foto')); };
      img.src = url;
    });
  }
  function paraJpeg(canvas, qualidade = QUALIDADE) {
    return new Promise((ok, falha) => {
      if (canvas.toBlob) canvas.toBlob(b => (b ? ok(b) : falha(new Error('Não foi possível gerar a foto'))), 'image/jpeg', qualidade);
      else { try { ok(textoParaFoto(canvas.toDataURL('image/jpeg', qualidade))); } catch (e) { falha(e); } }
    });
  }
  // Foto menor para guardar: lado maior até 1280 px, JPEG qualidade 0,8. Tudo feito no aparelho.
  const comprimir = arquivo => reduzir(arquivo, LADO_MAX, QUALIDADE);
  // Miniatura da linha do tempo (lado maior até 240 px): a tela não precisa abrir a foto inteira.
  const miniatura = foto => reduzir(foto, LADO_MINI, QUALIDADE_MINI);
  async function reduzir(arquivo, lado, qualidade) {
    const { img, url } = await abrirImagem(arquivo);
    const canvas = document.createElement('canvas');
    try {
      const { w, h } = window.Evolucao.tamanhoReduzido(img.naturalWidth, img.naturalHeight, lado);
      if (!w || !h) throw new Error('Foto vazia');
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h); // foto com fundo transparente: fica preto, não cinza
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, w, h);
      return await paraJpeg(canvas, qualidade);
    } finally {
      URL.revokeObjectURL(url);
      canvas.width = 0; canvas.height = 0; // libera a memória da imagem (o iPhone tem limite)
    }
  }

  // Foto (Blob) para texto "data:image/jpeg;base64,..." e de volta: é assim que as fotos vão no arquivo de backup.
  function fotoParaTexto(blob) {
    return new Promise((ok, falha) => {
      const rd = new FileReader();
      rd.onload = () => {
        const s = String(rd.result);
        ok(/^data:image\//.test(s) ? s : 'data:image/jpeg;base64,' + s.slice(s.indexOf(',') + 1));
      };
      rd.onerror = () => falha(rd.error || new Error('Não foi possível ler a foto'));
      rd.readAsDataURL(blob);
    });
  }
  function textoParaFoto(texto) {
    const i = texto.indexOf(',');
    const tipo = texto.slice(5, i).split(';')[0] || 'image/jpeg';
    const bin = atob(texto.slice(i + 1));
    const bytes = new Uint8Array(bin.length);
    for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
    return new Blob([bytes], { type: tipo });
  }

  // Arquivo de "Exportar fotos": JSON com as fotos em texto. Montado em partes, sem juntar tudo
  // numa string só (com muitos meses de fotos, o arquivo passa de dezenas de MB).
  async function arquivoDeBackup(lista, nome) {
    const E = window.Evolucao;
    const partes = [`{"tipo":${JSON.stringify(E.TIPO_BACKUP)},"versao":1,"exportado":${Date.now()},"checkins":[`];
    let fotos = 0;
    for (const [i, c] of lista.entries()) {
      const item = { id: c.id, t: c.t };
      if (c.kg) item.kg = c.kg;
      if (c.medidas) item.medidas = c.medidas;
      item.fotos = {};
      for (const p of E.POSES) if (c.fotos && c.fotos[p]) { item.fotos[p] = await fotoParaTexto(c.fotos[p]); fotos++; }
      partes.push((i ? ',' : '') + JSON.stringify(item));
    }
    partes.push(']}');
    return { arquivo: new File(partes, nome, { type: 'application/json' }), fotos };
  }

  // Registro vindo do arquivo (fotos em texto) pronto para guardar (fotos em Blob).
  // Uma foto estragada no arquivo fica de fora; o resto do registro entra.
  function paraGuardar(c) {
    const fotos = {};
    for (const p in c.fotos) { try { fotos[p] = textoParaFoto(c.fotos[p]); } catch (e) { /* foto estragada */ } }
    return { ...c, fotos };
  }

  function lerTexto(arquivo) {
    return new Promise((ok, falha) => {
      const rd = new FileReader();
      rd.onload = () => ok(String(rd.result));
      rd.onerror = () => falha(rd.error || new Error('Não foi possível ler o arquivo'));
      rd.readAsText(arquivo);
    });
  }

  window.EvolucaoDados = { listar, salvar, apagar, adicionarVarios, comprimir, miniatura, arquivoDeBackup, paraGuardar, lerTexto };
})();
