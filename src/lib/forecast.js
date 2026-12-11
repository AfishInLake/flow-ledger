// 下月现金流预测：从历史流水里认月租/工资这种「有节奏的固定项」，
// 日常支出用中位数（抗一次性大额），再把未来 31 天逐日推一遍。
// 回测时把同一个模型退到上月末，和上月每天的真实结算余额对一遍。
import { round2 } from '../utils/format.js';

const DAY = 86400000;
const FORECAST_DAYS = 31;
// 至少两个月历史才谈得上「节奏」；不足就整块隐藏，不瞎猜
const MIN_HISTORY_DAYS = 56;
// 季度/年度固定项要往前看一年以上，但月固定项靠「连续月份」和最近发生日兜底
const RECURRING_WINDOW = 800;
const DAILY_WINDOW = 60;
const BUFFER_WINDOW = 90;
const AMOUNT_TOLERANCE = 0.1;
const BUFFER_MIN = 300;
const MONTHLY_MIN_COUNT = 3;
// 每隔几个月发生一次的固定项：双月、季度、半年、一年
const PERIODIC_INTERVALS = [2, 3, 6, 12];
// 只出现过两次的固定项：相邻两个月、日号差 ≤3 天、金额差 ≤3%，且分量不能太小
const PAIR_DAY_TOLERANCE = 3;
const PAIR_AMOUNT_SPREAD = 0.03;

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const shift = (date, days) => new Date(date.getTime() + days * DAY);
const dayKey = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
// 已确认的卡间互转按「来源:单号」剔除；退款用冲减后的净额，买完又退不该抬高预测
const keyOf = (rec) => `${rec?.source || ''}:${rec?.id || ''}`;
const amountOf = (rec) => rec.netAmount ?? rec.amount;
const median = (values) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

function balanceOf(rec) {
  const balance = rec.raw && rec.raw.balance;
  return typeof balance === 'number' && balance > 0 ? balance : null;
}

// 同一对方、金额相近的记录聚成一簇：微信转账里既有房租也有还钱，只按对方分会把节奏打乱
function clusterByAmount(list) {
  const sorted = [...list].sort((a, b) => a.amount - b.amount);
  const clusters = [];
  for (const rec of sorted) {
    const last = clusters.at(-1);
    if (last && Math.abs(rec.amount - last.anchor) <= last.anchor * AMOUNT_TOLERANCE) {
      last.items.push(rec);
      last.anchor = median(last.items.map((item) => item.amount));
    } else {
      clusters.push({ anchor: rec.amount, items: [rec] });
    }
  }
  return clusters.map((cluster) => cluster.items);
}

// 「两次就够」的固定项：刚入职头两个月只发过两次的工资，不能等到第三次才算数。
// 条件卡得紧：相邻两个月、日号前后三天、金额几乎一样、单笔不少于 300，
// 避免把每月两三次的外卖、扫码付款当成月租。
function strongPair(byMonth) {
  const groups = [...byMonth.values()]
    .map((recs) => [...recs].sort((a, b) => a.time - b.time))
    .sort((a, b) => a[0].time - b[0].time);
  if (groups.length !== 2) return null;
  const [first, second] = groups;
  const gap =
    (second[0].time.getFullYear() - first[0].time.getFullYear()) * 12 +
    (second[0].time.getMonth() - first[0].time.getMonth());
  if (gap !== 1) return null;

  let pair = null;
  for (let day = 1; day <= 31 && !pair; day++) {
    const a = first.find((rec) => Math.abs(rec.time.getDate() - day) <= PAIR_DAY_TOLERANCE);
    const b = second.find((rec) => Math.abs(rec.time.getDate() - day) <= PAIR_DAY_TOLERANCE);
    if (a && b) pair = [a, b];
  }
  if (!pair) return null;
  const [a, b] = pair;
  if (a.direction !== b.direction) return null;
  if (Math.min(a.amount, b.amount) < BUFFER_MIN) return null;
  if (Math.abs(a.amount - b.amount) > Math.max(a.amount, b.amount) * PAIR_AMOUNT_SPREAD) return null;

  return {
    amount: round2(b.amount),
    dayOfMonth: Math.round((a.time.getDate() + b.time.getDate()) / 2),
    lastDate: startOfDay(b.time),
    intervalMonths: 1,
    count: 2,
  };
}

function monthlyOf(items, { amountMode = 'last' } = {}) {
  // 每月同一日号附近都出现的，才算「月固定项」；天天点外卖那种高频簇要排除
  // 按月归组：工资在 15 号、房租在 8~9 号，同一簇里偶发的还钱不能把节奏打断
  const byMonth = new Map();
  for (const rec of items) {
    const key = `${rec.time.getFullYear()}-${rec.time.getMonth()}`;
    if (!byMonth.has(key)) byMonth.set(key, []);
    byMonth.get(key).push(rec);
  }
  const months = byMonth.size;
  // 一个月出现两三次的是日常消费，不是月租
  if (items.length > months * 1.5) return null;
  if (months < 2) return null;
  // 只有两个月时用「两次就够」的强匹配，不往后凑
  if (months === 2) return strongPair(byMonth);
  // 月份够多时要求每个月都出现，避免把「有时充两次的交通卡」当成月租
  const required = months >= 4 ? 4 : 3;

  let best = null;
  for (let day = 1; day <= 31; day++) {
    const picked = [];
    for (const recs of byMonth.values()) {
      const near = recs
        .filter((rec) => Math.abs(rec.time.getDate() - day) <= 3)
        .sort((a, b) => Math.abs(a.time.getDate() - day) - Math.abs(b.time.getDate() - day));
      if (near.length) picked.push(near[0]);
    }
    if (!best || picked.length > best.picked.length) best = { day, picked };
  }
  if (!best || best.picked.length < required || best.picked.length < MONTHLY_MIN_COUNT) return null;

  // 只认连续月份里最长的一段：季度/年度支出中间隔着月份，不能算成「每月都有」
  const sorted = [...best.picked].sort((a, b) => a.time - b.time);
  const runs = [];
  for (const rec of sorted) {
    const index = rec.time.getFullYear() * 12 + rec.time.getMonth();
    const run = runs.at(-1);
    if (run && index === run.end + 1) {
      run.items.push(rec);
      run.end = index;
    } else {
      runs.push({ start: index, end: index, items: [rec] });
    }
  }
  const longest = runs.reduce((max, run) => (run.items.length >= max.items.length ? run : max), runs[0]);
  if (longest.items.length < required || longest.items.length < MONTHLY_MIN_COUNT) return null;

  const picked = longest.items;
  const amounts = picked.map((rec) => rec.amount);
  const middle = median(amounts);
  // 金额上下浮动超过 10% 的，取中位数更稳；稳定工资/房租还是用最近一次
  const variable = amountMode === 'median' || Math.max(...amounts) - Math.min(...amounts) > middle * AMOUNT_TOLERANCE;
  return {
    amount: round2(variable ? middle : picked.at(-1).amount),
    dayOfMonth: Math.round(median(picked.map((rec) => rec.time.getDate()))),
    lastDate: startOfDay(picked.at(-1).time),
    intervalMonths: 1,
    count: picked.length,
    ...(variable ? { variable: true } : {}),
  };
}

// 季度/半年/年度：金额相近、日号相近，月份间隔完全一样
function periodicOf(items) {
  const sorted = [...items].sort((a, b) => a.time - b.time);
  const byMonth = new Map();
  for (const rec of sorted) {
    const index = rec.time.getFullYear() * 12 + rec.time.getMonth();
    if (!byMonth.has(index)) byMonth.set(index, []);
    byMonth.get(index).push(rec);
  }
  // 一个月出现多条的不是「每隔几个月一次」
  if (byMonth.size !== sorted.length || byMonth.size < 2) return null;

  const months = [...byMonth.keys()].sort((a, b) => a - b);
  const gaps = [];
  for (let index = 1; index < months.length; index++) gaps.push(months[index] - months[index - 1]);
  const gap = gaps[0];
  if (!PERIODIC_INTERVALS.includes(gap)) return null;
  if (gaps.some((value) => value !== gap)) return null;

  // 季度/半年要看过 3 次；一年一次有两次就够，否则永远等不到下一次
  const need = gap >= 6 ? 2 : 3;
  if (months.length < need) return null;

  const dayOfMonth = Math.round(median(sorted.map((rec) => rec.time.getDate())));
  if (sorted.some((rec) => Math.abs(rec.time.getDate() - dayOfMonth) > PAIR_DAY_TOLERANCE)) return null;

  return {
    amount: round2(median(sorted.map((rec) => rec.amount))),
    dayOfMonth,
    lastDate: startOfDay(sorted.at(-1).time),
    intervalMonths: gap,
    count: months.length,
  };
}

function detectRecurring(records, until) {
  const from = shift(startOfDay(until), -RECURRING_WINDOW);
  const groups = new Map();
  for (const rec of records) {
    if (rec.direction !== 'expense' && rec.direction !== 'income') continue;
    if (!(rec.time >= from) || rec.time >= until) continue;
    if (!(rec.amount > 0)) continue;
    const name = String(rec.counterparty || rec.item || '').trim() || '未命名';
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(rec);
  }

  const found = [];
  for (const [name, items] of groups) {
    for (const cluster of clusterByAmount(items)) {
      if (cluster.length < 2) continue;
      const cadence = monthlyOf(cluster) || periodicOf(cluster);
      if (!cadence) continue;
      // 停了大半年的固定项不能复活；间隔越长容忍越久
      const interval = cadence.intervalMonths || 1;
      if ((until - cadence.lastDate) / DAY > Math.max(75, interval * 50)) continue;
      found.push({ name, direction: cluster[0].direction, ...cadence });
    }
  }

  // 金额浮动大的收入（提成、绩效）按对方和日号单独认，金额取中位数
  const knownIncome = new Set(found.filter((item) => item.direction === 'income').map((item) => item.name));
  for (const [name, items] of groups) {
    if (knownIncome.has(name)) continue;
    const incomeItems = items.filter((rec) => rec.direction === 'income');
    if (incomeItems.length < MONTHLY_MIN_COUNT) continue;
    const cadence = monthlyOf(incomeItems, { amountMode: 'median' });
    if (!cadence || cadence.amount < BUFFER_MIN) continue;
    if ((until - cadence.lastDate) / DAY > 75) continue;
    found.push({ name, direction: 'income', ...cadence });
  }
  return found.sort((a, b) => b.amount - a.amount);
}

const isRecurring = (rec, recurring) =>
  recurring.some(
    (item) =>
      item.direction === rec.direction &&
      Math.abs(rec.amount - item.amount) <= item.amount * AMOUNT_TOLERANCE &&
      String(rec.counterparty || '').trim() === item.name &&
      // 同名同额但日号差太远的，是一笔新的转账，不是这个月的固定项
      Math.abs(rec.time.getDate() - item.dayOfMonth) <= PAIR_DAY_TOLERANCE,
  );

// 给个人/零钱的转账不是消费：房租靠下面的固定项进预测，还钱、给家里这些不该抬高预算
const isTransfer = (rec) => rec.categoryId === 'money' || rec.category === '资金流转';

// 从最后一次发生月往后按固定间隔排，日号超过当月天数就压到月底
function occurrencesOf(item, from, end) {
  const dates = [];
  const stepMonths = item.intervalMonths || 1;
  const first = new Date(item.lastDate.getFullYear(), item.lastDate.getMonth(), 1);
  for (let step = 0; step < 400; step++) {
    const year = first.getFullYear();
    const month = first.getMonth() + step * stepMonths;
    const lastDay = new Date(year, month + 1, 0).getDate();
    const date = new Date(year, month, Math.min(item.dayOfMonth, lastDay));
    if (date > end) break;
    if (date > from) dates.push(date);
  }
  return dates;
}

function project({ start, days, daily, buffer, transfer = 0, income, fixed }) {
  const events = new Map();
  const add = (date, kind, amount) => {
    const key = dayKey(date);
    if (!events.has(key)) events.set(key, []);
    events.get(key).push({ kind, amount });
  };
  for (const item of fixed) {
    for (const date of occurrencesOf(item, start.date, shift(start.date, days))) add(date, 'expense', item.amount);
  }
  for (const item of income) {
    for (const date of occurrencesOf(item, start.date, shift(start.date, days))) add(date, 'income', item.amount);
  }

  const path = [];
  let balance = start.balance;
  // 一次性支出和转账没有固定日号，按 30 天摊到每天，预测路径才和月度合计对得上
  const dailyWithBuffer = daily + buffer.monthly / 30 + transfer / 30;
  for (let index = 1; index <= days; index++) {
    const date = shift(start.date, index);
    const key = dayKey(date);
    let expense = dailyWithBuffer;
    let incomeOfDay = 0;
    for (const event of events.get(key) || []) {
      if (event.kind === 'income') {
        incomeOfDay += event.amount;
        balance += event.amount;
      } else {
        expense += event.amount;
        balance -= event.amount;
      }
    }
    balance -= dailyWithBuffer;
    balance = round2(balance);
    path.push({ date: key, balance, expense: round2(expense), income: round2(incomeOfDay) });
  }
  const low = path.reduce((min, row) => (row.balance < min.balance ? row : min), path[0]);
  return { path, low, end: path.at(-1) };
}

// 转账也要算进余额：近 90 天单笔 ≥300 的净转出，摊成月均。
// 一周内同对方、同金额转回来的（退款/还回来/卡间互转）抵消，避免把临时周转当支出。
function transferMonthlyOf(history, from, fixed, income) {
  const outgoing = history.filter(
    (rec) =>
      rec.direction === 'expense' &&
      rec.time >= from &&
      rec.amount >= BUFFER_MIN &&
      isTransfer(rec) &&
      !isRecurring(rec, fixed),
  );
  const incoming = history.filter(
    (rec) =>
      rec.direction === 'income' &&
      rec.time >= from &&
      !isRecurring(rec, income) &&
      (isTransfer(rec) || rec.category === '退款' || rec.categoryId === 'refund'),
  );

  const used = new Set();
  let unmatched = 0;
  for (const out of outgoing) {
    const name = String(out.counterparty || '').trim();
    const refund = incoming.find(
      (rec) =>
        !used.has(rec) &&
        rec.time >= out.time &&
        (rec.time - out.time) / DAY <= 7 &&
        Math.abs(rec.amount - out.amount) <= out.amount * AMOUNT_TOLERANCE &&
        String(rec.counterparty || '').trim() === name,
    );
    if (refund) used.add(refund);
    else unmatched += out.amount;
  }
  return round2(unmatched / (BUFFER_WINDOW / 30));
}

function forecastOne(records, { today, days = FORECAST_DAYS, internal } = {}) {
  const usable = (records || []).filter((rec) => rec && rec.time instanceof Date);
  if (!usable.length) return null;

  const withBalance = usable.filter((rec) => balanceOf(rec) !== null);
  if (!withBalance.length) return null;

  const anchor = withBalance.reduce((max, rec) => (rec.time > max.time ? rec : max), withBalance[0]);
  const end = startOfDay(today || anchor.time);
  // as-of 当天白天的流水也算数：截断点用次日 0 点，不是当天 0 点
  const until = shift(end, 1);
  const history = usable.filter((rec) => rec.time < until);
  const balanceRecords = history.filter((rec) => balanceOf(rec) !== null);
  if (!balanceRecords.length) return null;

  const lastBalanceRecord = balanceRecords.reduce((max, rec) => (rec.time > max.time ? rec : max), balanceRecords[0]);
  const earliest = history.reduce((min, rec) => (rec.time < min.time ? rec : min), history[0]);
  if ((end - startOfDay(earliest.time)) / DAY < MIN_HISTORY_DAYS) return null;

  // 统计口径剔除已确认的卡间互转；余额链仍然用真实流水，月末余额才对得上
  const stats = internal && internal.size ? history.filter((rec) => !internal.has(keyOf(rec))) : history;
  const recurring = detectRecurring(stats, until);
  const fixed = recurring.filter((item) => item.direction === 'expense');
  const income = recurring.filter((item) => item.direction === 'income');

  // 日常：近 60 天剔除固定项后，按自然日（含没花钱的日子）取中位数
  const dailyFrom = shift(end, -(DAILY_WINDOW - 1));
  const dailyTotals = new Map();
  for (let index = 0; index < DAILY_WINDOW; index++) dailyTotals.set(dayKey(shift(dailyFrom, index)), 0);
  for (const rec of stats) {
    if (rec.direction !== 'expense' || !(rec.time >= dailyFrom)) continue;
    if (isRecurring(rec, fixed) || isTransfer(rec)) continue;
    const amount = amountOf(rec);
    if (!(amount > 0)) continue;
    const key = dayKey(rec.time);
    if (dailyTotals.has(key)) dailyTotals.set(key, dailyTotals.get(key) + amount);
  }
  const daily = round2(median([...dailyTotals.values()]));

  // 一次性：近 90 天单笔 ≥300 的非固定支出，按净额摊成月均（退款已经冲减掉了）
  const bufferFrom = shift(end, -(BUFFER_WINDOW - 1));
  const big = stats.filter(
    (rec) =>
      rec.direction === 'expense' &&
      rec.time >= bufferFrom &&
      amountOf(rec) >= BUFFER_MIN &&
      !isRecurring(rec, fixed) &&
      !isTransfer(rec),
  );
  const bufferMonthly = round2(big.reduce((sum, rec) => sum + amountOf(rec), 0) / (BUFFER_WINDOW / 30));
  // 转账不是固定支出，但会动余额：单独摊，三档情景不放大它
  const transferMonthly = transferMonthlyOf(stats, bufferFrom, fixed, income);

  const officialStart = { date: end, balance: round2(balanceOf(lastBalanceRecord)) };
  const fixedTotal = round2(
    fixed.reduce((sum, item) => sum + item.amount * occurrencesOf(item, end, shift(end, days)).length, 0),
  );
  const variableTotal = round2(daily * days);

  const base = project({
    start: officialStart,
    days,
    daily,
    buffer: { monthly: bufferMonthly },
    transfer: transferMonthly,
    income,
    fixed,
  });
  const scenarios = [
    { key: 'lean', label: '省着花', factor: 0.85, bufferFactor: 0.8 },
    { key: 'base', label: '维持现状', factor: 1, bufferFactor: 1 },
    { key: 'high', label: '继续大手', factor: 1.15, bufferFactor: 1.5 },
  ].map(({ key, label, factor, bufferFactor }) => {
    const run = project({
      start: officialStart,
      days,
      daily: daily * factor,
      buffer: { monthly: bufferMonthly * bufferFactor },
      transfer: transferMonthly,
      income,
      fixed,
    });
    return {
      key,
      label,
      monthly: round2(fixedTotal + daily * factor * days + bufferMonthly * bufferFactor + transferMonthly),
      low: run.low,
      end: run.end,
      // 回测要逐日画区间带，三档的每日余额都得留着
      path: run.path,
    };
  });

  return {
    startDate: dayKey(officialStart.date),
    endDate: dayKey(shift(end, days)),
    startBalance: officialStart.balance,
    days,
    fixed,
    income,
    variable: { daily, total: variableTotal },
    buffer: { monthly: bufferMonthly },
    transfer: { monthly: transferMonthly },
    fixedTotal,
    monthlyTotal: round2(fixedTotal + variableTotal + bufferMonthly + transferMonthly),
    path: base.path,
    low: base.low,
    end: base.end,
    scenarios,
    accounts: 1,
  };
}

// 一本账里可能有多张卡：按来源拆成独立余额链，各推各的，最后把余额和收支合计。
// 单卡时行为和以前完全一样。
function groupBySource(records) {
  const groups = new Map();
  for (const rec of records) {
    const key = rec.source || 'default';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(rec);
  }
  return [...groups.values()];
}

function latestBalanceDate(records) {
  const withBalance = records.filter((rec) => balanceOf(rec) !== null);
  if (!withBalance.length) return null;
  const latest = withBalance.reduce((max, rec) => (rec.time > max.time ? rec : max), withBalance[0]);
  return startOfDay(latest.time);
}

const sumOf = (parts, pick) => round2(parts.reduce((sum, part) => sum + pick(part), 0));

function mergeForecasts(parts) {
  const days = parts[0].days;
  const path = Array.from({ length: days }, (_, index) => ({
    date: parts[0].path[index].date,
    balance: sumOf(parts, (part) => part.path[index].balance),
    expense: sumOf(parts, (part) => part.path[index].expense),
    income: sumOf(parts, (part) => part.path[index].income),
  }));
  const scenarios = parts[0].scenarios.map((first) => {
    const runs = parts.map((part) => part.scenarios.find((item) => item.key === first.key));
    const runPath = Array.from({ length: days }, (_, index) => ({
      ...runs[0].path[index],
      balance: sumOf(runs, (run) => run.path[index].balance),
    }));
    return {
      key: first.key,
      label: first.label,
      monthly: sumOf(runs, (run) => run.monthly),
      low: runPath.reduce((min, row) => (row.balance < min.balance ? row : min), runPath[0]),
      end: runPath.at(-1),
      path: runPath,
    };
  });
  const low = path.reduce((min, row) => (row.balance < min.balance ? row : min), path[0]);
  return {
    startDate: parts[0].startDate,
    endDate: parts[0].endDate,
    startBalance: sumOf(parts, (part) => part.startBalance),
    days,
    fixed: parts.flatMap((part) => part.fixed),
    income: parts.flatMap((part) => part.income),
    variable: {
      daily: sumOf(parts, (part) => part.variable.daily),
      total: sumOf(parts, (part) => part.variable.total),
    },
    buffer: { monthly: sumOf(parts, (part) => part.buffer.monthly) },
    transfer: { monthly: sumOf(parts, (part) => part.transfer.monthly) },
    fixedTotal: sumOf(parts, (part) => part.fixedTotal),
    monthlyTotal: sumOf(parts, (part) => part.monthlyTotal),
    path,
    low,
    end: path.at(-1),
    scenarios,
    accounts: parts.length,
  };
}

export function buildForecast(records, { today, days = FORECAST_DAYS, internal } = {}) {
  const usable = (records || []).filter((rec) => rec && rec.time instanceof Date);
  if (!usable.length) return null;
  const end = today || latestBalanceDate(usable);
  if (!end) return null;

  const parts = groupBySource(usable)
    .map((group) => forecastOne(group, { today: end, days, internal }))
    .filter(Boolean);
  if (!parts.length) return null;
  return parts.length === 1 ? parts[0] : mergeForecasts(parts);
}

// 实际余额：当天最后一笔带余额的流水结算后的余额；没有流水的日子沿用前一天
function actualPathOf(records, forecast) {
  const balanceByDay = new Map();
  for (const rec of [...records].sort((a, b) => a.time - b.time)) {
    if (balanceOf(rec) !== null) balanceByDay.set(dayKey(rec.time), round2(balanceOf(rec)));
  }
  let running = forecast.startBalance;
  return forecast.path.map((row) => {
    if (balanceByDay.has(row.date)) running = balanceByDay.get(row.date);
    return { date: row.date, balance: running };
  });
}

// 回测：挑出数据里「上一个完整自然月」——最后一天是月末就把这个月当上月，
// 否则取前一个月——把模型退到上月末，只用当时能看到的流水预测整个上月。
// 对比的是「结算余额」而不是「花了多少」：余额是流水结算后的真金白银，
// 房租算不算消费、转账怎么归类都不影响它。
export function backtestForecast(records, { internal } = {}) {
  const usable = (records || []).filter((rec) => rec && rec.time instanceof Date);
  const anchor = latestBalanceDate(usable);
  if (!anchor) return null;

  // 月末那天算「整月已结束」，用当月；否则用前一个月
  const anchorMonthEnd = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
  const isCompleteMonth = anchor.getDate() === anchorMonthEnd.getDate();
  const start = new Date(anchor.getFullYear(), anchor.getMonth() - (isCompleteMonth ? 0 : 1), 1);
  const end = new Date(start.getFullYear(), start.getMonth() + 1, 0);
  const days = end.getDate();
  const trainEnd = shift(start, -1);
  // 窗口那个月必须真的有流水，否则整个月都是「沿用前一天」的假数据
  if (!usable.some((rec) => rec.time >= start && rec.time < shift(end, 1))) return null;

  // 多张卡各推各的余额链，实际余额也各算各的，最后逐日相加；单卡余额不能跨卡混成一条。
  const parts = [];
  for (const group of groupBySource(usable)) {
    const forecast = forecastOne(group, { today: trainEnd, days, internal });
    if (!forecast) continue;
    parts.push({ forecast, actual: actualPathOf(group, forecast) });
  }
  if (!parts.length) return null;

  const rows = Array.from({ length: days }, (_, index) => {
    const lean = sumOf(parts, (part) => part.forecast.scenarios.find((item) => item.key === 'lean').path[index].balance);
    const high = sumOf(parts, (part) => part.forecast.scenarios.find((item) => item.key === 'high').path[index].balance);
    return {
      date: parts[0].forecast.path[index].date,
      upper: lean, // 省着花：余额上限
      base: sumOf(parts, (part) => part.forecast.path[index].balance),
      lower: high, // 继续大手：余额下限
      actual: sumOf(parts, (part) => part.actual[index].balance),
    };
  });
  const last = rows.at(-1);
  const lowPlanned = rows.reduce((min, row) => (row.base < min.base ? row : min), rows[0]);
  const lowActual = rows.reduce((min, row) => (row.actual < min.actual ? row : min), rows[0]);

  return {
    startDate: dayKey(start),
    endDate: dayKey(end),
    startBalance: sumOf(parts, (part) => part.forecast.startBalance),
    rows,
    accounts: parts.length,
    end: { date: last.date, from: last.lower, to: last.upper, base: last.base, actual: last.actual },
    low: {
      planned: { date: lowPlanned.date, balance: lowPlanned.base },
      actual: { date: lowActual.date, balance: lowActual.actual },
    },
  };
}