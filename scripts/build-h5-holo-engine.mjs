import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const base = resolve(root, 'miniprogram/utils');
const files = ['visual-templates.js', 'template-engine.js', 'template-layouts.js', 'template-semantic.js', 'template-build.js', 'template-canvas.js'];
let out = '';
for (const f of files) {
  const code = readFileSync(resolve(base, f), 'utf8');
  out += `modules[${JSON.stringify(f)}]=function(module,exports,require){${code}\n};\n`;
}
const bundle = `(function(){
  var modules = {};
  var cache = {};
  function req(id) {
    if (cache[id]) return cache[id].exports;
    var m = { exports: {} };
    cache[id] = m;
    modules[id](m, m.exports, function(p) {
      var k = p.replace(/^\\.\\//, '').replace(/\\.js$/, '') + '.js';
      if (!modules[k]) throw new Error('missing module ' + k);
      return req(k);
    });
    return m.exports;
  }
  ${out}
  window.HoloEngine = {
    buildTemplatePlan: req('template-build.js').buildTemplatePlan,
    drawPlan: req('template-canvas.js').drawPlan,
    setupCanvas: req('template-canvas.js').setupCanvas
  };
})();
`;
const target = resolve(root, 'server/src/h5/holo-engine.js');
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, bundle, 'utf8');
console.log('built', target, 'bytes=' + Buffer.byteLength(bundle));
