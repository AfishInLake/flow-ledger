// 守住引用写法：跨目录只用 @/ 别名，别再出现 ../../ 这种数层数的路径。
// 挪文件时少写一个 .. 是运行时才炸的错误，放一条测试把它摁在提交前。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC = path.join(ROOT, 'src');

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(js|vue)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const IMPORT_RE = /(?:from\s+|import\s*\(\s*|^import\s+)(['"])([^'"]+)\1/gm;

function collect() {
  const specs = [];
  for (const file of walk(SRC)) {
    const text = fs.readFileSync(file, 'utf8');
    for (const match of text.matchAll(IMPORT_RE)) {
      specs.push({ file: path.relative(ROOT, file), spec: match[2] });
    }
  }
  return specs;
}

const specs = collect();

test('src 里没有 ../ 开头的引用', () => {
  const offenders = specs
    .filter(({ spec }) => spec.startsWith('../'))
    .map(({ file, spec }) => `${file} -> ${spec}`);
  assert.deepEqual(offenders, [], `跨目录请改用 @/ 别名：\n${offenders.join('\n')}`);
});

test('每个 @/ 引用都能落到真实文件', () => {
  const broken = specs
    .filter(({ spec }) => spec.startsWith('@/'))
    .filter(({ spec }) => !fs.existsSync(path.join(SRC, spec.slice(2))))
    .map(({ file, spec }) => `${file} -> ${spec}`);
  assert.deepEqual(broken, [], `别名指向的文件不存在：\n${broken.join('\n')}`);
});

test('别名在 vite 配置和测试加载器里指向同一目录', async () => {
  const viteConfig = fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf8');
  assert.match(viteConfig, /'@':\s*fileURLToPath\(new URL\('\.\/src'/);
  const loader = fs.readFileSync(path.join(ROOT, 'test/alias-loader.mjs'), 'utf8');
  assert.match(loader, /new URL\('\.\.\/src\/'/);
});