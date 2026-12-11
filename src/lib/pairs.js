// 账单配对：把「同一笔钱来回」的两条记录认成一对。
// 卡间互转只给候选，用户确认后才抵消；退款由 linkRefunds 自动配，可解除、可手动补配。
// 所有状态按「来源:单号」存本机，账单重导入后单号不变，配对仍然有效。
const DAY = 86400000;
const round2 = (n) => Math.round(n * 100) / 100;

export const PAIRS_VERSION = 1;
export const PAIRS_KEY = 'flow-ledger:bill-pairs';

// 卡间互转：隔天到账最常见，节假日宽限到 3 天；金额差覆盖手续费和「留一点在转出卡」
const TRANSFER_WINDOW_DAYS = 3;
const TRANSFER_AMOUNT_TOLERANCE = 0.05;
const TRANSFER_AMOUNT_FLOOR = 100;

const STATUSES = new Set(['confirmed', 'ignored', 'suggested']);
const KINDS = new Set(['transfer', 'refund']);

const keyOf = (rec) => `${rec?.source || ''}:${rec?.id || ''}`;
export const recordKeyOf = keyOf;
const dayOf = (date) => Math.floor(new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() / DAY);
const nameOf = (rec) => String(rec?.counterparty || '').trim();

// 配对 key 用控制字符拼接：建行单号本身是「日期|金额|余额」，用竖线切不对
const PAIR_SEP = '\u0001';
export const pairKeyOf = (outKey, inKey) => `${outKey}${PAIR_SEP}${inKey}`;
// 从第一个分隔符切开，单号里带什么字符都不影响
export const splitPairKey = (key) => {
  const text = String(key);
  const index = text.indexOf(PAIR_SEP);
  if (index <= 0 || index === text.length - 1) return null;
  return [text.slice(0, index), text.slice(index + 1)];
};

export const isTransferPair = (rec) => rec?.categoryId === 'money';

const emptyPairs = () => ({ v: PAIRS_VERSION, items: {} });

// localStorage 里的旧数据、手改数据都可能带脏值，读出来先过一遍
export function normalizePairs(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      return emptyPairs();
    }
  }
  if (!data || typeof data !== 'object' || !data.items || typeof data.items !== 'object' || Array.isArray(data.items)) {
    return emptyPairs();
  }
  const items = {};
  for (const [key, value] of Object.entries(data.items)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const parts = splitPairKey(key);
    if (!parts) continue;
    if (!STATUSES.has(value.status) || !KINDS.has(value.kind)) continue;
    items[key] = { status: value.status, kind: value.kind };
  }
  return { v: PAIRS_VERSION, items };
}

export function loadPairs(storage = globalThis.localStorage) {
  try {
    return normalizePairs(storage?.getItem(PAIRS_KEY));
  } catch {
    return emptyPairs();
  }
}

export function savePairs(state, storage = globalThis.localStorage) {
  try {
    storage?.setItem(PAIRS_KEY, JSON.stringify(normalizePairs(state)));
  } catch {
    /* 隐私模式下不记忆 */
  }
}

export function statusOf(state, outKey, inKey) {
  return state?.items?.[pairKeyOf(outKey, inKey)]?.status || null;
}

// 确认过的卡间互转：两条记录都要从预测的收支里剔除
export function confirmedInternalKeys(state) {
  const keys = new Set();
  for (const [key, item] of Object.entries(state?.items || {})) {
    if (item.status !== 'confirmed' || item.kind !== 'transfer') continue;
    const parts = splitPairKey(key);
    if (!parts) continue;
    keys.add(parts[0]);
    keys.add(parts[1]);
  }
  return keys;
}

export function ignoredPairKeys(state) {
  const keys = new Set();
  for (const [key, item] of Object.entries(state?.items || {})) {
    if (item.status === 'ignored') keys.add(key);
  }
  return keys;
}

// 确认过的退款配对交给 linkRefunds 强制配对（可以跨来源、跨对方）
export function confirmedRefundPairs(state) {
  const list = [];
  for (const [key, item] of Object.entries(state?.items || {})) {
    if (item.status !== 'confirmed' || item.kind !== 'refund') continue;
    const parts = splitPairKey(key);
    if (!parts) continue;
    list.push({ outKey: parts[0], inKey: parts[1] });
  }
  return list;
}

// 卡间互转候选：两张卡、方向相反、对方同名、3 天内到账、金额只少不多。
// 消费/工资/退款不属于资金流转，根本进不了池子；宁可不配，也不瞎配。
export function detectTransferPairs(records) {
  const list = (records || []).filter((rec) => rec && rec.time instanceof Date && rec.amount > 0);
  const outgoing = list.filter((rec) => rec.direction === 'expense' && isTransferPair(rec));
  const incoming = list.filter((rec) => rec.direction === 'income' && isTransferPair(rec));
  const usedIn = new Set();
  const usedOut = new Set();
  const candidates = [];

  for (const out of outgoing) {
    for (const within of incoming) {
      if (within.source === out.source) continue;
      if (nameOf(within) !== nameOf(out)) continue;
      const days = dayOf(within.time) - dayOf(out.time);
      if (days < 0 || days > TRANSFER_WINDOW_DAYS) continue;
      const diff = round2(out.amount - within.amount);
      if (diff < 0) continue;
      const tolerance = Math.max(TRANSFER_AMOUNT_FLOOR, out.amount * TRANSFER_AMOUNT_TOLERANCE);
      if (diff > tolerance) continue;
      candidates.push({ out, within, days, diff });
    }
  }

  // 金额最接近的先配；一笔只能配一次
  candidates.sort((a, b) => a.diff - b.diff || a.days - b.days || a.out.time - b.out.time);
  const pairs = [];
  for (const item of candidates) {
    const outKey = keyOf(item.out);
    const inKey = keyOf(item.within);
    if (usedOut.has(outKey) || usedIn.has(inKey)) continue;
    usedOut.add(outKey);
    usedIn.add(inKey);
    pairs.push({
      kind: 'transfer',
      outKey,
      inKey,
      out: item.out,
      in: item.within,
      amount: round2(item.out.amount),
      inAmount: round2(item.within.amount),
      days: item.days,
      outSource: item.out.source || '',
      inSource: item.within.source || '',
      name: nameOf(item.out),
    });
  }
  return pairs.sort((a, b) => a.out.time - b.out.time || a.in.time - b.in.time);
}

// 从 linkRefunds 的结果里提取退款对：原单在前、退款在后
export function refundPairsOf(records) {
  const byKey = new Map((records || []).map((rec) => [keyOf(rec), rec]));
  const pairs = [];
  for (const rec of records || []) {
    if (!rec || !rec.isRefund || !rec.refundMatched || !rec.refundOfId) continue;
    const original = byKey.get(`${rec.source || ''}:${rec.refundOfId}`);
    if (!original) continue;
    pairs.push({
      kind: 'refund',
      outKey: keyOf(original),
      inKey: keyOf(rec),
      out: original,
      in: rec,
      amount: round2(original.amount),
      refundAmount: round2(rec.amount),
      refundedTotal: round2(original.refundedAmount || 0),
      days: Math.max(0, dayOf(rec.time) - dayOf(original.time)),
      source: original.source || '',
      name: nameOf(original),
      // 自动配上的默认已经抵消；手动确认的也是抵消
      auto: true,
    });
  }
  return pairs.sort((a, b) => a.out.time - b.out.time);
}

// 手动配对：随便选两笔，方向必须相反。选了退款行就按退款冲减，否则按内部转账。
export function manualPairOf(first, second) {
  if (!first || !second) return null;
  if (first.direction !== 'expense' && first.direction !== 'income') return null;
  if (second.direction !== 'expense' && second.direction !== 'income') return null;
  if (first.direction === second.direction) return null;
  const out = first.direction === 'expense' ? first : second;
  const within = first.direction === 'expense' ? second : first;
  return {
    kind: within.isRefund ? 'refund' : 'transfer',
    outKey: keyOf(out),
    inKey: keyOf(within),
    out,
    in: within,
  };
}