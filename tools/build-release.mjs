import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const version = read('VERSION.txt').trim();
const html = read('FunZuno_POS.html');
const bat = read('Start_FunZuno_POS.bat');

const bundleSections = [
  ['Start_FunZuno_POS.bat', bat],
  ['FunZuno_POS.html', html],
  ['CLAUDE.md', read('CLAUDE.md')],
  ['HANDOFF.md', read('HANDOFF.md')],
  ['ROADMAP.md', read('ROADMAP.md')],
  ['VERSION.txt', read('VERSION.txt')],
  ['README.md', read('README.md')],
  ['package.json', read('package.json')],
  ['tests/pos-static.test.mjs', read('tests/pos-static.test.mjs')],
  ['tools/lint.mjs', read('tools/lint.mjs')],
  ['tools/serve.mjs', read('tools/serve.mjs')],
  ['tools/build-release.mjs', read('tools/build-release.mjs')],
  ['.github/workflows/ci.yml', read('.github/workflows/ci.yml')]
];
const divider = '================================================================================';
let bundle = `${divider}\nFUNZUNO POS — COMPLETE CODEBASE BUNDLE\nRelease: ${version}\nTarget Hardware: TVS RP 3200 Lite (80mm Thermal Receipt Printer)\n${divider}\n\n`;
for (const [name, content] of bundleSections) bundle += `FILE: ${name}\n${'-'.repeat(80)}\n${content.trimEnd()}\n\n`;
fs.writeFileSync(path.join(root, 'ALL_CODE_BUNDLE.txt'), bundle);

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function u16(value) { const buffer = Buffer.alloc(2); buffer.writeUInt16LE(value); return buffer; }
function u32(value) { const buffer = Buffer.alloc(4); buffer.writeUInt32LE(value >>> 0); return buffer; }

function createZip(entries) {
  const localParts = []; const centralParts = []; let offset = 0;
  for (const [name, content] of entries) {
    const nameBuffer = Buffer.from(name, 'utf8'); const source = Buffer.from(content, 'utf8'); const compressed = zlib.deflateRawSync(source, { level: 9 }); const crc = crc32(source);
    const local = Buffer.concat([Buffer.from('PK\x03\x04', 'binary'), u16(20), u16(0), u16(8), u16(0), u16(0), u32(crc), u32(compressed.length), u32(source.length), u16(nameBuffer.length), u16(0), nameBuffer, compressed]);
    localParts.push(local);
    centralParts.push(Buffer.concat([Buffer.from('PK\x01\x02', 'binary'), u16(20), u16(20), u16(0), u16(8), u16(0), u16(0), u32(crc), u32(compressed.length), u32(source.length), u16(nameBuffer.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), nameBuffer]));
    offset += local.length;
  }
  const central = Buffer.concat(centralParts); const local = Buffer.concat(localParts);
  const end = Buffer.concat([Buffer.from('PK\x05\x06', 'binary'), u16(0), u16(0), u16(entries.length), u16(entries.length), u32(central.length), u32(local.length), u16(0)]);
  return Buffer.concat([local, central, end]);
}

const archive = createZip([
  ['FunZuno_POS.html', html],
  ['Start_FunZuno_POS.bat', bat]
]);
fs.writeFileSync(path.join(root, 'FunZuno_POS_Offline_Release.zip'), archive);
console.log(`release artifacts built for ${version}: ALL_CODE_BUNDLE.txt, FunZuno_POS_Offline_Release.zip`);
