import { readXlsx } from './xlsx.js';
import { decodeText, parseCsv, splitHeaderIndex } from './csv.js';
import { readZip } from './zip.js';
import { parseCmbPages } from './cmb.js';
import { parseCcbPages, parseCcbTable } from './ccb.js';
import { parseBocPages } from './boc.js';
import { isXls, readXls } from './xls.js';

function hasPdfHeader(bytes) {
  return (
    bytes.length > 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46
  );
}

export function isZip(bytes) {
  return bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 3 || bytes[2] === 5);
}

function looksLike(table, keyword) {
  for (let i = 0; i < Math.min(table.length, 40); i++) {
    if ((table[i] || []).some((cell) => String(cell || '').includes(keyword))) return true;
  }
  return false;
}

async function parseBankPdf(data, options = {}) {
  // pdf.js 体积很大，只有真的拖进 PDF 时才加载
  const { readPdfPages } = await import('./pdf.js');
  // 带口令的 PDF（如中国银行流水）不传 password 会抛 PasswordException，交给 UI 提示输入
  const pages = await readPdfPages(data, options.password);
  const cmb = parseCmbPages(pages);
  if (cmb.records.length) return { kind: 'cmb', records: cmb.records, meta: cmb.meta };
  const ccb = parseCcbPages(pages);
  if (ccb.records.length) return { kind: 'ccb', records: ccb.records, meta: ccb.meta };
  const boc = parseBocPages(pages);
  if (boc.records.length) return { kind: 'boc', records: boc.records, meta: boc.meta };
  throw new Error('这个 PDF 里没找到可识别的银行流水表格（支持招商银行、建设银行、中国银行导出的明细）');
}

export async function parseFile(name, arrayBuffer, options = {}) {
  const bytes = new Uint8Array(arrayBuffer);
  if (hasPdfHeader(bytes)) return parseBankPdf(bytes, options);

  // 建行导出的活期明细是老式 .xls（OLE2 复合文档），不是 zip 包
  if (isXls(bytes)) {
    const result = parseCcbTable(readXls(arrayBuffer));
    if (!result.records.length) throw new Error('这个 .xls 里没有建设银行活期明细记录');
    return { kind: 'ccb', records: result.records, meta: result.meta };
  }

  if (isZip(bytes)) {
    // 招行导出的压缩包里往往只有一个 PDF；微信账单的 .xlsx 里则有 xl/workbook.xml
    const files = await readZip(arrayBuffer);
    if (!files.has('xl/workbook.xml')) {
      for (const [entryName, data] of files) {
        if (hasPdfHeader(data) || /\.pdf$/i.test(entryName)) return parseBankPdf(data, options);
      }
    }
  }

  const isXlsx = /\.xlsx$/i.test(name) || isZip(bytes);
  const table = isXlsx ? await readXlsx(arrayBuffer) : parseCsv(decodeText(bytes));
  if (splitHeaderIndex(table) < 0) throw new Error('未找到「交易时间」表头，可能不是微信/支付宝账单');
  if (looksLike(table, '微信支付账单明细') || looksLike(table, '微信支付')) return { kind: 'wechat', table };
  if (looksLike(table, '支付宝')) return { kind: 'alipay', table };
  throw new Error('未识别的账单格式：需要微信支付或支付宝导出的账单');
}
