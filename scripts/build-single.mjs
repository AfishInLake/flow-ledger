// 把 dist/ 里的 JS 与 CSS 内联进一个 HTML 文件，产出可以双击打开的「流水账本.html」。
// 构建完会自检：产物里不允许出现任何指向外部文件的 src/href。
import { readFile, writeFile, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// 脚本在 scripts/ 下，仓库根目录是上一层
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = join(root, 'dist');
const outFile = join(root, '流水账本.html');

const toDiskPath = (url) => join(distDir, url.replace(/^\.?\//, '').split('?')[0]);

async function main() {
  let html;
  try {
    html = await readFile(join(distDir, 'index.html'), 'utf8');
  } catch {
    console.error('[build-single] 找不到 dist/index.html，请先执行 vite build');
    process.exit(1);
  }

  // 1) 内联样式
  const cssHrefs = [...html.matchAll(/<link[^>]+rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g)].map((m) => m[1]);
  let css = '';
  for (const href of cssHrefs) {
    css += await readFile(toDiskPath(href), 'utf8');
  }
  html = html.replace(/<link[^>]+rel="stylesheet"[^>]*>/g, '');

  // 2) 内联脚本
  const scripts = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"[^>]*><\/script>/g)].map((m) => m[1]);
  if (!scripts.length) {
    console.error('[build-single] 产物里没有找到脚本，构建可能失败了');
    process.exit(1);
  }
  let js = '';
  for (const src of scripts) {
    js += await readFile(toDiskPath(src), 'utf8');
  }
  html = html.replace(/<script[^>]*\ssrc="[^"]+"[^>]*><\/script>/g, '');

  // 3) 清掉预加载 / 图标等仍在指外部文件的 link
  html = html.replace(/<link[^>]+rel="(modulepreload|preload)"[^>]*>/g, '');

  const safeJs = js.replace(/<\/script/gi, '<\\/script');
  // 注意：replace 的第二个参数若是字符串，压缩代码里的 $` / $$ 会被当成替换模式，
  // 必须用函数形式原样返回，否则产出的 HTML 会被写坏。
  html = html.replace('</head>', () => `<style>\n${css}\n</style>\n</head>`);
  html = html.replace('</body>', () => `<script>\n${safeJs}\n</script>\n</body>`);

  if (!html.includes(safeJs)) {
    console.error('[build-single] 脚本内联失败，产物不完整');
    process.exit(1);
  }

  // 4) 自检：不能有任何外部引用
  const refs = [...html.matchAll(/(?:src|href)="([^"]*)"/g)]
    .map((m) => m[1])
    .filter((url) => url && !/^(data:|#|https?:)/i.test(url));
  const importRefs = [...html.matchAll(/<link[^>]+@import[^>]*>/g)];
  if (refs.length || importRefs.length) {
    console.error('[build-single] 产物仍引用外部文件，无法离线打开：', refs.slice(0, 5).join(', '));
    process.exit(1);
  }
  if (/<script[^>]+type="module"[^>]*\ssrc=/.test(html)) {
    console.error('[build-single] 产物仍含外部 ES 模块脚本');
    process.exit(1);
  }

  await writeFile(outFile, html, 'utf8');
  const { size } = await stat(outFile);
  const kb = (size / 1024).toFixed(0);
  console.log(`[build-single] 已生成 ${outFile}（${kb} KB，无外部依赖，可双击打开）`);
}

main().catch((err) => {
  console.error('[build-single] 失败：', err);
  process.exit(1);
});