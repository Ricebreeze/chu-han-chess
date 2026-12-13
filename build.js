const fs = require('fs');
const path = require('path');

const root = __dirname;
const read = f => fs.readFileSync(path.join(root, 'src', f), 'utf8');

const css = read('style.css');
const js = ['engine.js', 'ai.js', 'net.js', 'stages.js', 'terrain.js', 'campaign2.js', 'ui.js'].map(f => '/* ===== ' + f + ' ===== */\n' + read(f)).join('\n\n');

let html = read('template.html');
html = html.replace('<!--CSS-->', () => css);
html = html.replace('<!--JS-->', () => js);

const out = path.join(root, '技能象棋.html');
fs.writeFileSync(out, html, 'utf8');
console.log('built', out, (html.length / 1024).toFixed(1) + ' KB');