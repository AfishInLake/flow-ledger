import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { buildXlsx } from '../src/lib/xlsx.js';
import { readZip } from '../src/lib/zip.js';
import { exportRows } from '../src/lib/stats.js';
import { csvCell } from '../src/composables/useExport.js';

// openpyxl 不是项目依赖：本机装了就拿它当第三方校验收，CI 上没有就跳过
const NO_OPENPYXL = (() => {
  try {
    execFileSync('python3', ['-c', 'import openpyxl'], { stdio: 'ignore' });
    return false;
  } catch {
    return '本机没有 python3 + openpyxl，跳过 Excel 兼容性校验';
  }
})();

test('导出的 xlsx 用 zip 解开后结构正确', async () => {
  const rows = [
    ['时间', '金额'],
    ['2026-11-22 18:30:16', 18.5],
  ];
  const bytes = buildXlsx(rows, '账单明细');
  const files = await readZip(bytes.buffer);
  assert.ok(files.has('[Content_Types].xml'));
  assert.ok(files.has('xl/worksheets/sheet1.xml'));
});

test('导出的 xlsx 可被 openpyxl 读取', { skip: NO_OPENPYXL }, () => {
  const rows = [
    ['时间', '金额'],
    ['2026-11-22 18:30:16', 18.5],
  ];
  const bytes = buildXlsx(rows, '账单明细');

  const dir = mkdtempSync(join(tmpdir(), 'bill-'));
  const file = join(dir, 'out.xlsx');
  writeFileSync(file, bytes);
  const out = execFileSync(
    'python3',
    [
      '-c',
      `
import openpyxl, sys
wb = openpyxl.load_workbook(sys.argv[1])
ws = wb.active
print(ws['A1'].value, ws['B2'].value, ws.title)
`,
      file,
    ],
    { encoding: 'utf8' },
  );
  assert.match(out.trim(), /^时间 18.5 账单明细$/);
});

test('导出包含标签、备注、是否计入个人支出', () => {
  const records = [{
    id: '1', source: 'wechat', time: new Date('2026-11-01T10:00:00'),
    direction: 'expense', amount: 20, category: '餐饮', counterparty: '店', item: '面',
    method: '零钱', status: '支付成功', isRefund: false, voided: false, raw: {},
    tags: ['公司垫付'], note: '客户现场', excludedFromSpend: true,
  }];
  const { header, rows } = exportRows(records);
  assert.equal(header.at(-1), '是否计入个人支出');
  assert.equal(rows[0].at(-1), '否');
  assert.equal(rows[0].at(-2), '客户现场');
  assert.equal(rows[0].at(-3), '公司垫付');
});

test('导出列顺序保持原样，只追三列；多标签用斜杠连接、缺省为空', () => {
  const rec = (overrides = {}) => ({
    id: '1', source: 'wechat', time: new Date('2026-11-01T10:00:00'),
    direction: 'expense', amount: 20, category: '餐饮', counterparty: '店', item: '面',
    method: '零钱', status: '支付成功', isRefund: false, voided: false, raw: {},
    ...overrides,
  });
  const { header, rows } = exportRows([
    rec({ tags: ['公司垫付', '房租'], note: '客户现场' }),
    rec({ id: '2' }),
  ]);
  assert.deepEqual(header.slice(0, 11), ['时间', '来源', '收/支', '金额', '分类', '小类', '交易对方', '商品说明', '支付方式', '状态', '单号']);
  assert.equal(header.length, 14);
  assert.equal(rows[0][11], '公司垫付/房租');
  assert.equal(rows[0][12], '客户现场');
  assert.equal(rows[0][13], '是');
  assert.equal(rows[1][11], '');
  assert.equal(rows[1][12], '');
  assert.equal(rows[1][13], '是');
});

test('CSV 单元格给公式前缀加单引号，数字不受影响', () => {
  assert.equal(csvCell('=1+1'), "'=1+1");
  assert.equal(csvCell('+8613800000000'), "'+8613800000000");
  assert.equal(csvCell('-CMD'), "'-CMD");
  assert.equal(csvCell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(csvCell('\t名字'), "'\t名字");
  assert.equal(csvCell('\r名字'), `"'\r名字"`);
  assert.equal(csvCell('客户现场'), '客户现场');
  assert.equal(csvCell(-20), '-20');
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('说"好"'), '"说""好"""');
});