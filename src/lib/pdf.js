import { getDocument } from 'pdfjs-dist/legacy/build/pdf.min.mjs';
// 把 worker 代码一起打进单文件；加载后 pdf.js 会直接在主线程用 Fake Worker。
// file:// 下 Blob/module worker 会被浏览器按跨域拦掉，走主线程最稳。
import 'pdfjs-dist/legacy/build/pdf.worker.min.mjs';

export function isPdf(bytes) {
  return (
    bytes.length > 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46
  );
}

// 把每页文本按 y 聚成行、按 x 排好，列位置交给 cmb.js 判断
// data 可以是 ArrayBuffer，也可以是 .zip 里解出来的 Uint8Array 视图
// password 用于带打开口令的 PDF（如中国银行导出的流水）
export async function readPdfPages(data, password) {
  // pdf.js 会把 data 转移给 worker。复制一份再传，调用方的 buffer 在口令重试时还能用
  const bytes = data instanceof Uint8Array ? new Uint8Array(data) : new Uint8Array(data.slice(0));
  const params = { data: bytes, isEvalSupported: false };
  if (password) params.password = password;
  const doc = await getDocument(params).promise;
  const pages = [];
  try {
    for (let pageNo = 1; pageNo <= doc.numPages; pageNo++) {
      const page = await doc.getPage(pageNo);
      const content = await page.getTextContent();
      const rows = [];
      for (const item of content.items) {
        const text = (item.str || '').trim();
        if (!text) continue;
        const y = item.transform[5];
        let row = rows.find((candidate) => Math.abs(candidate.y - y) <= 2);
        if (!row) {
          row = { y, cells: [] };
          rows.push(row);
        }
        row.cells.push({ x: item.transform[4], text });
      }
      rows.sort((a, b) => b.y - a.y);
      for (const row of rows) row.cells.sort((a, b) => a.x - b.x);
      pages.push({ rows });
      page.cleanup();
    }
  } finally {
    await doc.destroy();
  }
  return pages;
}