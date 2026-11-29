// build-phone.mjs — пересобирает офлайн-версию «ДЛЯ ТЕЛЕФОНА» из Замок-Гонки.html
// Один источник правды = Замок-Гонки.html. После любой правки десктопа запусти:
//   node "build-phone.mjs"
// (нужен интернет ОДИН раз — чтобы скачать Three.js 0.160.0; дальше из кэша)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { execSync, execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = dirname(fileURLToPath(import.meta.url));
const SRC = join(DIR, 'Замок-Гонки.html');
const OUT = join(DIR, 'Гонки-пылесосов-ДЛЯ-ТЕЛЕФОНА.html');
const BUILD = join(DIR, '.build-phone');

const html = readFileSync(SRC, 'utf8');

// --- границы блоков в десктопном файле ---
const imIdx = html.indexOf('<script type="importmap">');
const modTag = '<script type="module">';
const modOpen = html.indexOf(modTag);
const bodyStart = modOpen + modTag.length;
const modClose = html.indexOf('</script>', bodyStart);
if (imIdx < 0 || modOpen < 0 || modClose < 0) throw new Error('Не нашёл importmap/module — структура файла изменилась');

const head = html.slice(0, imIdx).trimEnd();            // всё до importmap (включая кнопку В меню)
let moduleBody = html.slice(bodyStart, modClose);       // тело игрового модуля
const tail = html.slice(modClose + '</script>'.length); // </body></html>

// для esbuild: алиас importmap'а three/addons/ -> реальный путь пакета three/examples/jsm/
moduleBody = moduleBody.split('three/addons/').join('three/examples/jsm/');

mkdirSync(BUILD, { recursive: true });
writeFileSync(join(BUILD, 'entry.mjs'), moduleBody);
writeFileSync(join(BUILD, 'package.json'), JSON.stringify({ name: 'phone-build', private: true, dependencies: { three: '0.160.0' } }));

if (!existsSync(join(BUILD, 'node_modules', 'three'))) {
  console.log('• ставлю three@0.160.0 ...');
  execSync('npm install --no-audit --no-fund --loglevel=error', { cwd: BUILD, stdio: 'inherit' });
}

console.log('• бандлю Three.js + игру в один файл ...');
const esbuildArgs=['entry.mjs','--bundle','--format=esm','--legal-comments=none','--outfile=bundle.js'];
execFileSync(process.env.MARK_ESBUILD_BIN||'npx',process.env.MARK_ESBUILD_BIN?esbuildArgs:['--yes','esbuild@0.20.2',...esbuildArgs],{cwd:BUILD,stdio:'inherit'});

let bundle = readFileSync(join(BUILD, 'bundle.js'), 'utf8');
bundle = bundle.split('</script>').join('<\\/script>'); // чтобы строка не закрыла тег

const out = head + '\n\n<script type="module">\n' + bundle + '\n</script>\n' + tail;
writeFileSync(OUT, out);
console.log('OK →', OUT, '(', Math.round(out.length / 1024), 'KB )');
