#!/usr/bin/env node
// Usage: node app/cli.js input.png output.svg [preset]   (preset: pixel | flat | photo, default flat)
// Needs: npm install pngjs jpeg-js
const fs = require('fs'), path = require('path');
const { vectorize } = require('./engine.js');
const PRESETS = {
  pixel: { down: 1, k: 24, minpix: 1, smooth: 0, iters: 40, photoCol: false, rare: 0.35, mode: 0, soft: true, lines: false, pixelCorners: true },
  flat:  { down: 1, k: 16, minpix: 6, smooth: 1, iters: 40, photoCol: true, rare: 0.5, mode: 1, soft: false, lines: true },
  photo: { down: 3.5, k: 18, minpix: 8, smooth: 2, iters: 40, photoCol: true, rare: 0.35, mode: 0, soft: false, lines: false },
};
const [inp, out, preset = 'flat'] = process.argv.slice(2);
if (!inp || !out || !PRESETS[preset]) { console.error('Usage: node app/cli.js input.png output.svg [pixel|flat|photo]'); process.exit(1); }
const buf = fs.readFileSync(inp);
let img;
if (/\.png$/i.test(inp)) { const { PNG } = require('pngjs'); const p = PNG.sync.read(buf); img = { width: p.width, height: p.height, data: new Uint8ClampedArray(p.data) }; }
else { const jpeg = require('jpeg-js'); const j = jpeg.decode(buf, { useTArray: true }); img = { width: j.width, height: j.height, data: new Uint8ClampedArray(j.data) }; }
const opt = { ...PRESETS[preset], outW: img.width, outH: img.height };
const r = vectorize(img, opt, (p, m) => process.stderr.write(`\r${Math.round(p * 100)}% ${m}`.padEnd(50)));
fs.writeFileSync(out, r.svg);
console.error(`\nWrote ${path.basename(out)}: ${r.stats.regions} shapes, ${(r.svg.length / 1024).toFixed(0)} KB, ${r.stats.ms} ms`);
