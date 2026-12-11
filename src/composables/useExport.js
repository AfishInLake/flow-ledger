import { exportRows } from '../lib/stats.js';
import { buildXlsx } from '../lib/xlsx.js';
import { fmtDateKey } from '../utils/format.js';

function fileBase(rows) {
  if (!rows.length) return '账单明细';
  const times = rows.map((row) => row.time.getTime());
  return `账单明细_${fmtDateKey(new Date(Math.min(...times)))}-${fmtDateKey(new Date(Math.max(...times)))}`;
}

function save(name, blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// CSV 公式注入防护：表格软件会执行以 = + - @ 或制表符/回车开头的单元格，
// 用户填的对方/商品/备注都要先加单引号。数字列保持原样，避免把 -20 写成 '-20。
const FORMULA_PREFIX = /^[=+\-@\t\r]/;

export function csvCell(value) {
  let text = String(value ?? '');
  if (typeof value === 'string' && FORMULA_PREFIX.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function useExport() {
  function downloadCsv(rows) {
    if (!rows.length) return;
    const { header, rows: data } = exportRows(rows);
    const text = '\uFEFF' + [header, ...data].map((row) => row.map(csvCell).join(',')).join('\r\n');
    save(`${fileBase(rows)}.csv`, new Blob([text], { type: 'text/csv;charset=utf-8' }));
  }

  function downloadXlsx(rows) {
    if (!rows.length) return;
    const { header, rows: data } = exportRows(rows);
    const bytes = buildXlsx([header, ...data], '账单明细');
    save(
      `${fileBase(rows)}.xlsx`,
      new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    );
  }

  return { downloadCsv, downloadXlsx };
}