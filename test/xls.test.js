import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readXls, parseWorkbookStream } from '../src/lib/xls.js';
import { CCB_XLS, CCB_PDF, loadFile } from './helpers.js';

const toBuf = (bytes) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
const hasRealXls = existsSync(CCB_XLS);

test('读取真实建行 xls：表头、首末行与行数', { skip: !hasRealXls }, () => {
  const { bytes } = loadFile(CCB_XLS);
  const rows = readXls(toBuf(bytes));

  assert.equal(rows.length, 369);
  assert.match(String(rows[0][4]), /中国建设银行个人活期账户全部交\s*易明细|中国建设银行个人活期账户全部交易明细/);
  assert.equal(rows[3][0], '序号');
  assert.equal(rows[3][4], '交易日期');
  assert.equal(rows[3][8], '对方账号与户名');
  assert.equal(rows[4][0], '1');
  assert.equal(rows[4][4], '20251221');
  assert.equal(rows[4][5], '0.26');
  assert.equal(rows[4][6], '408.91');
  assert.equal(rows[368][0], '365');
  assert.equal(rows[368][5], '-22.79');
});

test('带千分位的金额原样读出', { skip: !hasRealXls }, () => {
  const { bytes } = loadFile(CCB_XLS);
  const rows = readXls(toBuf(bytes));
  const row = rows.find((item) => item[0] === '358');
  assert.ok(row, '应能读到序号 358');
  assert.equal(row[5], '-2,050.00');
  assert.equal(row[6], '8,105.63');
});

test('不是 OLE2 复合文档时给出明确错误', () => {
  assert.throws(() => readXls(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]).buffer), /不是有效的 \.xls/);
});

// 构造一段最小 BIFF8 流：不同导出渠道可能把金额/日期写成 NUMBER 或 RK
const u16b = (value) => {
  const bytes = new Uint8Array(2);
  new DataView(bytes.buffer).setUint16(0, value, true);
  return bytes;
};
const u32b = (value) => {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value >>> 0, true);
  return bytes;
};
const f64b = (value) => {
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setFloat64(0, value, true);
  return bytes;
};
const joinBytes = (chunks) => {
  const out = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
};
const record = (type, ...payload) => {
  const body = joinBytes(payload);
  return joinBytes([u16b(type), u16b(body.length), body]);
};
const rkInt = (value) => ((value << 2) | 0x02) >>> 0;
const rk100 = (value) => ((Math.round(value * 100) << 2) | 0x03) >>> 0;

function biffStream() {
  const text = 'SST文本';
  const chars = new Uint8Array(text.length * 2);
  for (let i = 0; i < text.length; i++) new DataView(chars.buffer).setUint16(i * 2, text.charCodeAt(i), true);
  const globals = (offset) =>
    joinBytes([
      record(0x0809, new Uint8Array(8)),
      record(0x0085, u32b(offset), u16b(0), new Uint8Array([1, 0x01]), u16b('S'.charCodeAt(0))),
      record(0x00fc, u32b(1), u32b(1), u16b(text.length), new Uint8Array([0x01]), chars),
      record(0x000a),
    ]);
  const sheet = joinBytes([
    record(0x0809, new Uint8Array(8)),
    record(0x00fd, u16b(0), u16b(0), u16b(0), u32b(0)),
    record(0x0203, u16b(0), u16b(1), u16b(0), f64b(123.45)),
    record(0x027e, u16b(1), u16b(0), u16b(0), u32b(rkInt(-42))),
    record(0x00bd, u16b(1), u16b(1), u16b(0), u32b(rk100(150.5)), u16b(0), u32b(rk100(2.5)), u16b(2)),
    record(0x000a),
  ]);
  const head = globals(0);
  return joinBytes([globals(head.length), sheet]);
}

test('数字与 RK 单元格也能读出', () => {
  const rows = parseWorkbookStream(biffStream());
  assert.equal(rows[0][0], 'SST文本');
  assert.equal(rows[0][1], 123.45);
  assert.equal(rows[1][0], -42);
  assert.equal(rows[1][1], 150.5);
  assert.equal(rows[1][2], 2.5);
});

test('PDF 样本存在（供 ccb 集成用例使用）', { skip: !existsSync(CCB_PDF) }, () => {
  assert.ok(existsSync(CCB_PDF));
});