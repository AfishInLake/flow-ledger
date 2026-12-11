// 退款配对：把每笔退款挂到它冲减的原支出上。
// 微信/支付宝/银行的状态字段不统一，不能只靠“已退款”标记判断。
// 自动配对之外，用户可以手动确认（跨来源、跨对方）或解除某一对。
import { isNeutralCategory } from './taxonomy.js';
import { confirmedRefundPairs, ignoredPairKeys, pairKeyOf } from './pairs.js';

const DAY = 86400000;
const round2 = (n) => Math.round(n * 100) / 100;
const normalize = (text) => String(text || '').replace(/\s+/g, '').toLowerCase();
const INVALID_COUNTERPARTY = new Set(['', '/', '-', '—', '未知', '无']);

const keyOf = (rec) => `${rec.source}:${rec.id}`;
// 解析出来的记录都有单号；手工造的测试/导入数据可能没有，用序号兜底，
// 否则所有无 id 的记录会共用一个 key，配对照样能写串。
const keyer = (records) => {
  const indexOf = new Map(records.map((rec, index) => [rec, index]));
  return (rec) => `${rec.source || ''}:${rec.id ?? `#${indexOf.get(rec)}`}`;
};
const dayIndex = (date) => Math.floor(
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() / DAY,
);

function validCounterparty(text) {
  const value = normalize(text);
  return value !== '' && !INVALID_COUNTERPARTY.has(value);
}

function counterpartyScore(refundRecord, expenseRecord) {
  const refundName = normalize(refundRecord.counterparty);
  const expenseName = normalize(expenseRecord.counterparty);
  if (!validCounterparty(refundName) || !validCounterparty(expenseName)) return 0;
  if (refundName === expenseName) return 2;
  if (expenseName.includes(refundName) || refundName.includes(expenseName)) return 1;
  return -1;
}

// 同额优先，其次同对方、同日，再比日期距离；找不到就保持未匹配。
// pairs 里存着用户手动确认/解除的配对：确认的强制挂上，解除的自动跳过。
export function linkRefunds(records, pairs = null) {
  if (!Array.isArray(records) || records.length < 2) return records;
  const recKey = keyer(records);

  const patches = new Map();
  const patch = (rec, values) => {
    const key = recKey(rec);
    patches.set(key, { ...(patches.get(key) || {}), ...values });
  };
  const byKey = new Map(records.map((rec) => [recKey(rec), rec]));
  const refundedSoFar = (rec) => patches.get(recKey(rec))?.refundedAmount ?? rec.refundedAmount ?? 0;

  // 手动确认的配对先落：跨来源、跨对方都由用户负责，不再过自动规则
  const handledRefunds = new Set();
  for (const { outKey, inKey } of confirmedRefundPairs(pairs)) {
    const original = byKey.get(outKey);
    const income = byKey.get(inKey);
    if (!original || !income) continue;
    if (original.direction !== 'expense' || (income.direction !== 'income' && income.direction !== 'neutral')) continue;
    const refundedAmount = round2(refundedSoFar(original) + income.amount);
    const refundIds = [...(patches.get(outKey)?.refundIds || original.refundIds || []), income.id];
    patch(original, {
      refundedAmount,
      netAmount: round2(Math.max(0, original.amount - refundedAmount)),
      refundIds,
    });
    patch(income, { refundMatched: true, refundOfId: original.id, refundOfCategory: original.category });
    handledRefunds.add(inKey);
  }

  const expenses = records.filter(
    (rec) => rec && !rec.isRefund && rec.direction === 'expense',
  );
  const refunds = records.filter(
    (rec) => rec && rec.isRefund && !rec.refundOfId && !handledRefunds.has(recKey(rec)),
  );
  if (!expenses.length || !refunds.length) return applyPatches(records, patches);

  const remaining = new Map();
  for (const rec of expenses) {
    remaining.set(recKey(rec), round2(rec.amount - refundedSoFar(rec)));
  }

  const ignored = ignoredPairKeys(pairs);
  const ordered = [...refunds].sort((a, b) => a.time - b.time);
  for (const refundRecord of ordered) {
    const candidates = [];
    for (const expenseRecord of expenses) {
      if (expenseRecord.source !== refundRecord.source) continue;
      // 用户点过「不是」的配对，自动配对不再碰
      if (ignored.has(pairKeyOf(recKey(expenseRecord), recKey(refundRecord)))) continue;
      const left = remaining.get(recKey(expenseRecord));
      if (!(left >= refundRecord.amount - 0.01)) continue;

      const days = dayIndex(refundRecord.time) - dayIndex(expenseRecord.time);
      if (days < -2 || days > 60) continue;

      const cpScore = counterpartyScore(refundRecord, expenseRecord);
      if (cpScore < 0) continue;

      candidates.push({
        expenseRecord,
        amountExact: Math.abs(expenseRecord.amount - refundRecord.amount) <= 0.01 ? 1 : 0,
        cpScore,
        sameDay: days === 0 ? 1 : 0,
        voided: expenseRecord.voided ? 1 : 0,
        dateDistance: Math.abs(days),
        amountDistance: Math.abs(expenseRecord.amount - refundRecord.amount),
      });
    }
    if (!candidates.length) continue;

    candidates.sort(
      (a, b) =>
        b.amountExact - a.amountExact ||
        b.cpScore - a.cpScore ||
        b.sameDay - a.sameDay ||
        b.voided - a.voided ||
        a.dateDistance - b.dateDistance ||
        a.amountDistance - b.amountDistance,
    );
    const hit = candidates[0].expenseRecord;
    const refundedAmount = round2((patches.get(recKey(hit))?.refundedAmount || hit.refundedAmount || 0) + refundRecord.amount);
    const refundIds = [...(patches.get(recKey(hit))?.refundIds || hit.refundIds || []), refundRecord.id];
    remaining.set(recKey(hit), round2(remaining.get(recKey(hit)) - refundRecord.amount));

    patch(hit, {
      refundedAmount,
      netAmount: round2(Math.max(0, hit.amount - refundedAmount)),
      refundIds,
    });
    patch(refundRecord, {
      refundMatched: true,
      refundOfId: hit.id,
      refundOfCategory: hit.category,
    });
  }

  return applyPatches(records, patches);
}

function applyPatches(records, patches) {
  const recKey = keyer(records);
  let changed = false;
  const out = records.map((rec) => {
    const patch = patches.get(recKey(rec));
    // 已经处理过的记录不再重包，统计层靠 refundChecked 判断能不能跳过重跑
    if (!patch && rec.refundChecked) return rec;
    changed = true;
    return { ...rec, ...(patch || {}), refundChecked: true };
  });
  return changed ? out : records;
}

// 统计层可能直接拿到过滤后的数组，这里做一次幂等兜底。
// 已经按用户配对状态处理过的记录必须直接放行：重跑默认规则会把「解除」的配对复活。
const prepared = new WeakSet();
export function ensureRefundLinks(records) {
  if (!Array.isArray(records) || prepared.has(records)) return records;
  if (records.length && records.every((rec) => rec?.refundChecked)) return records;
  const next = linkRefunds(records);
  prepared.add(next);
  return next;
}

// 关闭“退款冲减”时，原单按全额计入；没有退款行的关闭订单永远不计。
export function expenseNetOf(rec) {
  if (!rec || rec.isRefund || rec.direction !== 'expense' || rec.excludedFromSpend) return 0;
  if (rec.voided && !(rec.refundedAmount > 0)) return 0;
  return round2(rec.netAmount ?? Math.max(0, rec.amount - (rec.refundedAmount || 0)));
}

export function expenseGrossOf(rec) {
  if (!rec || rec.isRefund || rec.direction !== 'expense' || rec.excludedFromSpend) return 0;
  if (rec.voided && !(rec.refundedAmount > 0)) return 0;
  return round2(rec.amount);
}

// 已匹配退款在“冲减”模式下不再算收入；未匹配退款是真实现金流入，必须保留。
// 关闭冲减时，只有原支出本来会被统计，退款才计收入，避免转账口径左右摇摆。
export function refundIncomeOf(rec, scope = { refundsOffset: true, transfers: 'none' }) {
  if (!rec || !rec.isRefund || rec.excludedFromSpend) return 0;
  if (scope.refundsOffset && rec.refundMatched) return 0;
  if (rec.refundMatched && rec.refundOfCategory && isNeutralCategory(rec.refundOfCategory)) {
    if (scope.transfers !== 'all') return 0;
  }
  return round2(rec.amount);
}