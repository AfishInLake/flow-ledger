import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { parseBocPages } from '../src/lib/boc.js';
import { parseFile } from '../src/lib/detect.js';
import { auditBankBalance, reconcileGroups } from '../src/utils/reconcile.js';
import { BOC_PDF, BOC_PDF_PASSWORD, loadFile } from './helpers.js';

// 中国银行 PDF 的表头锚点与数据列起点不同；金额/余额右对齐，起点随数字宽度浮动
const HX = {
  date: 46,
  time: 108.5,
  currency: 173.5,
  amount: 232.5,
  balance: 296.5,
  item: 347.5,
  channel: 410,
  branch: 463,
  memo: 545.5,
  name: 606,
  account: 671.8,
  bank: 756,
};
const X = {
  date: 46.5,
  time: 112.5,
  currency: 172,
  amount: 251.5,
  balance: 321,
  item: 344.5,
  channel: 405,
  branch: 447.8,
  memo: 521.3,
  name: 595.3,
  account: 674.8,
  bank: 745.3,
};

const toBuf = (bytes) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
const raw = (y, cells) => ({ y, cells: cells.map(([x, text]) => ({ x, text: String(text) })) });
const line = (y, values, xs = HX) => ({
  y,
  cells: Object.entries(values).map(([key, text]) => ({ x: xs[key], text: String(text) })),
});
const page = (rows) => ({ rows: [...rows].sort((a, b) => b.y - a.y) });

function header(y = 454.5) {
  return line(y, {
    date: '记账日期',
    time: '记账时间',
    currency: '币别',
    amount: '金额',
    balance: '余额',
    item: '交易名称',
    channel: '渠道',
    branch: '网点名称',
    memo: '附言',
    name: '对方账户名',
    account: ' 对方卡号/账号',
    bank: '对方开户行',
  });
}

function cover(extra = {}) {
  return [
    raw(543.4, [[283.5, '中国银行交易流水明细清单']]),
    raw(508.5, [
      [32, '交易区间： 2025-12-11'],
      [134, '至 2026-12-10'],
      [204, '客户姓名： 王小明'],
      [573, '页数:'],
      [607.3, '1'],
      [618.8, '/ 8'],
    ]),
    raw(492.5, [
      [32, '借记卡号： 6216638100001234567'],
      [204, '借方发生数：'],
      [266, extra.expense || '8.00'],
      [366, `贷方发生数： ${extra.income || '0.06'}`],
      [573, '行数:'],
      [605, '3'],
    ]),
    raw(475.5, [
      [32, '账号： 140515920000'],
      [204, '按收支筛选：'],
      [266, '全部'],
      [366, '按币种筛选 ： 全部'],
      [573, '打印时间： 2026/12/10 21:26:59'],
    ]),
    header(),
  ];
}

function dataRow(y, values) {
  return line(y, values, X);
}

const BASE = {
  currency: '人民币',
  branch: '-------------------',
  account: 'Z2004944000010N',
  bank: '-------------------',
};

test('解析中行 PDF 列并带上账户信息', () => {
  const pages = [
    page([
      ...cover(),
      dataRow(441, {
        ...BASE,
        date: '2026-09-21',
        time: '01:57:15',
        amount: '0.06',
        balance: '0.71',
        item: '结息',
        channel: '其他',
        memo: '----------',
        name: '-------------------',
        account: '-------------------',
      }),
      dataRow(423, {
        ...BASE,
        date: '2026-09-02',
        time: '07:48:12',
        amount: '-4.00',
        balance: '0.65',
        item: '网上快捷支付',
        channel: '银企对接',
        memo: '财付通-扫二维码付款',
        name: '财付通-扫二维码付款',
      }),
      dataRow(405, {
        ...BASE,
        date: '2026-09-01',
        time: '07:51:35',
        amount: '-4.00',
        balance: '4.65',
        item: '网上快捷支付',
        channel: '银企对接',
        memo: '财付通-扫二维码付款',
        name: '财付通-扫二维码付款',
      }),
    ]),
  ];
  const { records, meta } = parseBocPages(pages);

  assert.equal(records.length, 3);
  assert.equal(meta.sourceLabel, '中国银行');
  assert.equal(meta.account, '6216638100001234567');
  assert.equal(meta.holder, '王小明');
  assert.equal(meta.periodStart, '2025-12-11');
  assert.equal(meta.periodEnd, '2026-12-10');
  assert.equal(meta.declared.expense, 8);
  assert.equal(meta.declared.income, 0.06);

  const spend = records.find((rec) => rec.time.getSeconds() === 12);
  assert.equal(spend.source, 'boc');
  assert.equal(spend.direction, 'expense');
  assert.equal(spend.amount, 4);
  assert.equal(spend.counterparty, '扫二维码付款');
  assert.equal(spend.item, '网上快捷支付');
  assert.equal(spend.method, '借记卡(4567)');
  assert.equal(spend.timeKnown, true);
  assert.equal(spend.time.getHours(), 7);
  assert.equal(spend.time.getMinutes(), 48);
  assert.equal(spend.id, '2026-09-02T07:48:12|-4.00|0.65');

  const interest = records.find((rec) => rec.item === '结息');
  assert.equal(interest.direction, 'income');
  assert.equal(interest.amount, 0.06);
  assert.ok(interest.category);

  const audit = auditBankBalance(records);
  assert.equal(audit.ok, true);
  assert.equal(audit.checked, 2);
  // 和建行一致：期初取时间第一笔之后的余额
  assert.equal(audit.startBalance, 4.65);
  assert.equal(audit.endBalance, 0.71);
});

test('附言和对方账户名折行时并回同一条记录', () => {
  const pages = [
    page([
      ...cover(),
      dataRow(441, {
        ...BASE,
        date: '2026-08-30',
        time: '17:53:54',
        amount: '-18.78',
        balance: '12.65',
        item: '网上快捷支付',
        channel: '银企对接',
        memo: '支付宝-上海拉扎斯信息',
        name: '支付宝-上海拉扎斯信',
        account: 'Z2007933000010N',
      }),
      raw(433.1, [
        [533.5, '科技有限公司'],
        [604, '息科技有限公司'],
      ]),
      dataRow(423, {
        ...BASE,
        date: '2026-08-30',
        time: '13:04:56',
        amount: '-4.52',
        balance: '31.43',
        item: '网上快捷支付',
        channel: '银企对接',
        memo: '支付宝-蜜雪',
        name: '支付宝-蜜雪',
        account: 'Z2007933000010N',
      }),
    ]),
  ];
  const { records } = parseBocPages(pages);

  assert.equal(records.length, 2);
  const spend = records.find((rec) => rec.amount === 18.78);
  assert.equal(spend.counterparty, '上海拉扎斯信息科技有限公司');
  assert.equal(spend.raw.memo, '支付宝-上海拉扎斯信息科技有限公司');
});

test('跨页重复表头、END 与页脚噪声不串进记录', () => {
  const pages = [
    page([
      ...cover(),
      dataRow(441, {
        ...BASE,
        date: '2026-03-20',
        time: '09:11:38',
        amount: '-0.20',
        balance: '1.33',
        item: '网上支付',
        channel: '银企对接',
        memo: '----------',
        name: '复兴壹号',
        account: '104110080000521',
      }),
      raw(167.2, [[308.5, '--------------------END--------------------']]),
      raw(32.6, [[20, '温馨提示: 1.记账日期/时间为系统进行记账处理的日期/时间,可能与实际交易提交时间存在差异。']]),
      raw(9.7, [
        [366, '第 1 页/共'],
        [418.3, '8 页'],
      ]),
    ]),
    page([
      ...cover({ expense: '0.20', income: '0.00' }),
      dataRow(441, {
        ...BASE,
        date: '2026-02-22',
        time: '15:33:37',
        amount: '-0.20',
        balance: '1.53',
        item: '网上支付',
        channel: '银企对接',
        memo: '----------',
        name: '复兴壹号',
        account: '104110080000521',
      }),
    ]),
  ];
  const { records, meta } = parseBocPages(pages);

  assert.equal(records.length, 2);
  assert.deepEqual(records.map((rec) => rec.amount), [0.2, 0.2]);
  assert.equal(meta.declared.expense, 8.2);
  assert.equal(meta.declared.income, 0.06);
  for (const rec of records) {
    assert.ok(!rec.item.includes('温馨提示'), rec.item);
    assert.ok(!rec.item.includes('END'), rec.item);
  }
});

const hasBoc = existsSync(BOC_PDF) && Boolean(BOC_PDF_PASSWORD);

test('真实中国银行 PDF：115 笔，借贷合计与余额都对得上', { skip: !hasBoc }, async () => {
  const file = loadFile(BOC_PDF);
  const parsed = await parseFile(file.name, toBuf(file.bytes), { password: BOC_PDF_PASSWORD });

  assert.equal(parsed.kind, 'boc');
  assert.equal(parsed.records.length, 115);
  const expense = parsed.records.filter((r) => r.direction === 'expense').reduce((s, r) => s + r.amount, 0);
  const income = parsed.records.filter((r) => r.direction === 'income').reduce((s, r) => s + r.amount, 0);
  assert.equal(Math.round(expense * 100) / 100, 5131.82);
  assert.equal(Math.round(income * 100) / 100, 5130.41);

  const audit = auditBankBalance(parsed.records);
  assert.equal(audit.ok, true);
  assert.equal(audit.checked, 114);
  assert.equal(audit.startBalance, 302.12);
  assert.equal(audit.endBalance, 0.71);

  assert.equal(parsed.meta.account, '6216638100001234567');
  assert.equal(parsed.meta.holder, '王小明');
  assert.equal(parsed.meta.periodStart, '2025-12-11');
  assert.equal(parsed.meta.periodEnd, '2026-12-10');
  assert.equal(parsed.meta.declared.expense, 5131.82);
  assert.equal(parsed.meta.declared.income, 5130.41);

  const timed = parsed.records.find((rec) => rec.amount === 4 && rec.time.getSeconds() === 12);
  assert.ok(timed, '应保留记账时间到秒');
  assert.equal(timed.timeKnown, true);
  assert.equal(timed.method, '借记卡(4567)');
});

test('加密 PDF 没给口令时抛 PasswordException', { skip: !existsSync(BOC_PDF) }, async () => {
  const file = loadFile(BOC_PDF);
  await assert.rejects(
    () => parseFile(file.name, toBuf(file.bytes)),
    (err) => err.name === 'PasswordException',
  );
});

test('对账页：中国银行按银行卡做余额连续性校验', { skip: !hasBoc }, async () => {
  const file = loadFile(BOC_PDF);
  const parsed = await parseFile(file.name, toBuf(file.bytes), { password: BOC_PDF_PASSWORD });
  const { ok, items } = reconcileGroups([
    { kind: 'boc', fileName: file.name, records: parsed.records, meta: parsed.meta },
  ]);

  assert.equal(ok, true);
  assert.equal(items.length, 1);
  assert.match(items[0].text, /中国银行 115 笔，余额连续/);
  assert.match(items[0].text, /合计与账单页面一致/);
});