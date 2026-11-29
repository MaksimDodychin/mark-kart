// build-pwa.mjs — собирает папку pwa/ (устанавливаемое приложение) из офлайн-версии игры.
// Порядок: правишь Замок-Гонки.html → node build-phone.mjs → node build-pwa.mjs → деплой (git push в GitHub Pages).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = dirname(fileURLToPath(import.meta.url));
const PHONE = join(DIR, 'Гонки-пылесосов-ДЛЯ-ТЕЛЕФОНА.html'); // офлайн, самодостаточный
const PWA = join(DIR, 'pwa');
mkdirSync(PWA, { recursive: true });

let html = readFileSync(PHONE, 'utf8');

const headTags = `
  <link rel="manifest" href="manifest.webmanifest">
  <link rel="icon" type="image/png" href="icon-192.png">
  <meta name="theme-color" content="#2a2150">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
  <meta name="apple-mobile-web-app-title" content="Марк Карт">
  <link rel="apple-touch-icon" href="apple-touch-icon.png">
`;
const swReg = `
<script>
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js', {updateViaCache:'none'}).then(reg => {
    const check = () => {if(navigator.onLine)reg.update().catch(()=>{});};
    check();window.addEventListener('online',check);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});
  }).catch(()=>{}));
}
</script>
`;

if (!html.includes('rel="manifest"')) html = html.replace('</head>', headTags + '</head>');
if (!html.includes("serviceWorker.register")) html = html.replace('</body>', swReg + '</body>');
writeFileSync(join(PWA, 'index.html'), html);

const manifest = {
  name: 'Гонки пылесосов в замке — Марк Карт',
  short_name: 'Марк Карт',
  description: 'Гонки пылесосов в замке 🏁🧹',
  lang: 'ru',
  start_url: './index.html',
  scope: './',
  display: 'fullscreen',
  display_override: ['fullscreen', 'standalone'],
  orientation: 'any',
  background_color: '#181233',
  theme_color: '#2a2150',
  icons: [
    { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: 'icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};
writeFileSync(join(PWA, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2));

// версия кэша = хэш содержимого игры → при любой правке кэш обновляется сам
const sw = `// service worker (версия по содержимому: __SWVER__)
// страница игры — network-first (всегда свежая при интернете), офлайн — из кэша.
const CACHE = 'mark-kart-__SWVER__';
const ASSETS = ['./','./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png','./icon-512-maskable.png','./apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, {cache:'reload'})))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const ks = await caches.keys();
    // ⚠️ ЖАЛОБА МАРКА 19.09.2026: при ПЕРВОМ заходе воркер перезагружал страницу
    //    на адрес ?v=…, и всё, что человек успел сделать (например, создал комнату),
    //    пропадало. Перезагружаем окна ТОЛЬКО если правда заменили старую версию.
    const былаСтарая = ks.some(k => k.startsWith('mark-kart-') && k !== CACHE);
    await Promise.all(ks.filter(k => k.startsWith('mark-kart-') && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
    // 🔄 ПРИНУДИТЕЛЬНОЕ ОБНОВЛЕНИЕ СТАРЫХ КОПИЙ.
    // Даже если на телефоне лежит старая страница без нового обновлятора, браузер всё равно
    // скачивает свежий sw.js при заходе. Новый воркер сам перезагружает открытые окна
    // на свежий адрес — и застрявшая версия обновляется без всяких кнопок (Марк, 23.08).
    try {
      const окна = былаСтарая ? await self.clients.matchAll({ type: 'window' }) : [];
      for (const w of окна) {
        if (!w.url.startsWith(self.registration.scope)) continue;
        const адрес = new URL(w.url);
        if (адрес.searchParams.get('v') === '__SWVER__') continue;
        адрес.searchParams.set('v','__SWVER__');
        w.navigate(адрес.href).catch(() => {});
      }
    } catch (_) {}
  })());
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const isDoc = e.request.mode === 'navigate' || e.request.destination === 'document';
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    if (isDoc) {
      try {
        const r = await fetch(new Request(e.request, {cache:'no-cache'}));
        if (!r.ok) throw new Error('Game download failed');
        await c.put('./index.html', r.clone());
        return r;
      } catch (_) { return (await c.match('./index.html')) || Response.error(); }
    }
    const hit = await c.match(e.request);
    if (hit) return hit;
    const r = await fetch(e.request);
    if (r.ok) await c.put(e.request, r.clone());
    return r;
  })());
});
`;
// Изменения обновлятора тоже создают новую версию кэша.
const ver = createHash('md5').update(html + sw).digest('hex').slice(0, 10);
writeFileSync(join(PWA, 'sw.js'), sw.split('__SWVER__').join(ver));

console.log('PWA собрана в', PWA, '(', Math.round(html.length/1024), 'KB index )');
