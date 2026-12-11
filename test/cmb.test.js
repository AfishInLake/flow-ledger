import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCmbPages } from '../src/lib/cmb.js';
import { fmtRecordTime } from '../src/utils/format.js';

const X = {
  date: 36,
  currency: 99,
  amount: 156,
  balance: 235,
  summary: 308,
  counterparty: 418,
};

function header(y) {
  return {
    y,
    cells: [
      { x: X.date, text: '记账日期' },
      { x: X.currency, text: '货币' },
      { x: X.amount, text: '交易金额' },
      { x: X.balance, text: '联机余额' },
      { x: X.summary, text: '交易摘要' },
      { x: X.counterparty, text: '对手信息' },
    ],
  };
}

function line(y, values) {
  const cells = [];
  for (const [key, text] of Object.entries(values)) {
    cells.push({ x: X[key], text: String(text) });
  }
  return { y, cells };
}

function page(rows) {
  return { rows: [...rows].sort((a, b) => b.y - a.y) };
}

function cover() {
  return page([
    line(780, { date: '招商银行交易流水' }),
    line(742, { date: '2025-12-04 -- 2026-12-04' }),
    line(705, { date: '户名：王小明', counterparty: '账号：6214********1234' }),
    header(587),
  ]);
}

function dataRow(y, { date, amount, balance, summary, counterparty }) {
  const values = { date, currency: 'CNY', amount, balance, summary };
  if (counterparty) values.counterparty = counterparty;
  return line(y, values);
}

test('解析六列并带上账户信息', () => {
  const pages = [
    page([
      ...cover().rows,
      dataRow(540, { date: '2025-12-04', amount: '-5.50', balance: '9,773.61', summary: '快捷支付', counterparty: '上海老街包子铺某某路店' }),
      dataRow(514, { date: '2025-12-04', amount: '-4.00', balance: '9,769.61', summary: '快捷支付', counterparty: '上海一卡通' }),
      line(30, { date: '1/9' }),
    ]),
  ];
  const { records, meta } = parseCmbPages(pages);

  assert.equal(records.length, 2);
  assert.equal(meta.sourceLabel, '招商银行');
  assert.equal(meta.periodStart, '2025-12-04');
  assert.equal(meta.periodEnd, '2026-12-04');
  assert.equal(meta.account, '6214********1234');
  assert.equal(meta.holder, '王小明');

  const first = records.find((rec) => rec.amount === 5.5);
  assert.equal(first.source, 'cmb');
  assert.equal(first.direction, 'expense');
  assert.equal(first.category, '餐饮饮食');
  assert.equal(first.method, '储蓄卡(1234)');
  assert.equal(first.item, '快捷支付');
  assert.equal(first.counterparty, '上海老街包子铺某某路店');
  assert.equal(first.timeKnown, false);
  assert.match(fmtRecordTime(first), /^\d{4}-\d{2}-\d{2}$/);

  const second = records.find((rec) => rec.amount === 4);
  assert.equal(second.category, '交通出行');
  assert.equal(second.id, '2025-12-04|-4.00|9769.61');
});

test('对手信息折行时拼回完整名称', () => {
  const pages = [
    page([
      ...cover().rows,
      dataRow(540, { date: '2025-12-07', amount: '-52.82', balance: '9,380.12', summary: '银联快捷 支付', counterparty: '拉扎斯网络科技（上海）有限公' }),
      line(534, { counterparty: '司' }),
      line(520, { counterparty: '蜜雪冰城股份有限公司（活动）' }),
      dataRow(514, { date: '2025-12-07', amount: '-5.00', balance: '9,375.12', summary: '快捷支付' }),
      line(508, { counterparty: '3' }),
    ]),
  ];
  const { records } = parseCmbPages(pages);

  assert.equal(records.length, 2);
  const milk = records.find((rec) => rec.amount === 5);
  assert.equal(milk.counterparty, '蜜雪冰城股份有限公司（活动）3');
  assert.equal(milk.category, '餐饮饮食');

  const lazha = records.find((rec) => rec.amount === 52.82);
  assert.equal(lazha.counterparty, '拉扎斯网络科技（上海）有限公司');
  assert.equal(lazha.item, '银联快捷支付');
  assert.equal(lazha.category, '餐饮饮食');
});

test('收入、退款和本人转账分别归类', () => {
  const pages = [
    page([
      ...cover().rows,
      dataRow(540, { date: '2026-01-04', amount: '4,542.50', balance: '12,359.97', summary: '代发工资', counterparty: '北京恒信建筑咨询有限公司上海分公司' }),
      dataRow(514, { date: '2026-03-21', amount: '1.42', balance: '11,909.93', summary: '账户结息', counterparty: '应付利息-应付个人活期存款利息(自动计提)（新)' }),
      dataRow(488, { date: '2026-04-01', amount: '1.00', balance: '11,910.93', summary: '银联快捷退款', counterparty: '微信转账' }),
      dataRow(462, { date: '2026-04-02', amount: '-2,000.00', balance: '9,910.93', summary: '转账', counterparty: '王小明' }),
      dataRow(436, { date: '2026-04-03', amount: '-274.60', balance: '9,636.33', summary: '快捷支付', counterparty: '恒泰置业' }),
    ]),
  ];
  const { records } = parseCmbPages(pages);

  const salary = records.find((rec) => rec.amount === 4542.5);
  assert.equal(salary.direction, 'income');
  assert.equal(salary.category, '其他');
  assert.equal(salary.counterparty, '北京恒信建筑咨询有限公司上海分公司');

  const interest = records.find((rec) => rec.amount === 1.42);
  assert.equal(interest.category, '其他');

  const refund = records.find((rec) => rec.isRefund);
  assert.equal(refund.amount, 1);
  assert.equal(refund.category, '退款');
  assert.equal(refund.direction, 'income');

  const self = records.find((rec) => rec.amount === 2000);
  assert.equal(self.category, '资金流转');

  const rent = records.find((rec) => rec.amount === 274.6);
  assert.equal(rent.category, '居住');
});

test('跨页重复表头与页脚噪声不影响记录', () => {
  const pages = [
    page([
      ...cover().rows,
      dataRow(500, { date: '2026-05-01', amount: '-10.00', balance: '1,000.00', summary: '快捷支付', counterparty: '西安地铁' }),
      line(30, { date: '1/2' }),
    ]),
    page([
      header(789),
      dataRow(740, { date: '2026-05-02', amount: '-6.00', balance: '994.00', summary: '快捷支付', counterparty: '西安地铁' }),
      line(30, { date: '2/2' }),
    ]),
  ];
  const { records } = parseCmbPages(pages);

  assert.equal(records.length, 2);
  assert.deepEqual(records.map((rec) => rec.amount), [6, 10]);
  assert.equal(records[0].category, '交通出行');
  assert.equal(new Set(records.map((rec) => rec.id)).size, 2);
});

test('空页面不会抛错', () => {
  const { records, meta } = parseCmbPages([page([]), { rows: [] }]);
  assert.deepEqual(records, []);
  assert.equal(meta.sourceLabel, '招商银行');
  assert.equal(meta.account, '');
});
