import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const htmlPath = path.join(root, 'FunZuno_POS.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const blocks = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map((match) => match[1]);
const runtime = blocks.at(-1);
const ids = new Set([...html.matchAll(/\bid=["']([^"']+)["']/g)].map((match) => match[1]));
const actions = new Set([...html.matchAll(/data-action=["']([^"']+)["']/g)].map((match) => match[1]));
const handlers = new Set([...runtime.matchAll(/case\s+["']([^"']+)["']/g)].map((match) => match[1]));
const refs = new Set([...runtime.matchAll(/\$\(\s*["']([^"']+)["']/g)].map((match) => match[1]));
const declaredFunctions = [...runtime.matchAll(/\bfunction\s+([A-Za-z_$][\w$]*)\s*\(/g)].map((match) => match[1]);
const unreferencedFunctions = declaredFunctions.filter((name) => (runtime.match(new RegExp(`\\b${name}\\b`, 'g')) || []).length < 2);
const fileInputIds = [...html.matchAll(/<input\b[^>]*type=["']file["'][^>]*>/gi)].map(([tag]) => tag.match(/\bid=["']([^"']+)["']/i)?.[1] || '<missing-id>');
const changeBlock = runtime.match(/document\.addEventListener\(\s*['"]change['"][\s\S]*?\}\s*\)\s*;/)?.[0] || '';
const unwiredFileInputs = fileInputIds.filter((id) => id === '<missing-id>' || !changeBlock.includes(`'${id}'`) && !changeBlock.includes(`"${id}"`));

assert.ok(runtime, 'missing production runtime');
assert.doesNotThrow(() => new vm.Script(runtime, { filename: htmlPath }));
assert.doesNotMatch(html, /<(?:script|link)[^>]+(?:src|href)=["']https?:\/\//i);
assert.doesNotMatch(html, /\bonclick\s*=/i);
assert.deepEqual([...actions].filter((action) => !handlers.has(action)), [], 'unhandled data-action hook');
assert.deepEqual([...refs].filter((id) => !ids.has(id)), [], 'runtime DOM reference does not exist');
assert.deepEqual([...new Set([...html.matchAll(/data-target=["']([^"']+)["']/g)].map((match) => match[1]))].filter((id) => !ids.has(id)), [], 'data-target does not exist');
assert.deepEqual(unreferencedFunctions, [], `unreferenced function declarations: ${unreferencedFunctions.join(', ')}`);
assert.deepEqual(unwiredFileInputs, [], `file inputs missing change handler: ${unwiredFileInputs.join(', ')}`);
assert.match(html, /<\/html>\s*$/i);

console.log(`lint passed: ${ids.size} ids, ${actions.size} static data-actions, ${refs.size} literal DOM references, ${declaredFunctions.length} functions, ${fileInputIds.length} file inputs`);
