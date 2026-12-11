import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFile } from '../src/lib/detect.js';
import { normalizeTable, mergeRecords } from '../src/lib/normalize.js';
import { linkRefunds } from '../src/lib/refunds.js';
import {
  computeTotals,
  monthlyRows,
  dailyRows,
  dailyCategoryRows,
  categoryRows,
  weekdayRows,
  amountBucketRows,
  hourRows,
  methodRows,
} from '../src/lib/stats.js';
import { ALIPAY_CSV, CMB_PDF, WECHAT_XLSX, loadFile, round2, skipUnless } from './helpers.js';

const needsSamples = { skip: skipUnless(WECHAT_XLSX, ALIPAY_CSV, CMB_PDF) };

const toBuf = (bytes) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
let cache;

async function loadAll() {
  if (cache) return cache;
  const w = loadFile(WECHAT_XLSX);
  const a = loadFile(ALIPAY_CSV);
  const c = loadFile(CMB_PDF);
  const wx = await parseFile(w.name, toBuf(w.bytes)).then((r) => normalizeTable(r.kind, r.table));
  const al = await parseFile(a.name, toBuf(a.bytes)).then((r) => normalizeTable(r.kind, r.table));
  const bank = await parseFile(c.name, toBuf(c.bytes));
  const wallet = linkRefunds(mergeRecords([wx, al]).records);
  const bankRecords = linkRefunds(bank.records);
  cache = { wallet, bank: bankRecords };
  return cache;
}

const sum = (rows, key) => round2(rows.reduce((total, row) => total + row[key], 0));

test('钱包：每种口径下 KPI 等于月表、日表、分类、星期、金额档、时段、支付方式合计', needsSamples, async () => {
  const { wallet } = await loadAll();
  for (const transfers of ['none', 'income', 'all']) {
    for (const refundsOffset of [true, false]) {
      const scope = { transfers, refundsOffset };
      const totals = computeTotals(wallet, scope);
      const label = `transfers=${transfers}, refundsOffset=${refundsOffset}`;

      assert.equal(round2(totals.balance), round2(totals.income - totals.expense), label);
      assert.equal(sum(monthlyRows(wallet, scope), 'expense'), totals.expense, `${label} 月表`);
      assert.equal(sum(dailyRows(wallet, scope), 'expense'), totals.expense, `${label} 日表`);
      assert.equal(sum(dailyCategoryRows(wallet, scope), 'total'), totals.expense, `${label} 每日分类`);
      assert.equal(sum(categoryRows(wallet, scope), 'amount'), totals.expense, `${label} 分类`);
      assert.equal(sum(weekdayRows(wallet, scope), 'amount'), totals.expense, `${label} 星期`);
      assert.equal(sum(amountBucketRows(wallet, scope), 'amount'), totals.expense, `${label} 金额档`);
      assert.equal(sum(hourRows(wallet, scope), 'amount'), totals.expense, `${label} 时段`);
      assert.equal(sum(methodRows(wallet, scope), 'amount'), totals.expense, `${label} 支付方式`);
      assert.equal(round2(totals.refundMatched + totals.refundUnmatched), totals.refund, `${label} 退款拆分`);
    }
  }
});

test('银行：KPI 与各聚合一致，现金净流等于全部收支差', needsSamples, async () => {
  const { bank } = await loadAll();
  const scope = { transfers: 'none', refundsOffset: true };
  const totals = computeTotals(bank, scope);

  assert.equal(sum(monthlyRows(bank, scope), 'expense'), totals.expense);
  assert.equal(sum(dailyRows(bank, scope), 'expense'), totals.expense);
  assert.equal(sum(dailyCategoryRows(bank, scope), 'total'), totals.expense);
  assert.equal(sum(categoryRows(bank, scope), 'amount'), totals.expense);

  const cash = totals.cashFlow;
  assert.equal(round2(cash.balance), round2(cash.income - cash.expense));
  assert.equal(round2(cash.balance), -9511.62);
});

test('关闭退款冲减不会让退款金额凭空消失', needsSamples, async () => {
  const { wallet } = await loadAll();
  const on = computeTotals(wallet, { transfers: 'none', refundsOffset: true });
  const off = computeTotals(wallet, { transfers: 'none', refundsOffset: false });
  assert.equal(off.refund, on.refund);
  assert.equal(round2(off.balance), round2(on.balance));
  assert.equal(round2(off.expense - on.expense), round2(off.income - on.income));
});