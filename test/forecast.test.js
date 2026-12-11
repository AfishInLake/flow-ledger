import test from 'node:test';
import assert from 'node:assert/strict';
import { buildForecast } from '../src/lib/forecast.js';
import { parseFile } from '../src/lib/detect.js';
import { linkRefunds } from '../src/lib/refunds.js';
import { round2 } from '../src/utils/format.js';
import { CCB_XLS, loadFile, skipUnless } from './helpers.js';

const toBuf = (bytes) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
const at = (text) => new Date(`${text}T12:00:00`);
const addDays = (date, n) => new Date(date.getTime() + n * 86400000);
const iso = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

// 造一份「每天花 daily、8 号交房租、15 号发工资」的流水，余额逐笔记账
// 每条都要有唯一 id：退款配对按「来源:单号」记账，没 id 会把所有记录当成同一笔
function synthetic({ start = '2026-09-01', end = '2026-12-10', daily = 50, extra = [] } = {}) {
  const rows = [];
  let balance = 20000;
  const push = (id, date, direction, amount, counterparty) => {
    balance = Math.round((balance + (direction === 'income' ? amount : -amount)) * 100) / 100;
    rows.push({ id, time: at(date), direction, amount, counterparty, raw: { balance } });
  };
  for (let d = at(start); d <= at(end); d = addDays(d, 1)) {
    const key = iso(d);
    if (key.endsWith('-08')) push(`rent-${key}`, key, 'expense', 2050, '微信转账');
    if (key.endsWith('-15')) push(`pay-${key}`, key, 'income', 7522, '康宁护理站');
    const hit = extra.find((item) => item.date === key);
    if (hit) push(`extra-${key}`, key, 'expense', hit.amount, hit.counterparty || '东莞野火电子技术有限公司');
    push(`daily-${key}`, key, 'expense', daily, '上海拉扎斯信息科技有限公司');
  }
  return rows;
}

test('识别月租和工资：金额取最近一次，预测 31 天', () => {
  const result = buildForecast(synthetic(), { today: at('2026-12-10') });

  const rows = synthetic();
  assert.equal(result.startBalance, rows.at(-1).raw.balance);
  assert.equal(result.path.length, 31);
  // 日期对外一律是 YYYY-MM-DD 字符串，组件直接拿去显示
  assert.equal(result.startDate, '2026-12-10');
  assert.equal(result.endDate, '2027-01-10');
  assert.equal(result.fixed.length, 1);
  assert.equal(result.fixed[0].amount, 2050);
  assert.equal(result.fixed[0].name, '微信转账');
  assert.equal(result.income.length, 1);
  assert.equal(result.income[0].amount, 7522);
});

test('预测路径在发薪日跳升，在交租日下沉', () => {
  const result = buildForecast(synthetic(), { today: at('2026-12-10') });
  const byDate = new Map(result.path.map((row) => [row.date, row.balance]));

  // 12 月 15 日发薪，比前一天多出工资减去当天日常
  assert.ok(byDate.get('2026-12-15') - byDate.get('2026-12-14') > 7400);
  // 预测期内至少有一次交租，单日下沉 2050 左右
  const drops = result.path.filter((row, index) => index > 0 && result.path[index - 1].balance - row.balance > 2000);
  assert.equal(drops.length, 1);
  assert.equal(byDate.has('2027-01-10'), true);
});

test('日常支出取中位数：一笔 5000 的大额不会抬高基准', () => {
  const plain = buildForecast(synthetic(), { today: at('2026-12-10') });
  const spiked = buildForecast(
    synthetic({ extra: [{ date: '2026-11-20', amount: 5000 }] }),
    { today: at('2026-12-10') },
  );

  assert.equal(spiked.variable.daily, plain.variable.daily);
  // 大额只进一次性缓冲，按 90 天摊成月均
  assert.ok(spiked.buffer.monthly > plain.buffer.monthly);
  assert.ok(spiked.buffer.monthly <= 5000 / 3 + 1);
});

test('给个人的转账不算生活消费：不进一次性缓冲', () => {
  const plain = buildForecast(synthetic(), { today: at('2026-12-10') });
  const rows = synthetic();
  rows.push({
    time: at('2026-11-13'),
    direction: 'expense',
    amount: 2000,
    counterparty: '张三',
    category: '资金流转',
    raw: { balance: 1000 },
  });
  const withTransfer = buildForecast(rows, { today: at('2026-12-10') });

  assert.equal(withTransfer.buffer.monthly, plain.buffer.monthly);
});

test('没有联机余额或历史不足两个月时不预测', () => {
  const noBalance = synthetic().map(({ raw, ...rest }) => rest);
  assert.equal(buildForecast(noBalance, { today: at('2026-12-10') }), null);

  const short = synthetic({ start: '2026-11-01', end: '2026-12-10' });
  assert.equal(buildForecast(short, { today: at('2026-12-10') }), null);
});

test('只发过两次的工资，相邻月同一天金额相近也要认', () => {
  // 9 月入职：到 10/31 只发过 9/15、10/15 两次，第三次还在下个月
  const result = buildForecast(synthetic({ start: '2026-09-01' }), { today: at('2026-10-31') });

  assert.equal(result.income.length, 1);
  assert.equal(result.income[0].amount, 7522);
  const byDate = new Map(result.path.map((row) => [row.date, row.balance]));
  assert.ok(byDate.get('2026-11-15') - byDate.get('2026-11-14') > 7400, '11/15 的工资要提前算进预测');
});

test('两次对不上或金额太小的，不硬认成固定项', () => {
  const rows = synthetic({ start: '2026-09-01', end: '2026-12-10' });
  rows.push(
    // 同一家餐厅，金额差不多但日号差了 11 天
    { time: at('2026-09-10'), direction: 'expense', amount: 48.7, counterparty: '蓝蛙餐厅', raw: { balance: 1 } },
    { time: at('2026-10-21'), direction: 'expense', amount: 49.25, counterparty: '蓝蛙餐厅', raw: { balance: 1 } },
    // 同一天同一金额，但只有 13 块，太小，不能当“月租”
    { time: at('2026-09-07'), direction: 'expense', amount: 13, counterparty: '扫码付款', raw: { balance: 1 } },
    { time: at('2026-10-07'), direction: 'expense', amount: 13, counterparty: '扫码付款', raw: { balance: 1 } },
  );
  const result = buildForecast(rows, { today: at('2026-12-10') });

  assert.equal(result.fixed.some((item) => item.name === '蓝蛙餐厅'), false);
  assert.equal(result.fixed.some((item) => item.name === '扫码付款'), false);
});

test('多张卡的余额链分开算：起点和月末是各卡合计', () => {
  const withSource = (rows, source) => rows.map((rec) => ({ ...rec, source }));
  const a = withSource(synthetic({ start: '2026-09-01' }), 'ccb');
  const b = withSource(synthetic({ start: '2026-09-01' }), 'cmb');
  const single = buildForecast(a, { today: at('2026-12-10') });
  const merged = buildForecast([...a, ...b], { today: at('2026-12-10') });

  assert.equal(merged.accounts, 2);
  // 两张卡各自的余额是独立链：起点和月末都得相加，不能只取最后一条
  assert.equal(merged.startBalance, single.startBalance * 2);
  assert.equal(merged.end.balance, single.end.balance * 2);
  assert.equal(merged.fixed.filter((item) => item.name === '微信转账').length, 2);
});

test('一次性大额转账按净额摊进余额预测，消费缓冲不变', () => {
  const plain = buildForecast(synthetic(), { today: at('2026-12-10') });
  const rows = synthetic();
  rows.push({
    time: at('2026-11-13'),
    direction: 'expense',
    amount: 2000,
    counterparty: '张三',
    category: '资金流转',
    categoryId: 'money',
    raw: { balance: 1 },
  });
  const result = buildForecast(rows, { today: at('2026-12-10') });

  // 转账不是生活消费，但会动余额：单独摊，别混进「一次性」那一行
  assert.equal(result.buffer.monthly, plain.buffer.monthly);
  assert.ok(Math.abs(result.transfer.monthly - 2000 / 3) < 1, `转账 ${result.transfer.monthly}`);
  assert.ok(result.monthlyTotal > plain.monthlyTotal + 500);
  assert.ok(result.end.balance < plain.end.balance - 500);
});

test('转出去几天又退回的，净额抵消，不抬高预测', () => {
  const rows = synthetic();
  rows.push(
    { time: at('2026-11-13'), direction: 'expense', amount: 2000, counterparty: '张三', category: '资金流转', raw: { balance: 1 } },
    { time: at('2026-11-15'), direction: 'income', amount: 2000, counterparty: '张三', category: '退款', raw: { balance: 1 } },
  );
  const result = buildForecast(rows, { today: at('2026-12-10') });

  assert.equal(result.transfer.monthly, 0);
});

test('浮动工资按对方和日号认出来，金额取中位数', () => {
  const amounts = new Map([
    ['2026-08-15', 7000],
    ['2026-09-15', 7500],
    ['2026-10-15', 8000],
    ['2026-11-15', 7600],
  ]);
  const rows = synthetic({ start: '2026-08-01' }).map((rec) =>
    rec.counterparty === '康宁护理站' ? { ...rec, amount: amounts.get(iso(rec.time)) ?? rec.amount } : rec,
  );
  const result = buildForecast(rows, { today: at('2026-12-10') });

  assert.equal(result.income.length, 1);
  assert.equal(result.income[0].amount, 7550);
  assert.equal(result.income[0].variable, true);
});

test('三个月一次的保险，按季度排进预测', () => {
  const extra = ['2026-03-20', '2026-06-20', '2026-09-20'].map((date) => ({
    date,
    amount: 600,
    counterparty: '平安保险',
  }));
  const result = buildForecast(synthetic({ start: '2026-03-01', extra }), { today: at('2026-12-10') });
  const item = result.fixed.find((row) => row.name === '平安保险');

  assert.ok(item, '要认出季度固定支出');
  assert.equal(item.intervalMonths, 3);
  assert.equal(item.amount, 600);
  const before = result.path.find((row) => row.date === '2026-12-19');
  const after = result.path.find((row) => row.date === '2026-12-20');
  assert.ok(before.balance - after.balance > 600, '12/20 要扣这笔保险');
});

test('一年一次的保险，按年排进预测', () => {
  const rows = synthetic({
    start: '2025-01-01',
    end: '2026-12-10',
    extra: [
      { date: '2025-01-05', amount: 600, counterparty: '平安保险' },
      { date: '2026-01-05', amount: 600, counterparty: '平安保险' },
    ],
  });
  const result = buildForecast(rows, { today: at('2026-12-10') });
  const item = result.fixed.find((row) => row.name === '平安保险');

  assert.ok(item, '两年各一次的保险要认成年付');
  assert.equal(item.intervalMonths, 12);
  const before = result.path.find((row) => row.date === '2027-01-04');
  const after = result.path.find((row) => row.date === '2027-01-05');
  assert.ok(before.balance - after.balance > 600);
});

test('只见过两次的季度支出不硬认', () => {
  const extra = ['2026-03-20', '2026-06-20'].map((date) => ({ date, amount: 600, counterparty: '平安保险' }));
  const result = buildForecast(synthetic({ start: '2026-03-01', extra }), { today: at('2026-12-10') });

  assert.equal(result.fixed.some((row) => row.name === '平安保险'), false);
});

test('真实建行流水：识别出 2050 房租和 7522 工资', { skip: skipUnless(CCB_XLS) }, async () => {
  const file = loadFile(CCB_XLS);
  const parsed = await parseFile(file.name, toBuf(file.bytes));
  const result = buildForecast(parsed.records, { today: at('2026-12-10') });

  assert.equal(result.startBalance, 7947.23);
  assert.equal(result.fixed.some((item) => item.amount === 2050), true);
  assert.equal(result.income.some((item) => item.amount === 7522), true);
  assert.ok(result.variable.daily > 30 && result.variable.daily < 80, `日常 ${result.variable.daily}`);
  assert.ok(result.monthlyTotal > 3500 && result.monthlyTotal < 6000, `月支出 ${result.monthlyTotal}`);
});

// 两张卡：每天各有一笔日常，每月 15 号招行转出 7500、16 号建行转入 7500
function twoCardsMonthly() {
  const rows = [];
  const push = (source, id, date, direction, amount, categoryId) => {
    rows.push({
      id,
      source,
      time: at(date),
      direction,
      amount,
      counterparty: categoryId === 'money' ? '王小明' : '便利店',
      category: categoryId === 'money' ? '资金流转' : '餐饮饮食',
      categoryId,
      raw: { balance: source === 'cmb' ? 10000 : 20000 },
    });
  };
  for (let d = at('2026-09-01'); d <= at('2026-12-10'); d = addDays(d, 1)) {
    const key = iso(d);
    push('cmb', `cmb-${key}`, key, 'expense', 50, 'food');
    push('ccb', `ccb-${key}`, key, 'expense', 50, 'food');
  }
  for (const [mm, outId, inId] of [
    ['09', 'o1', 'i1'],
    ['10', 'o2', 'i2'],
    ['11', 'o3', 'i3'],
  ]) {
    push('cmb', outId, `2026-${mm}-15`, 'expense', 7500, 'money');
    push('ccb', inId, `2026-${mm}-16`, 'income', 7500, 'money');
  }
  return rows;
}

test('每月招行转建行：不确认时收支各算一遍，确认后两边都不算', () => {
  const records = twoCardsMonthly();
  const before = buildForecast(records, { today: at('2026-12-10') });
  const after = buildForecast(records, {
    today: at('2026-12-10'),
    internal: new Set(['cmb:o1', 'ccb:i1', 'cmb:o2', 'ccb:i2', 'cmb:o3', 'ccb:i3']),
  });

  // 不确认：转出被当成固定支出、转入被当成固定收入，合计刚好抵消但指标虚高
  assert.equal(before.fixed.some((item) => item.amount === 7500), true);
  assert.equal(before.income.some((item) => item.amount === 7500), true);
  // 确认后：两笔都不进预测的收支
  assert.equal(after.fixed.some((item) => item.amount === 7500), false);
  assert.equal(after.income.some((item) => item.amount === 7500), false);
  // 余额链用的是真实流水，抵消前后月末余额不变
  assert.equal(after.end.balance, before.end.balance);
  assert.ok(after.monthlyTotal < before.monthlyTotal, `确认后支出应降低：${after.monthlyTotal} < ${before.monthlyTotal}`);
});

test('买完又退款：一次性支出按净额算，不抬高预测', () => {
  const plain = buildForecast(synthetic(), { today: at('2026-12-10') });
  const rows = synthetic();
  rows.push({
    id: 'buy-1',
    time: at('2026-11-20'),
    direction: 'expense',
    amount: 3000,
    counterparty: '京东',
    category: '购物',
    categoryId: 'shopping',
    raw: { balance: 10000 },
  });
  rows.push({
    id: 'refund-1',
    time: at('2026-11-25'),
    direction: 'income',
    amount: 3000,
    counterparty: '京东',
    category: '退款',
    categoryId: 'refund',
    isRefund: true,
    raw: { balance: 13000 },
  });
  const linked = linkRefunds(rows);
  const result = buildForecast(linked, { today: at('2026-12-10') });

  assert.equal(result.buffer.monthly, plain.buffer.monthly);
});

test('部分退款：一次性支出按净额摊进预测', () => {
  const plain = buildForecast(synthetic(), { today: at('2026-12-10') });
  const rows = synthetic();
  rows.push({
    id: 'buy-1',
    time: at('2026-11-20'),
    direction: 'expense',
    amount: 3000,
    counterparty: '京东',
    category: '购物',
    categoryId: 'shopping',
    raw: { balance: 10000 },
  });
  rows.push({
    id: 'refund-1',
    time: at('2026-11-25'),
    direction: 'income',
    amount: 1200,
    counterparty: '京东',
    category: '退款',
    categoryId: 'refund',
    isRefund: true,
    raw: { balance: 11200 },
  });
  const result = buildForecast(linkRefunds(rows), { today: at('2026-12-10') });

  // 净额 1800，按 90 天摊成月均
  assert.equal(result.buffer.monthly, round2(plain.buffer.monthly + 1800 / 3));
});