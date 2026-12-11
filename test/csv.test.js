import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeText, parseCsv, cleanCell, splitHeaderIndex } from '../src/lib/csv.js';
import { ALIPAY_CSV, loadFile, skipUnless } from './helpers.js';

const text = () => decodeText(loadFile(ALIPAY_CSV).bytes);

const needsSample = { skip: skipUnless(ALIPAY_CSV) };

test('GBK 编码被正确识别', needsSample, () => {
  assert.match(text(), /支付宝/);
  assert.match(text(), /共282笔记录/);
});

test('解析出 282 条明细与标准表头', needsSample, () => {
  const rows = parseCsv(text());
  const h = splitHeaderIndex(rows);
  assert.equal(h, 23);
  assert.deepEqual(rows[h].slice(0, 6), ['交易时间', '交易分类', '交易对方', '对方账号', '商品说明', '收/支']);
  const data = rows.slice(h + 1).filter((r) => cleanCell(r[0] || ''));
  assert.equal(data.length, 282);
  assert.equal(cleanCell(data[0][5]).replace(/\s/g, ''), '支出');
  assert.equal(cleanCell('支 出').replace(/\s/g, ''), '支出');
});