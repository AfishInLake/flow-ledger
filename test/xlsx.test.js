import test from 'node:test';
import assert from 'node:assert/strict';
import { readXlsx, excelSerialToDate, buildXlsx } from '../src/lib/xlsx.js';
import { readZip } from '../src/lib/zip.js';
import { WECHAT_XLSX, loadFile, skipUnless } from './helpers.js';

const buf = () => {
  const { bytes } = loadFile(WECHAT_XLSX);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
};

test('读微信 xlsx：302 行、表头与首行数据正确', { skip: skipUnless(WECHAT_XLSX) }, async () => {
  const rows = await readXlsx(buf());
  assert.equal(rows.length, 302);
  assert.equal(rows[17][0], '交易时间');
  assert.equal(rows[18][1], '商户消费');
  assert.equal(rows[18][4], '支出');
  assert.equal(rows[18][5], '18');
  assert.match(rows[0][0], /微信支付账单明细/);
});

test('Excel 序列号转本地时间', () => {
  const d = excelSerialToDate(46348.77101851852);
  assert.equal(d.getFullYear(), 2026);
  assert.equal(d.getMonth(), 10);
  assert.equal(d.getDate(), 22);
  assert.equal(d.getHours(), 18);
  assert.equal(d.getMinutes(), 30);
});

test('导出文本节点过滤 XML 非法控制字符，保留制表/换行', async () => {
  const bytes = buildXlsx([['备注'], ['客户\x07现场\x1f打车\t已报销\nok']], '账单明细');
  const files = await readZip(bytes.buffer);
  const xml = new TextDecoder('utf-8').decode(files.get('xl/worksheets/sheet1.xml'));
  assert.ok(!/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(xml), '不应写入 XML 非法控制字符');
  assert.ok(xml.includes('客户现场打车\t已报销\nok'));
});