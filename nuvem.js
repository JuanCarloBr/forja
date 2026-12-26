// Cópia na nuvem, de graça, num repositório PRIVADO do GitHub da própria pessoa.
// O app fala direto com a API do GitHub usando a chave de acesso que a pessoa criou; não há servidor no meio.
// Guarda dois arquivos: treinos.json (igual ao backup dos treinos) e comida.json (igual ao backup da alimentação).
// As fotos não vão. Cada envio vira uma versão no histórico do repositório, então nada se perde de vez.
// Funciona no navegador (window.Nuvem) e no Node (testes em tests/nuvem.test.js).
(function () {
  'use strict';

  const API = 'https://api.github.com';

  // "usuario/repositorio", aceitando também o endereço do GitHub. null se não der para entender.
  function lerRepo(texto) {
    const s = String(texto || '').trim().replace(/^(https?:\/\/)?(www\.)?github\.com\//i, '').replace(/\/+$/, '').replace(/\.git$/i, '');
    return /^[\w.-]+\/[\w.-]+$/.test(s) ? s : null;
  }

  // Texto (com acentos) para base64 e de volta, como a API do GitHub pede.
  function paraBase64(texto) {
    const bytes = new TextEncoder().encode(texto);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  function deBase64(b64) {
    const bin = atob(String(b64).replace(/\s+/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  // O envio automático nunca troca a cópia da nuvem por um aparelho vazio ou com bem menos treinos
  // (aparelho novo, app reinstalado, "Apagar tudo"). Nesses casos a pessoa escolhe na tela da nuvem.
  function podeEnviarSozinho(local, nuvem) {
    if (!local) return false;
    if (nuvem === null || nuvem === undefined) return true;
    return local >= nuvem * 0.5;
  }

  function erro(msg, extra) { return Object.assign(new Error(msg), extra || {}); }

  function cliente({ repo, token, fetch: f }) {
    const pedir = f || ((...a) => globalThis.fetch(...a));
    const cab = (accept = 'application/vnd.github+json') => ({ Accept: accept, Authorization: 'Bearer ' + token, 'X-GitHub-Api-Version': '2022-11-28' });
    async function chamar(url, op = {}) {
      let r;
      try { r = await pedir(url, op); } catch (e) { throw erro('Sem internet ou o GitHub não respondeu', { rede: true }); }
      if (r.status === 401) throw erro('A chave de acesso não vale mais (errada ou vencida). Conecte de novo.', { chave: true });
      if (r.status === 403) throw erro('A chave não tem permissão para esse repositório (precisa de Contents: Read and write).', { chave: true });
      return r;
    }
    const arquivo = caminho => `${API}/repos/${repo}/contents/${caminho}`;
    return {
      async verificar() {
        const r = await chamar(`${API}/repos/${repo}`, { headers: cab() });
        if (r.status === 404) throw erro('Repositório não encontrado. Confira o nome e se a chave tem acesso a ele.');
        if (!r.ok) throw erro('Não foi possível falar com o GitHub agora');
        const j = await r.json();
        return { privado: j.private === true, podeEscrever: !!(j.permissions && j.permissions.push) };
      },
      // { sha, texto } do arquivo, ou null se ele ainda não existe
      async ler(caminho) {
        const r = await chamar(arquivo(caminho), { headers: cab() });
        if (r.status === 404) return null;
        if (!r.ok) throw erro('Não foi possível ler a cópia da nuvem');
        const j = await r.json();
        if (j.encoding === 'base64' && j.content) return { sha: j.sha, texto: deBase64(j.content) };
        // arquivo grande (mais de 1 MB): a API manda o conteúdo cru noutro pedido
        const raw = await chamar(arquivo(caminho), { headers: cab('application/vnd.github.raw+json') });
        if (!raw.ok) throw erro('Não foi possível ler a cópia da nuvem');
        return { sha: j.sha, texto: await raw.text() };
      },
      // Grava o arquivo e devolve o sha novo. sha é o da versão que está lá (null para criar).
      async gravar(caminho, texto, sha, mensagem) {
        const corpo = { message: mensagem, content: paraBase64(texto) };
        if (sha) corpo.sha = sha;
        const r = await chamar(arquivo(caminho), { method: 'PUT', headers: Object.assign(cab(), { 'Content-Type': 'application/json' }), body: JSON.stringify(corpo) });
        if (r.status === 409 || r.status === 422) throw erro('A cópia da nuvem mudou em outro aparelho', { conflito: true });
        if (!r.ok) throw erro('Não foi possível enviar para a nuvem');
        const j = await r.json();
        return j.content && j.content.sha;
      }
    };
  }

  const NUVEM = { lerRepo, paraBase64, deBase64, podeEnviarSozinho, cliente };
  if (typeof module !== 'undefined' && module.exports) module.exports = NUVEM;
  else window.Nuvem = NUVEM;
})();
