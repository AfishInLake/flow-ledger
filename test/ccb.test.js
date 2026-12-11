import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { parseCcbPages, parseCcbTable } from '../src/lib/ccb.js';
import { parseFile } from '../src/lib/detect.js';
import { auditBankBalance, reconcileGroups } from '../src/utils/reconcile.js';
import { CCB_XLS, CCB_PDF, loadFile } from './helpers.js';

// 表头锚点和数据列起点在建行 PDF 里差 14~31pt，故意用不同 x 验证按列归并
const HX = { seq: 31.9, summary: 70, date: 110, amount: 170, balance: 247.7, memo: 342.9, account: 472.7 };
const X = { seq: 33.8, summary: 56.1, date: 109.9, amount: 156.1, balance: 229.9, memo: 311.5, account: 445.3 };

const toBuf = (bytes) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);

function page(rows) {
  return { rows: [...rows].sort((a, b) => b.y - a.y) };
}

function line(y, values, xs = HX) {
  return { y, cells: Object.entries(values).map(([key, text]) => ({ x: xs[key], text: String(text) })) };
}

function header(y = 728.1) {
  return line(y, {
    seq: '序号',
    summary: '摘要',
    date: '交易日期',
    amount: '交易金额',
    balance: '账户余额',
    memo: '交易地点/附言',
    account: '对方账号与户名',
  });
}

function cover(extra = {}) {
  return [
    line(805.7, { summary: '中国建设银行个人活期账户全部交易明细' }),
    {
      y: 784.5,
      cells: [
        { x: 31.8, text: '卡号/账号:6217001234567890123' },
        { x: 167.2, text: '客户名称:王小明' },
        { x: 314.9, text: '币别:人民币元' },
        { x: 377.1, text: '钞汇:钞' },
        { x: 414.1, text: '起止日期:20251210-20261210' },
      ],
    },
    {
      y: 750.6,
      cells: [
        { x: 31.0, text: `当前时间段收支金额合计：人民币元； 总支出：${extra.expense || '26,413.23'}` },
        { x: 421.8, text: `总 收入：${extra.income || '33,879.12'}` },
      ],
    },
    header(),
  ];
}

function dataRow(y, values) {
  return line(y, values, X);
}

test('解析建行 PDF 列并带上账户信息', () => {
  const pages = [
    page([
      ...cover(),
      dataRow(704.2, { seq: '1', summary: '利息存入', date: '20251221', amount: '0.26', balance: '408.91' }),
      line(688.7, { memo: '支付宝-支付宝-消费-上海联信信息科' }, X),
      dataRow(684.2, {
        seq: '2',
        summary: '消费',
        date: '20260105',
        amount: '-54.10',
        balance: '354.81',
        account: '4******9202/***公司',
      }),
      line(680.7, { memo: '技有限公司' }, X),
    ]),
  ];
  const { records, meta } = parseCcbPages(pages);

  assert.equal(records.length, 2);
  assert.equal(meta.sourceLabel, '建设银行');
  assert.equal(meta.account, '6217001234567890123');
  assert.equal(meta.holder, '王小明');
  assert.equal(meta.periodStart, '2025-12-10');
  assert.equal(meta.periodEnd, '2026-12-10');
  assert.equal(meta.declared.expense, 26413.23);
  assert.equal(meta.declared.income, 33879.12);

  const spend = records.find((rec) => rec.amount === 54.1);
  assert.equal(spend.source, 'ccb');
  assert.equal(spend.direction, 'expense');
  assert.equal(spend.counterparty, '上海联信信息科技有限公司');
  assert.equal(spend.item, '消费');
  assert.equal(spend.method, '储蓄卡(0123)');
  assert.equal(spend.timeKnown, false);
  assert.equal(spend.id, '2026-01-05|-54.10|354.81');

  const interest = records.find((rec) => rec.amount === 0.26);
  assert.equal(interest.direction, 'income');
  assert.equal(interest.category, '其他');
});

test('收入、退款、本人提现与工资分别归类', () => {
  const pages = [
    page([
      ...cover(),
      dataRow(704.2, {
        seq: '1',
        summary: '汇兑',
        date: '20260815',
        amount: '2,324.14',
        balance: '6,082.45',
        memo: '2026年7月工资',
        account: '03006370000/ 上海康宁护理站有限公司',
      }),
      dataRow(684.2, {
        seq: '2',
        summary: '消费退货',
        date: '20260903',
        amount: '53.84',
        balance: '6,136.29',
        memo: '支付宝-陕西恒光光电科技有限公司',
        account: 'Z******0010/***公司',
      }),
      dataRow(664.2, {
        seq: '3',
        summary: '银联入账',
        date: '20260612',
        amount: '3,000.00',
        balance: '3,000.16',
        memo: '微信零钱提现 微信零钱提现',
        account: '11724360000/王小明',
      }),
      dataRow(644.2, {
        seq: '4',
        summary: '消费',
        date: '20260910',
        amount: '-16.00',
        balance: '5,990.29',
        memo: '财付通-微信支付-瑞幸咖啡',
        account: '4******9202/***店',
      }),
      dataRow(624.2, {
        seq: '5',
        summary: '消费',
        date: '20260831',
        amount: '-14.00',
        balance: '4,650.55',
        memo: '财付通-微信支付-好味面馆上海一分店',
        account: '4******9202/***路店',
      }),
    ]),
  ];
  const { records } = parseCcbPages(pages);

  const salary = records.find((rec) => rec.amount === 2324.14);
  assert.equal(salary.direction, 'income');
  assert.equal(salary.category, '其他');
  assert.equal(salary.counterparty, '上海康宁护理站有限公司');

  const refund = records.find((rec) => rec.isRefund);
  assert.equal(refund.amount, 53.84);
  assert.equal(refund.category, '退款');
  assert.equal(refund.direction, 'income');
  assert.equal(refund.counterparty, '陕西恒光光电科技有限公司');

  const withdraw = records.find((rec) => rec.amount === 3000);
  assert.equal(withdraw.counterparty, '王小明');
  assert.equal(withdraw.category, '资金流转');
  assert.equal(withdraw.direction, 'income');

  const coffee = records.find((rec) => rec.amount === 16);
  assert.equal(coffee.counterparty, '瑞幸咖啡');
  assert.equal(coffee.category, '餐饮饮食');

  const store = records.find((rec) => rec.amount === 14);
  assert.equal(store.counterparty, '好味面馆上海一分店');
});

test('跨页重复表头与页脚噪声不串进记录', () => {
  const pages = [
    page([
      ...cover(),
      dataRow(704.2, { seq: '1', summary: '消费', date: '20261209', amount: '-14.70', balance: '7,972.63' }),
      line(106.0, { seq: '生成时间：2026-12-10 21:05:14' }, X),
      line(87.2, { seq: '温馨提示：以上明细为查询周期内全量明细' }, X),
      line(65.7, { balance: '- 第1页/共2页 -' }, X),
    ]),
    page([
      ...cover(),
      dataRow(704.2, { seq: '2', summary: '消费', date: '20261210', amount: '-22.79', balance: '7,874.54' }),
    ]),
  ];
  const { records } = parseCcbPages(pages);

  assert.equal(records.length, 2);
  assert.deepEqual(records.map((rec) => rec.amount), [22.79, 14.7]);
  assert.equal(records[0].raw.balance, 7874.54);
  for (const rec of records) {
    assert.ok(!rec.item.includes('温馨提示'), rec.item);
    assert.ok(!rec.raw.summary.includes('生成时间'), rec.raw.summary);
  }
});

test('真实建行 PDF：365 笔，合计与余额都对得上', { skip: !existsSync(CCB_PDF) }, async () => {
  const file = loadFile(CCB_PDF);
  const parsed = await parseFile(file.name, toBuf(file.bytes));

  assert.equal(parsed.kind, 'ccb');
  assert.equal(parsed.records.length, 365);
  const income = parsed.records.filter((r) => r.direction === 'income').reduce((s, r) => s + r.amount, 0);
  const expense = parsed.records.filter((r) => r.direction === 'expense').reduce((s, r) => s + r.amount, 0);
  assert.equal(Math.round(income * 100) / 100, 33879.12);
  assert.equal(Math.round(expense * 100) / 100, 26413.23);

  const audit = auditBankBalance(parsed.records);
  assert.equal(audit.ok, true);
  assert.equal(audit.checked, 364);
  assert.equal(audit.startBalance, 408.91);
  assert.equal(audit.endBalance, 7874.54);
  assert.equal(parsed.records.filter((r) => r.isRefund).length, 6);
});

test('真实建行 xls 与 PDF 解析出同一批记录', { skip: !existsSync(CCB_XLS) || !existsSync(CCB_PDF) }, async () => {
  const fromXls = await parseFile('hqmx.xls', toBuf(loadFile(CCB_XLS).bytes));
  const fromPdf = await parseFile('hqmx.pdf', toBuf(loadFile(CCB_PDF).bytes));

  assert.equal(fromXls.kind, 'ccb');
  assert.equal(fromXls.records.length, 365);
  const ids = (parsed) => parsed.records.map((rec) => rec.id).sort();
  assert.deepEqual(ids(fromXls), ids(fromPdf));
  const counterparty = (parsed) => parsed.records.map((rec) => rec.counterparty).sort();
  assert.deepEqual(counterparty(fromXls), counterparty(fromPdf));
});

test('数字单元格形式的日期和金额也能读', () => {
  const rows = [
    ['卡号/账号:6217001234567890123', '客户名称:王小明', '起止日期:20251210-20261210'],
    ['序号', '摘要', '币别', '钞汇', '交易日期', '交易金额', '账户余额', '交易地点/附言', '对方账号与户名'],
    [1, '消费', '人民币元', '钞', 20260105, -54.1, 354.81, '财付通-微信支付-瑞幸咖啡', '4******9202/***店'],
  ];
  const { records, meta } = parseCcbTable(rows);

  assert.equal(records.length, 1);
  assert.equal(records[0].id, '2026-01-05|-54.10|354.81');
  assert.equal(records[0].counterparty, '瑞幸咖啡');
  assert.equal(records[0].time.getFullYear(), 2026);
  assert.equal(records[0].time.getMonth(), 0);
  assert.equal(records[0].time.getDate(), 5);
  assert.equal(meta.account, '6217001234567890123');
});

test('表格不是建行明细时给出明确错误', () => {
  const rows = [['微信支付账单明细'], ['交易时间', '交易类型'], ['2026-01-01', '商户消费']];
  assert.throws(() => parseCcbTable(rows), /建设银行/);
});

test('对账页：建行按银行卡做余额连续性校验', { skip: !existsSync(CCB_PDF) }, async () => {
  const file = loadFile(CCB_PDF);
  const parsed = await parseFile(file.name, toBuf(file.bytes));
  const { ok, items } = reconcileGroups([
    { kind: 'ccb', fileName: file.name, records: parsed.records, meta: parsed.meta },
  ]);

  assert.equal(ok, true);
  assert.equal(items.length, 1);
  assert.match(items[0].text, /建设银行 365 笔，余额连续/);
});