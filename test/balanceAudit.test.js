import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFile } from '../src/lib/detect.js';
import { auditBankBalance, auditBankAccounts } from '../src/utils/reconcile.js';
import { CMB_PDF, loadFile, skipUnless } from './helpers.js';

const toBuf = (bytes) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);

test('真实招行流水：相邻余额连续，期初 + 流水 = 期末', { skip: skipUnless(CMB_PDF) }, async () => {
  const file = loadFile(CMB_PDF);
  const parsed = await parseFile(file.name, toBuf(file.bytes));
  const audit = auditBankBalance(parsed.records);

  assert.equal(audit.ok, true);
  assert.equal(audit.checked, 193);
  assert.equal(audit.breaks.length, 0);
  assert.equal(audit.startBalance, 9773.61);
  assert.equal(audit.endBalance, 267.49);
  assert.equal(audit.expectedEnd, 267.49);
  assert.equal(audit.difference, 0);
});

test('余额断点会被定位出来', () => {
  const rows = [
    { source: 'cmb', time: new Date('2026-01-01T12:00:00'), direction: 'expense', amount: 10, raw: { balance: 100, seq: 1 } },
    { source: 'cmb', time: new Date('2026-01-02T12:00:00'), direction: 'expense', amount: 20, raw: { balance: 60, seq: 2 } },
  ];
  const audit = auditBankBalance(rows);
  assert.equal(audit.ok, false);
  assert.equal(audit.checked, 1);
  assert.equal(audit.breaks.length, 1);
  assert.equal(audit.breaks[0].expected, 80);
  assert.equal(audit.breaks[0].actual, 60);
});

test('多家银行各算各的余额，不会串成一条假链', () => {
  const rows = [
    { source: 'ccb', time: new Date('2026-01-01T12:00:00'), direction: 'expense', amount: 10, raw: { balance: 90, seq: 1 } },
    { source: 'boc', time: new Date('2026-01-02T12:00:00'), direction: 'income', amount: 5, raw: { balance: 105, seq: 2 } },
    { source: 'ccb', time: new Date('2026-01-03T12:00:00'), direction: 'income', amount: 1, raw: { balance: 91, seq: 3 } },
    { source: 'boc', time: new Date('2026-01-04T12:00:00'), direction: 'expense', amount: 2, raw: { balance: 103, seq: 4 } },
  ];

  // 混在一起算必然全是断点：上一笔是另一张卡的余额
  assert.equal(auditBankBalance(rows).ok, false);

  const audits = auditBankAccounts(rows);
  assert.deepEqual(
    audits.map((item) => [item.source, item.label, item.audit.ok, item.audit.checked, item.audit.breaks.length]),
    [
      ['ccb', '建设银行', true, 1, 0],
      ['boc', '中国银行', true, 1, 0],
    ],
  );
});