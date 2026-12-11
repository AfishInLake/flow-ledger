import { sourceText } from './sources.js';
import { classifyIncome } from './income.js';
import { displaySubcategory, groupIdOf, groupNameOf, isNeutralRecord } from './taxonomy.js';
import {
  ensureRefundLinks,
  expenseGrossOf,
  expenseNetOf,
  refundIncomeOf,
} from './refunds.js';

export const DEFAULT_SCOPE = { transfers: 'none', refundsOffset: true };

const r2 = (n) => Math.round(n * 100) / 100;
const pad2 = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const monthKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

function transferIncluded(rec, scope) {
  if (!isNeutralRecord(rec)) return true;
  if (scope.transfers === 'all') return true;
  if (scope.transfers === 'income') return rec.direction === 'income';
  // 银行卡视角：转出去的钱就是花掉了（充进微信/支付宝再去消费），转入（提现回来）仍不当收入
  if (scope.transfers === 'expense') return rec.direction === 'expense';
  return false;
}

export function expenseAmountOf(rec, scope = DEFAULT_SCOPE) {
  if (!rec || rec.excludedFromSpend || !transferIncluded(rec, scope)) return 0;
  return scope.refundsOffset ? expenseNetOf(rec) : expenseGrossOf(rec);
}

function normalIncomeOf(rec, scope) {
  if (!rec || rec.isRefund || rec.voided || rec.excludedFromSpend || rec.direction !== 'income') return 0;
  // 工资标签压过分类：老数据分类还停在资金流转，也不能把发进来的工资漏掉
  if ((rec.tags || []).includes('工资')) return r2(rec.amount);
  return transferIncluded(rec, scope) ? r2(rec.amount) : 0;
}

function incomeOf(rec, scope) {
  if (!rec) return 0;
  if (rec.isRefund) return refundIncomeOf(rec, scope);
  return normalIncomeOf(rec, scope);
}

export function computeTotals(records, scope = DEFAULT_SCOPE) {
  const rows = ensureRefundLinks(records);
  let income = 0;
  let expense = 0;
  let refund = 0;
  let refundMatched = 0;
  let refundUnmatched = 0;
  let refundExcluded = 0;
  let neutralExpense = 0;
  let neutralIncome = 0;
  let count = 0;
  let cashIn = 0;
  let cashOut = 0;
  const times = [];

  for (const rec of rows) {
    if (rec.isRefund) cashIn += rec.amount;
    else if (rec.direction === 'income') cashIn += rec.amount;
    else if (rec.direction === 'expense') cashOut += rec.amount;

    if (rec.isRefund) {
      refund += rec.amount;
      if (rec.refundMatched) refundMatched += rec.amount;
      else refundUnmatched += rec.amount;
      income += refundIncomeOf(rec, scope);
      continue;
    }

    if (!rec.isRefund && !rec.voided && (rec.direction === 'expense' || rec.direction === 'income')) {
      times.push(rec.time);
    }

    if (rec.voided && rec.direction === 'expense') refundExcluded += rec.amount;

    const exp = expenseAmountOf(rec, scope);
    const inc = normalIncomeOf(rec, scope);
    if (exp > 0) {
      expense += exp;
      count++;
    }
    if (inc > 0) {
      income += inc;
      count++;
    }
    if (isNeutralRecord(rec) && !rec.voided && !rec.isRefund && !rec.excludedFromSpend && !transferIncluded(rec, scope)) {
      if (rec.direction === 'expense') neutralExpense += rec.amount;
      if (rec.direction === 'income') neutralIncome += rec.amount;
    }
  }

  const start = times.length ? new Date(Math.min(...times)) : null;
  const end = times.length ? new Date(Math.max(...times)) : null;
  const days = start && end ? Math.max(1, Math.round((end - start) / 86400000) + 1) : 0;
  const cashIncome = r2(cashIn);
  const cashExpense = r2(cashOut);

  return {
    income: r2(income),
    expense: r2(expense),
    refund: r2(refund),
    refundMatched: r2(refundMatched),
    refundUnmatched: r2(refundUnmatched),
    refundExcluded: r2(refundExcluded),
    balance: r2(income - expense),
    cashFlow: {
      income: cashIncome,
      expense: cashExpense,
      balance: r2(cashIncome - cashExpense),
    },
    count,
    days,
    avgDaily: days ? r2(expense / days) : 0,
    neutralExpense: r2(neutralExpense),
    neutralIncome: r2(neutralIncome),
    start,
    end,
  };
}

function monthBuckets(records, scope) {
  const map = new Map();
  for (const rec of records) {
    const exp = expenseAmountOf(rec, scope);
    const inc = incomeOf(rec, scope);
    if (!exp && !inc) continue;
    const key = monthKey(rec.time);
    const bucket = map.get(key) || { income: 0, expense: 0, count: 0 };
    bucket.income += inc;
    bucket.expense += exp;
    if (exp > 0) bucket.count++;
    map.set(key, bucket);
  }
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
}

function daySpanByMonth(records) {
  const map = new Map();
  for (const rec of records) {
    const key = monthKey(rec.time);
    const day = rec.time.getDate();
    const span = map.get(key) || { first: day, last: day };
    span.first = Math.min(span.first, day);
    span.last = Math.max(span.last, day);
    map.set(key, span);
  }
  return map;
}

export function monthlyRows(records, scope = DEFAULT_SCOPE) {
  const rows = ensureRefundLinks(records);
  const buckets = monthBuckets(rows, scope);
  const total = buckets.reduce((sum, [, b]) => sum + b.expense, 0) || 1;
  const spans = daySpanByMonth(rows);
  return buckets.map(([month, b]) => {
    const [year, monthNo] = month.split('-').map(Number);
    const daysInMonth = new Date(year, monthNo, 0).getDate();
    const span = spans.get(month) || { first: 1, last: daysInMonth };
    return {
      month,
      label: `${Number(month.slice(5))}月`,
      income: r2(b.income),
      expense: r2(b.expense),
      balance: r2(b.income - b.expense),
      count: b.count,
      share: b.expense / total,
      partial: span.first > 1 || span.last < daysInMonth,
      fromDay: span.first,
      throughDay: span.last,
      daysInMonth,
    };
  });
}

export function dailyRows(records, scope = DEFAULT_SCOPE) {
  const rows = ensureRefundLinks(records);
  if (!rows.length) return [];

  const map = new Map();
  for (const rec of rows) {
    const exp = expenseAmountOf(rec, scope);
    const inc = incomeOf(rec, scope);
    if (!exp && !inc) continue;
    const key = dayKey(rec.time);
    const bucket = map.get(key) || { date: key, expense: 0, income: 0, count: 0 };
    bucket.expense += exp;
    bucket.income += inc;
    if (exp > 0) bucket.count++;
    map.set(key, bucket);
  }

  const times = rows.map((rec) => rec.time.getTime());
  const start = startOfDay(new Date(Math.min(...times)));
  const end = startOfDay(new Date(Math.max(...times)));
  const out = [];
  let cursor = start;
  let index = 0;
  while (cursor <= end) {
    const key = dayKey(cursor);
    const row = map.get(key) || { date: key, expense: 0, income: 0, count: 0 };
    const window = out.slice(-6).concat(row);
    const ma7 = window.reduce((sum, item) => sum + item.expense, 0) / Math.min(7, index + 1);
    out.push({ ...row, expense: r2(row.expense), income: r2(row.income), ma7: r2(ma7) });
    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1);
    index++;
  }
  return out;
}

export function cumulativeRows(records, scope = DEFAULT_SCOPE) {
  let acc = 0;
  return dailyRows(records, scope).map((row) => {
    acc += row.income - row.expense;
    return { date: row.date, value: r2(acc) };
  });
}

// 每天 × 分类：看「这一天到底花在哪些地方」
export function dailyCategoryRows(records, scope = DEFAULT_SCOPE) {
  const rows = ensureRefundLinks(records);
  if (!rows.length) return [];

  const map = new Map();
  for (const rec of rows) {
    const amount = expenseAmountOf(rec, scope);
    if (!amount) continue;
    const key = dayKey(rec.time);
    const bucket = map.get(key) || { date: key, total: 0, parts: new Map() };
    bucket.total += amount;
    const categoryName = groupNameOf(rec);
    bucket.parts.set(categoryName, (bucket.parts.get(categoryName) || 0) + amount);
    map.set(key, bucket);
  }

  const times = rows.map((rec) => rec.time.getTime());
  const start = startOfDay(new Date(Math.min(...times)));
  const end = startOfDay(new Date(Math.max(...times)));
  const out = [];
  let cursor = start;
  while (cursor <= end) {
    const key = dayKey(cursor);
    const bucket = map.get(key);
    out.push({
      date: key,
      total: r2(bucket ? bucket.total : 0),
      parts: bucket ? Object.fromEntries([...bucket.parts].map(([name, amount]) => [name, r2(amount)])) : {},
    });
    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1);
  }
  return out;
}

function expenseRows(records, scope) {
  const map = new Map();
  for (const rec of records) {
    const amount = expenseAmountOf(rec, scope);
    if (!amount) continue;
    const categoryName = groupNameOf(rec);
    const b = map.get(categoryName) || { name: categoryName, amount: 0, count: 0 };
    b.amount += amount;
    b.count++;
    map.set(categoryName, b);
  }
  return [...map.values()];
}

export function categoryRows(records, scope = DEFAULT_SCOPE) {
  const rows = expenseRows(ensureRefundLinks(records), scope);
  const total = rows.reduce((sum, row) => sum + row.amount, 0) || 1;
  return rows
    .map((row) => ({ ...row, amount: r2(row.amount), share: row.amount / total }))
    .sort((a, b) => b.amount - a.amount);
}

export function incomeRows(records, scope = DEFAULT_SCOPE) {
  const map = new Map();
  for (const rec of ensureRefundLinks(records)) {
    const amount = incomeOf(rec, scope);
    if (!amount) continue;
    const name = classifyIncome(rec);
    const row = map.get(name) || { name, amount: 0, count: 0 };
    row.amount += amount;
    row.count++;
    map.set(name, row);
  }
  const total = [...map.values()].reduce((sum, row) => sum + row.amount, 0) || 1;
  return [...map.values()]
    .map((row) => ({ ...row, amount: r2(row.amount), share: row.amount / total }))
    .sort((a, b) => b.amount - a.amount);
}

export function subcategoryRows(records, scope = DEFAULT_SCOPE, groupId = '') {
  const map = new Map();
  for (const rec of ensureRefundLinks(records)) {
    const amount = expenseAmountOf(rec, scope);
    if (!amount || groupIdOf(rec) !== groupId) continue;
    const name = displaySubcategory(rec);
    const row = map.get(name) || { name, amount: 0, count: 0 };
    row.amount += amount;
    row.count++;
    map.set(name, row);
  }
  const total = [...map.values()].reduce((sum, row) => sum + row.amount, 0) || 1;
  return [...map.values()]
    .map((row) => ({ ...row, amount: r2(row.amount), share: row.amount / total }))
    .sort((a, b) => b.amount - a.amount);
}

export function counterpartyRows(records, scope = DEFAULT_SCOPE, limit = 20) {
  const map = new Map();
  for (const rec of ensureRefundLinks(records)) {
    const amount = expenseAmountOf(rec, scope);
    if (!amount) continue;
    const key = rec.counterparty || '(空)';
    const b = map.get(key) || { name: key, amount: 0, count: 0 };
    b.amount += amount;
    b.count++;
    map.set(key, b);
  }
  const total = [...map.values()].reduce((sum, row) => sum + row.amount, 0) || 1;
  return [...map.values()]
    .map((row) => ({ ...row, amount: r2(row.amount), share: row.amount / total }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, limit);
}

export function methodRows(records, scope = DEFAULT_SCOPE) {
  const map = new Map();
  for (const rec of ensureRefundLinks(records)) {
    const amount = expenseAmountOf(rec, scope);
    if (!amount) continue;
    const key = rec.method || '(空)';
    const b = map.get(key) || { name: key, amount: 0, count: 0 };
    b.amount += amount;
    b.count++;
    map.set(key, b);
  }
  const total = [...map.values()].reduce((sum, row) => sum + row.amount, 0) || 1;
  return [...map.values()]
    .map((row) => ({ ...row, amount: r2(row.amount), share: row.amount / total }))
    .sort((a, b) => b.amount - a.amount);
}

export const WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

export function weekdayRows(records, scope = DEFAULT_SCOPE) {
  const buckets = WEEKDAYS.map((name) => ({ name, amount: 0, count: 0 }));
  for (const rec of ensureRefundLinks(records)) {
    const amount = expenseAmountOf(rec, scope);
    if (!amount) continue;
    const bucket = buckets[(rec.time.getDay() + 6) % 7];
    bucket.amount += amount;
    bucket.count++;
  }
  const total = buckets.reduce((sum, bucket) => sum + bucket.amount, 0) || 1;
  return buckets.map((bucket) => ({
    name: bucket.name,
    amount: r2(bucket.amount),
    count: bucket.count,
    avg: bucket.count ? r2(bucket.amount / bucket.count) : 0,
    share: bucket.amount / total,
  }));
}

const AMOUNT_BUCKETS = [
  { name: '20 元以下', short: '≤20', min: 0, max: 20 },
  { name: '20–50 元', short: '20–50', min: 20, max: 50 },
  { name: '50–100 元', short: '50–100', min: 50, max: 100 },
  { name: '100–300 元', short: '100–300', min: 100, max: 300 },
  { name: '300–1000 元', short: '300–1000', min: 300, max: 1000 },
  { name: '1000 元以上', short: '>1000', min: 1000, max: Infinity },
];

export function amountBucketRows(records, scope = DEFAULT_SCOPE) {
  const buckets = AMOUNT_BUCKETS.map((bucket) => ({ name: bucket.name, short: bucket.short, amount: 0, count: 0 }));
  for (const rec of ensureRefundLinks(records)) {
    const amount = expenseAmountOf(rec, scope);
    if (!amount) continue;
    const index = AMOUNT_BUCKETS.findIndex((bucket) => amount >= bucket.min && amount < bucket.max);
    if (index < 0) continue;
    buckets[index].amount += amount;
    buckets[index].count++;
  }
  const totalAmount = buckets.reduce((sum, bucket) => sum + bucket.amount, 0) || 1;
  const totalCount = buckets.reduce((sum, bucket) => sum + bucket.count, 0) || 1;
  return buckets.map((bucket) => ({
    ...bucket,
    amount: r2(bucket.amount),
    share: bucket.amount / totalAmount,
    countShare: bucket.count / totalCount,
  }));
}

const HOUR_SEGMENTS = [
  { name: '凌晨 0–6 点', from: 0, to: 6 },
  { name: '早上 6–9 点', from: 6, to: 9 },
  { name: '上午 9–12 点', from: 9, to: 12 },
  { name: '中午 12–14 点', from: 12, to: 14 },
  { name: '下午 14–18 点', from: 14, to: 18 },
  { name: '傍晚 18–22 点', from: 18, to: 22 },
  { name: '深夜 22–24 点', from: 22, to: 24 },
];

export function hourRows(records, scope = DEFAULT_SCOPE) {
  const buckets = HOUR_SEGMENTS.map((segment) => ({ name: segment.name, amount: 0, count: 0 }));
  for (const rec of ensureRefundLinks(records)) {
    const amount = expenseAmountOf(rec, scope);
    if (!amount || rec.timeKnown === false) continue;
    const hour = rec.time.getHours();
    const index = HOUR_SEGMENTS.findIndex((segment) => hour >= segment.from && hour < segment.to);
    if (index < 0) continue;
    buckets[index].amount += amount;
    buckets[index].count++;
  }
  const total = buckets.reduce((sum, bucket) => sum + bucket.amount, 0) || 1;
  return buckets.map((bucket) => ({
    ...bucket,
    amount: r2(bucket.amount),
    share: bucket.amount / total,
    avg: bucket.count ? r2(bucket.amount / bucket.count) : 0,
  }));
}

export function topExpenseRecords(records, scope = DEFAULT_SCOPE, limit = 5) {
  return ensureRefundLinks(records)
    .filter((rec) => expenseAmountOf(rec, scope) > 0)
    .sort((a, b) => expenseAmountOf(b, scope) - expenseAmountOf(a, scope))
    .slice(0, limit);
}

const largest = (records, direction, scope, limit) =>
  records
    .filter((rec) => {
      if (direction === 'expense') return expenseAmountOf(rec, scope) > 0;
      return normalIncomeOf(rec, scope) > 0;
    })
    .sort((a, b) => (direction === 'expense' ? expenseAmountOf(b, scope) - expenseAmountOf(a, scope) : b.amount - a.amount))
    .slice(0, limit);

export function topRecords(records, scope = DEFAULT_SCOPE, limit = 5) {
  const rows = ensureRefundLinks(records);
  return {
    expense: largest(rows, 'expense', scope, limit),
    income: largest(rows, 'income', scope, limit),
  };
}

const balanceOf = (rec) => {
  const balance = rec.raw && rec.raw.balance;
  return typeof balance === 'number' && balance > 0 ? r2(balance) : null;
};

export function balanceRows(records) {
  // 每张卡每天只留当天最后一笔余额；同一张卡的余额不能和别的卡接成一条链
  const bySource = balanceDays(records);

  // 按天汇总：某张卡当天没交易就沿用上一次已知余额，曲线才是「几张卡合计」
  const byDay = new Map();
  for (const [source, days] of bySource) {
    for (const [day, item] of days) {
      if (!byDay.has(day)) byDay.set(day, {});
      byDay.get(day)[source] = item.balance;
    }
  }
  const lastKnown = {};
  return [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, values]) => {
      Object.assign(lastKnown, values);
      const balance = r2(Object.values(lastKnown).reduce((sum, value) => sum + value, 0));
      return { date, balance };
    });
}

// 按来源、按天归组：balance 是当天收盘余额，net 是当天进出净额（区间结余要用它还原期初）
function balanceDays(records) {
  const bySource = new Map();
  for (const rec of ensureRefundLinks(records)) {
    const balance = balanceOf(rec);
    if (balance === null) continue;
    const source = rec.source || 'bank';
    const signed = rec.direction === 'income' ? rec.amount : rec.direction === 'expense' ? -rec.amount : 0;
    if (!bySource.has(source)) bySource.set(source, new Map());
    const days = bySource.get(source);
    const key = dayKey(rec.time);
    const kept = days.get(key);
    if (!kept) {
      days.set(key, { time: rec.time, balance, seq: rec.raw && typeof rec.raw.seq === 'number' ? rec.raw.seq : null, net: signed });
      continue;
    }
    kept.net += signed;
    const seq = rec.raw && typeof rec.raw.seq === 'number' ? rec.raw.seq : null;
    const sameMoment = rec.time.getTime() === kept.time.getTime();
    const later = rec.time > kept.time ||
      (sameMoment && (typeof seq === 'number' && typeof kept.seq === 'number' ? seq > kept.seq : true));
    if (later) {
      kept.time = rec.time;
      kept.balance = balance;
      kept.seq = seq;
    }
  }
  for (const days of bySource.values()) {
    for (const item of days.values()) item.net = r2(item.net);
  }
  return bySource;
}

// 区间结余：期初 = 第一天收盘余额 - 当天净额（把当天已发生的交易还原掉）；
// 期末 = 最后一天收盘余额。多张卡各自还原再相加，转账/退款都算在净额里。
// allRecords 是全量流水：区间内没交易的卡，余额不能从合计里消失，沿用区间前最后一笔；
// 区间之后才发生的交易不能算进来，否则自选区间的期末会跳到最新余额
export function balanceSpan(records, allRecords) {
  const bySource = balanceDays(records);
  if (!bySource.size) return null;
  const sortedKeys = (days) => [...days.keys()].sort((a, b) => a.localeCompare(b));
  const scopedDays = [...bySource.values()].flatMap(sortedKeys).sort((a, b) => a.localeCompare(b));
  const firstDay = scopedDays[0];
  const full = allRecords ? balanceDays(allRecords) : bySource;
  let start = 0;
  let end = 0;
  for (const [source, days] of full) {
    if (!bySource.has(source)) {
      // 本期没有交易：只认区间开始前最后一笔余额，区间后的不算
      const carried = sortedKeys(days).filter((key) => key < firstDay).at(-1);
      if (carried) {
        const balance = days.get(carried).balance;
        start += balance;
        end += balance;
      }
      continue;
    }
    const scopedKeys = sortedKeys(bySource.get(source));
    const first = bySource.get(source).get(scopedKeys[0]);
    const last = bySource.get(source).get(scopedKeys.at(-1));
    start += first.balance - first.net;
    end += last.balance;
  }
  start = r2(start);
  end = r2(end);
  return { start, end, change: r2(end - start), startDate: scopedDays[0], endDate: scopedDays.at(-1) };
}

export function filterRecords(records, filters = {}) {
  const kw = (filters.keyword || '').trim().toLowerCase();
  const from = filters.from ? new Date(`${filters.from}T00:00:00`) : null;
  const to = filters.to ? new Date(`${filters.to}T23:59:59`) : null;
  return ensureRefundLinks(records).filter((rec) => {
    if (filters.source && rec.source !== filters.source) return false;
    if (filters.direction && rec.direction !== filters.direction) return false;
    if (filters.category && groupNameOf(rec) !== filters.category && rec.category !== filters.category) return false;
    if (filters.subcategory && displaySubcategory(rec) !== filters.subcategory) return false;
    if (from && rec.time < from) return false;
    if (to && rec.time > to) return false;
    if (filters.min != null && rec.amount < Number(filters.min)) return false;
    if (filters.max != null && rec.amount > Number(filters.max)) return false;
    if (filters.tags) {
      const tags = rec.tags || [];
      if (!tags.includes(filters.tags)) return false;
    }
    if (filters.exclude === 'yes' && !rec.excludedFromSpend) return false;
    if (filters.exclude === 'no' && rec.excludedFromSpend) return false;
    if (filters.refundUnmatched && !(rec.isRefund && !rec.refundMatched)) return false;
    if (kw) {
      const text = `${rec.counterparty} ${rec.item} ${groupNameOf(rec)} ${displaySubcategory(rec)} ${rec.status} ${(rec.tags || []).join(' ')} ${rec.note || ''}`.toLowerCase();
      if (!text.includes(kw)) return false;
    }
    return true;
  });
}

export function exportRows(records) {
  const header = ['时间', '来源', '收/支', '金额', '分类', '小类', '交易对方', '商品说明', '支付方式', '状态', '单号', '标签', '备注', '是否计入个人支出'];
  const dirLabel = { expense: '支出', income: '收入', neutral: '不计收支' };
  const rows = ensureRefundLinks(records).map((rec) => [
    rec.timeKnown === false
      ? dayKey(rec.time)
      : `${dayKey(rec.time)} ${pad2(rec.time.getHours())}:${pad2(rec.time.getMinutes())}:${pad2(rec.time.getSeconds())}`,
    sourceText(rec.source),
    rec.isRefund ? '退款' : dirLabel[rec.direction],
    rec.amount,
    rec.isRefund ? '退款' : groupNameOf(rec),
    rec.isRefund ? '' : displaySubcategory(rec),
    rec.counterparty,
    rec.item,
    rec.method,
    rec.status,
    rec.id,
    (rec.tags || []).join('/'),
    rec.note || '',
    rec.excludedFromSpend ? '否' : '是',
  ]);
  return { header, rows };
}