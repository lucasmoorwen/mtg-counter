/*
 * sw.js — SERVICE WORKER (faz o app funcionar offline)
 * -------------------------------------------------------------
 * Mesma estratégia do Rolador de Dados: REDE PRIMEIRO (com internet pega a
 * versão nova e atualiza a cópia; sem internet usa a cópia guardada).
 * Desde a v1.1 os PDFs de regras ficam nos sites oficiais (Wizards e
 * magic-rules-enhancer), não no app; o service worker não mexe neles.
 * (Nomes internos 'contador-mtg' ficaram iguais de propósito: mudar a chave
 * apagaria partidas salvas e deixaria caches velhos órfãos.)
 *
 * REGRA: aumentar CACHE a CADA versão (igual a VERSAO do app.js; um teste
 * confere). Sem isso, o celular pode misturar arquivos de versões diferentes.
 */
const CACHE = 'contador-mtg-v1.1';

const ARQUIVOS = [
  './',
  './index.html',
  './css/estilo.css',
  './js/partida.js',
  './js/app.js',
  './manifest.webmanifest',
  './icones/icone.svg',
  './icones/icone-32.png',
  './icones/icone-192.png',
  './icones/icone-512.png',
  './icones/apple-touch-icon.png'
];

// Instalação: guarda todos os arquivos do app
self.addEventListener('install', evento => {
  evento.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(ARQUIVOS.map(url => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

// Ativação: apaga caches de versões antigas deste app
self.addEventListener('activate', evento => {
  evento.waitUntil(
    caches.keys()
      .then(nomes => Promise.all(nomes.filter(n => n.startsWith('contador-mtg-') && n !== CACHE).map(n => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

function semConexao() {
  return new Response('Sem conexão', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

self.addEventListener('fetch', evento => {
  const req = evento.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  // Rede primeiro; se falhar, cache
  evento.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then(resposta => {
        if (resposta.ok) {
          const copia = resposta.clone();
          caches.open(CACHE).then(cache => cache.put(req, copia));
        }
        return resposta;
      })
      .catch(() => caches.match(req, { ignoreSearch: true })
        .then(r => r || (req.mode === 'navigate' ? caches.match('./index.html') : undefined))
        .then(r => r || semConexao()))
  );
});
