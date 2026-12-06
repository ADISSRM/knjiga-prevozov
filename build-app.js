#!/usr/bin/env node
'use strict';
/* Sestavi lupino aplikacije iz mape src/:
     style.css  – vsi <style> bloki iz src/00-head.html
     app.js     – moduli v pravilnem vrstnem redu + žig različice (window.KP_BUILD)
     index.html – glava s strogim CSP + telo iz src/10-body.html
   Zagon: node build-app.js   (pokliče ga build.sh; brez odvisnosti in brez namestitve paketov)
   Zakaj: prej so bili style.css in app.js sestavljeni ročno, zato je objavljena stran lahko
   zaostajala za izvorno kodo (logotipi, popravki). Zdaj je sestavljanje ponovljivo. */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = __dirname;
const srcFile = p => path.join(root, 'src', p);
const read = p => fs.readFileSync(srcFile(p), 'utf8');

/* vrstni red modulov: enak kot v build.sh, build-prod.py in run.js */
const ORDER = ['20-data', '30-core', '35-db', '37-geocode', '38-routing', '39-google', '40-planner',
  '45-pacienti', '46-nalogscan', '47-nalogprint', '48-bookprint', '49-bookscan', '50-views', '51-planui',
  '52-views2', '53-nalogui', '54-quick', '55-live', '56-map', '57-bookui', '58-placeui', '59-gurs', '60-main'];

const head = read('00-head.html');
const css = [...head.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n');
if (!css.trim()) throw new Error('V src/00-head.html ni <style> blokov.');

const modules = ORDER.map(n => {
  const f = srcFile(n + '.js');
  if (!fs.existsSync(f)) throw new Error('Manjka modul src/' + n + '.js');
  return fs.readFileSync(f, 'utf8');
});
const body = read('10-body.html');
if (/<script/i.test(body) || /\son[a-z]+=/i.test(body)) throw new Error('V src/10-body.html je vgrajena skripta (CSP jo prepove).');

const build = crypto.createHash('sha256').update(modules.join('\n') + css + body).digest('hex').slice(0, 10);

const csp = [
  "default-src 'none'",
  "script-src 'self' https://www.gstatic.com https://static.cloudflareinsights.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://tile.openstreetmap.org",
  "font-src 'self'",
  "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://router.project-osrm.org https://routing.openstreetmap.de https://nominatim.openstreetmap.org https://ipi.eprostor.gov.si",
  "manifest-src 'self'", "worker-src 'self'", "frame-src 'self'",
  "base-uri 'none'", "form-action 'self'", "object-src 'none'"
].join('; ');

const html = `<!doctype html>
<html lang="sl">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="referrer" content="no-referrer">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#FFFFFF" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#131810" media="(prefers-color-scheme: dark)">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Prevozi">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<title>Knjiga reševalnih prevozov</title>
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" type="image/png" href="icons/icon-32.png">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
<link rel="stylesheet" href="style.css">
</head>
<body>
${body}
<script src="boot.js"></script>
<script src="config.js"></script>
<script src="app.js"></script>
</body>
</html>
`;

fs.writeFileSync(path.join(root, 'style.css'), css, 'utf8');
fs.writeFileSync(path.join(root, 'app.js'), `/* Žig različice: ${build} (sestavljeno z build-app.js) */\nwindow.KP_BUILD = '${build}';\n` + modules.join('\n'), 'utf8');
fs.writeFileSync(path.join(root, 'index.html'), html, 'utf8');
fs.writeFileSync(path.join(root, '.build-id'), build, 'utf8');
console.log('build-app OK, različica', build, { 'app.js': fs.statSync(path.join(root, 'app.js')).size, 'style.css': fs.statSync(path.join(root, 'style.css')).size });
