// Switches the PC side screen page (kyvern-ui/web/side) to show the live Sentinel page in a frame.
// The old walker (kxsentinel.js) stays as the stand-in: it draws until the live page reports it is
// drawing, and whenever the live page cannot load.
//
//   node side_screen_live.mjs "<path to kyvern-ui/web/side>"
//
// It backs up index.html and kxsentinel.js first (*.bak-<date>-live), changes nothing unless every
// piece of text it expects is there exactly once, and keeps each file's encoding and line endings.
import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir || !existsSync(join(dir, 'index.html')) || !existsSync(join(dir, 'kxsentinel.js'))) {
  console.error('Give the side screen folder (the one holding index.html and kxsentinel.js).');
  process.exit(2);
}
const SITE = 'https://kyvern.sentinel.arklonlabs.com';
const stamp = new Date().toISOString().slice(0, 10);
const once = (text, old, name) => {
  const n = text.split(old).length - 1;
  if (n !== 1) throw new Error(`${name}: expected once, found ${n} times`);
};

const htmlPath = join(dir, 'index.html');
const jsPath = join(dir, 'kxsentinel.js');
let html = readFileSync(htmlPath, 'latin1'); // byte for byte, whatever the encoding
let js = readFileSync(jsPath, 'latin1');
const nl = html.includes('\r\n') ? '\r\n' : '\n';

try {
  if (html.includes('id="kyvlive"')) throw new Error('already switched: index.html has the live frame');
  const shade = '    <div id="shade"></div>';
  const dark = '  body.dark #theme, body.dark .pic, body.dark #text { opacity: 0 !important; }';
  const tag = /<script type="module" src="kxsentinel\.js\?v=(\d+)"><\/script>/;
  const visible = "const visible = own && phaseName !== 'dark' && !document.hidden;";
  once(html, shade, 'the shade layer');
  once(html, dark, 'the dark phase rule');
  const m = html.match(tag);
  if (!m || html.split(m[0]).length !== 2) throw new Error('the kxsentinel.js script tag: not found once');
  once(js, visible, 'the walker visibility line');

  html = html.replace(shade, `${shade}${nl}    <iframe id="kyvlive" src="${SITE}/?side=1&sound=0" title="Kyv" tabindex="-1"></iframe>   <!-- The live Sentinel page in its side screen mode; the old walker (kxsentinel.js) stays as the stand-in until this one reports it is drawing, and whenever it cannot load -->`);
  html = html.replace(dark, `${dark}${nl}  #kyvlive { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; background: transparent; pointer-events: none; opacity: 0; transition: opacity 1.6s ease; }${nl}  body.kyvlive #kyvlive { opacity: 1; } body.kyvlive.locked #kyvlive { opacity: .45; }`);
  html = html.replace(m[0], `<script>window.addEventListener('message', function (e) { if (e.origin === '${SITE}' && e.data && e.data.kyv === 'side-ready') { window.KxLive = true; document.body.classList.add('kyvlive'); } });</script>${nl}<script type="module" src="kxsentinel.js?v=${+m[1] + 1}"></script>`);
  js = js.replace(visible, "const visible = own && !window.KxLive && phaseName !== 'dark' && !document.hidden;   // he stands down once the live model in the frame is drawing");

  copyFileSync(htmlPath, `${htmlPath}.bak-${stamp}-live`);
  copyFileSync(jsPath, `${jsPath}.bak-${stamp}-live`);
  writeFileSync(htmlPath, html, 'latin1');
  writeFileSync(jsPath, js, 'latin1');
  console.log(`Switched. kxsentinel.js?v=${m[1]} -> ${+m[1] + 1}. Backups: index.html.bak-${stamp}-live, kxsentinel.js.bak-${stamp}-live`);
  console.log(`index.html ${html.length} bytes, kxsentinel.js ${js.length} bytes`);
} catch (err) {
  console.error(`Nothing was changed. ${err.message}`);
  process.exit(1);
}
