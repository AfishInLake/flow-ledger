import test from 'node:test';
import assert from 'node:assert/strict';
import { backtestForecast } from '../src/lib/forecast.js';
import { parseFile } from '../src/lib/detect.js';
import { CCB_XLS, loadFile, skipUnless } from './helpers.js';

const toBuf = (bytes) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
const at = (text) => new Date(`${text}T12:00:00`);
const addDays = (date, n) => new Date(date.getTime() + n * 86400000);
const iso = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

// 合成流水：每天 50、8 号房租、15 号工资；工资要满 3 个月才认得出，
// 所以从 8 月开始，到 10/31 训练期末正好凑齐 3 笔
function synthetic({ start = '2026-08-01', end = '2026-12-10', daily = 50, extra = [] } = {}) {
  const rows = [];
  let balance = 20000;
  const push = (date, direction, amount, counterparty) => {
    balance = Math.round((balance + (direction === 'income' ? amount : -amount)) * 100) / 100;
    rows.push({ time: at(date), direction, amount, counterparty, raw: { balance } });
  };
  for (let d = at(start); d <= at(end); d = addDays(d, 1)) {
    const key = iso(d);
    if (key.endsWith('-08')) push(key, 'expense', 2050, '微信转账');
    if (key.endsWith('-15')) push(key, 'income', 7522, '康宁护理站');
    const hit = extra.find((item) => item.date === key);
    if (hit) push(key, 'expense', hit.amount, hit.counterparty || '东莞野火电子技术有限公司');
    push(key, 'expense', daily, '上海拉扎斯信息科技有限公司');
  }
  return rows;
}

// 某天结算后的真实余额：当天最后一笔流水里的余额
const balanceOn = (records, key) => records.filter((rec) => iso(rec.time) === key).at(-1)?.raw.balance;

test('回测窗口是上一个完整自然月，实际余额按每天最后一笔流水结算', () => {
  const records = synthetic();
  const result = backtestForecast(records);

  assert.equal(result.startDate, '2026-11-01');
  assert.equal(result.endDate, '2026-11-30');
  assert.equal(result.rows.length, 30);
  assert.equal(result.rows[0].date, '2026-11-01');
  assert.equal(result.rows.at(-1).date, '2026-11-30');
  // 两条线共用 10/31 结算后的余额当起点
  assert.equal(result.startBalance, balanceOn(records, '2026-10-31'));
  assert.equal(result.rows[0].actual, balanceOn(records, '2026-11-01'));
  assert.equal(result.end.actual, balanceOn(records, '2026-11-30'));
});

test('每日给出省着花/中性/继续大手三档余额，实际落在区间里', () => {
  const result = backtestForecast(synthetic());

  for (const row of result.rows) {
    assert.ok(row.lower <= row.base && row.base <= row.upper, `${row.date} 三档顺序不对`);
  }
  assert.ok(result.end.from <= result.end.actual && result.end.actual <= result.end.to, `月末实际 ${result.end.actual}`);
  // 最低点出现在 15 号工资到账前
  assert.equal(result.low.planned.date, '2026-11-14');
  assert.equal(result.low.actual.date, '2026-11-14');
  assert.equal(result.low.planned.balance, result.low.actual.balance);
});

test('实际多花一笔 800，之后的余额都掉到预测带下沿以外', () => {
  const plain = backtestForecast(synthetic());
  const spiked = backtestForecast(synthetic({ extra: [{ date: '2026-11-25', amount: 800 }] }));

  assert.ok(Math.abs(spiked.end.base - plain.end.base) < 1, '回测期发生的事不该改变预测');
  assert.ok(Math.abs(spiked.end.actual - (plain.end.actual - 800)) < 1, `月末实际 ${spiked.end.actual}`);
  assert.ok(spiked.end.actual < spiked.end.from, '实际应低于区间下沿');
  // 11/25 是窗口第 25 天：从这天起每天的实际余额都跌出带外
  assert.ok(
    spiked.rows.slice(24).every((row) => row.actual < row.lower),
    '11/25 之后的实际余额应全部低于下沿',
  );
});

test('房租被归成转账也不影响结算：余额是真金白银', () => {
  const plain = backtestForecast(synthetic());
  const tagged = backtestForecast(
    synthetic().map((rec) => (rec.counterparty === '微信转账' ? { ...rec, category: '资金流转', categoryId: 'money' } : rec)),
  );

  assert.deepEqual(
    tagged.rows.map((row) => row.actual),
    plain.rows.map((row) => row.actual),
  );
  assert.equal(tagged.end.actual, plain.end.actual);
});

test('没有流水的日子沿用前一天的余额', () => {
  const gapDays = ['2026-11-20', '2026-11-21', '2026-11-22'];
  const sparse = synthetic().filter((rec) => !gapDays.includes(iso(rec.time)));
  const result = backtestForecast(sparse);

  const before = result.rows.find((row) => row.date === '2026-11-19');
  const gap = result.rows.filter((row) => gapDays.includes(row.date));
  assert.equal(gap.length, 3);
  assert.ok(
    gap.every((row) => row.actual === before.actual),
    '空日应沿用 11/19 的余额',
  );
  // 模型每天照扣 50：空日是实际余额的口径，不是预测的
  assert.ok(gap[0].base < before.base);
});

test('训练期末那天的流水按整天算，不能漏', () => {
  const plain = backtestForecast(synthetic());
  const withLastDay = backtestForecast(synthetic({ extra: [{ date: '2026-10-31', amount: 600 }] }));

  // 10/31 是训练期的最后一天；这笔 600 只能通过 90 天一次性缓冲进预测：摊成月均 200，30 天少 200
  assert.ok(withLastDay.end.base < plain.end.base - 150, `带 10/31 的预测 ${withLastDay.end.base}`);
  // 起点余额也跟着低 600
  assert.ok(withLastDay.end.actual < plain.end.actual - 500, `实际 ${withLastDay.end.actual}`);
});

test('上月末只发过两次工资，11/15 也要提前算进预测', () => {
  // 9 月入职：到 10/31 只有 9/15、10/15 两笔工资
  const result = backtestForecast(synthetic({ start: '2026-09-01' }));

  // 低点提前到发薪日前一天，月末余额比月初高——不再是一路下滑
  assert.equal(result.low.planned.date, '2026-11-14');
  assert.ok(result.end.base > result.startBalance + 3000, `月末预测 ${result.end.base}`);
});

test('历史不足两个月或没有余额就没有回测', () => {
  assert.equal(backtestForecast(synthetic({ start: '2026-10-01' })), null);
  const noBalance = synthetic().map(({ raw, ...rest }) => rest);
  assert.equal(backtestForecast(noBalance), null);
});

test('回测也按卡分开：实际月末是各卡余额合计', () => {
  const withSource = (rows, source) => rows.map((rec) => ({ ...rec, source }));
  const a = withSource(synthetic(), 'ccb');
  const b = withSource(synthetic(), 'cmb');
  const single = backtestForecast(a);
  const merged = backtestForecast([...a, ...b]);

  assert.equal(merged.startBalance, single.startBalance * 2);
  assert.equal(merged.end.actual, single.end.actual * 2);
  assert.equal(merged.rows[0].base, single.rows[0].base * 2);
});

test('真实建行流水：回测上一个完整月 11/01 ~ 11/30，月末实际等于 11/30 最后一条 流水的余额', { skip: skipUnless(CCB_XLS) }, async () => {
  const file = loadFile(CCB_XLS);
  const parsed = await parseFile(file.name, toBuf(file.bytes));
  const result = backtestForecast(parsed.records);

  assert.equal(result.startDate, '2026-11-01');
  assert.equal(result.endDate, '2026-11-30');
  assert.equal(result.rows.length, 30);
  const lastBalance = balanceOn(parsed.records, '2026-11-30');
  assert.equal(result.end.actual, Math.round(lastBalance * 100) / 100);
  assert.ok(result.startBalance > 0);
  assert.ok(result.end.base > 0);
});
