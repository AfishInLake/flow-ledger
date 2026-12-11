import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pairKeyOf,
  normalizePairs,
  statusOf,
  detectTransferPairs,
  refundPairsOf,
  confirmedInternalKeys,
  confirmedRefundPairs,
} from '../src/lib/pairs.js';
import { linkRefunds } from '../src/lib/refunds.js';

const at = (text) => new Date(`${text}T12:00:00`);

// 银行记录：带来源、资金流转分类和余额，跨卡配对只看这些
function bank(overrides = {}) {
  return {
    id: overrides.id || 'x',
    source: 'cmb',
    time: at('2026-09-15'),
    direction: 'expense',
    amount: 7500,
    category: '资金流转',
    categoryId: 'money',
    counterparty: '王小明',
    item: '转账',
    isRefund: false,
    raw: { balance: 10000 },
    ...overrides,
  };
}

const out = (overrides) => bank({ direction: 'expense', ...overrides });
const income = (overrides) => bank({ direction: 'income', ...overrides });

test('跨卡转出转入：金额相同、隔天到账，识别成一对候选', () => {
  const pairs = detectTransferPairs([
    out({ id: 'o1', source: 'cmb' }),
    income({ id: 'i1', source: 'ccb', time: at('2026-09-16') }),
  ]);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].outKey, 'cmb:o1');
  assert.equal(pairs[0].inKey, 'ccb:i1');
  assert.equal(pairs[0].amount, 7500);
  assert.equal(pairs[0].days, 1);
});

test('消费对工资：金额相同也不候选，只有资金流转才进池子', () => {
  const pairs = detectTransferPairs([
    out({ id: 'o1', category: '购物', categoryId: 'shopping' }),
    income({ id: 'i1', source: 'ccb', category: '其他', categoryId: 'other' }),
  ]);
  assert.equal(pairs.length, 0);
});

test('同一张卡的转出转入不跨卡，不候选', () => {
  const pairs = detectTransferPairs([
    out({ id: 'o1', source: 'cmb' }),
    income({ id: 'i1', source: 'cmb', time: at('2026-09-16') }),
  ]);
  assert.equal(pairs.length, 0);
});

test('超过 3 天才到账不候选', () => {
  const pairs = detectTransferPairs([
    out({ id: 'o1' }),
    income({ id: 'i1', source: 'ccb', time: at('2026-09-19') }),
  ]);
  assert.equal(pairs.length, 0);
});

test('金额差超过 5% 且超过 100 元不候选', () => {
  const pairs = detectTransferPairs([
    out({ id: 'o1', amount: 7500 }),
    income({ id: 'i1', source: 'ccb', time: at('2026-09-16'), amount: 7000 }),
  ]);
  assert.equal(pairs.length, 0);
});

test('小额差额在 100 元内仍候选，覆盖手续费', () => {
  const pairs = detectTransferPairs([
    out({ id: 'o1', amount: 2000 }),
    income({ id: 'i1', source: 'ccb', time: at('2026-09-16'), amount: 1950 }),
  ]);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].amount, 2000);
});

test('转入比转出还多不候选', () => {
  const pairs = detectTransferPairs([
    out({ id: 'o1', amount: 2000 }),
    income({ id: 'i1', source: 'ccb', time: at('2026-09-16'), amount: 2001 }),
  ]);
  assert.equal(pairs.length, 0);
});

test('对方相同才候选：转给张三、收到李四的钱不配', () => {
  const pairs = detectTransferPairs([
    out({ id: 'o1', counterparty: '张三' }),
    income({ id: 'i1', source: 'ccb', time: at('2026-09-16'), counterparty: '李四' }),
  ]);
  assert.equal(pairs.length, 0);
});

test('一对一：一笔转出只能配一笔转入，优先最接近的金额', () => {
  const pairs = detectTransferPairs([
    out({ id: 'o1', amount: 2000 }),
    income({ id: 'i1', source: 'ccb', time: at('2026-09-16'), amount: 1990 }),
    income({ id: 'i2', source: 'boc', time: at('2026-09-16'), amount: 2000 }),
  ]);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].inKey, 'boc:i2');
});

test('退款对从自动配对结果里提取，原单在前、退款在后', () => {
  const records = linkRefunds([
    bank({ id: 'e1', source: 'ccb', category: '购物', categoryId: 'shopping', amount: 1999, item: '淘宝' }),
    bank({
      id: 'r1',
      source: 'ccb',
      direction: 'income',
      isRefund: true,
      category: '退款',
      categoryId: 'refund',
      amount: 1999,
      time: at('2026-09-18'),
      item: '淘宝退款',
    }),
  ]);
  const pairs = refundPairsOf(records);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].outKey, 'ccb:e1');
  assert.equal(pairs[0].inKey, 'ccb:r1');
  assert.equal(pairs[0].refundAmount, 1999);
});

test('配对状态存脏数据时不崩，只保留合法项', () => {
  const kept = pairKeyOf('cmb:o1', 'ccb:i1');
  const rejected = pairKeyOf('cmb:o2', 'ccb:i2');
  const ignored = pairKeyOf('cmb:o3', 'ccb:i3');
  const state = normalizePairs({
    v: 1,
    items: {
      [kept]: { status: 'confirmed', kind: 'transfer' },
      [rejected]: { status: 'maybe', kind: 'transfer' },
      [ignored]: { status: 'ignored', kind: 'refund' },
      bad: { status: 'confirmed' },
    },
  });
  assert.deepEqual(Object.keys(state.items).sort(), [kept, ignored].sort());
  assert.equal(state.items[kept].status, 'confirmed');
});

// 建行单号本身是「日期|金额|余额」，配对 key 不能用竖线拼，否则会被切错
test('单号里带竖线时，配对状态仍然能存取', () => {
  const outKey = 'ccb:2026-09-01|-62.68|4517.26';
  const inKey = 'ccb:2026-09-03|53.84|4412.22';
  const state = normalizePairs({
    v: 1,
    items: { [pairKeyOf(outKey, inKey)]: { status: 'ignored', kind: 'refund' } },
  });
  assert.equal(Object.keys(state.items).length, 1);
  assert.equal(statusOf(state, outKey, inKey), 'ignored');
  assert.deepEqual(
    confirmedRefundPairs({
      v: 1,
      items: { [pairKeyOf(outKey, inKey)]: { status: 'confirmed', kind: 'refund' } },
    }),
    [{ outKey, inKey }],
  );
});

test('只有确认过的转账配对照样抵消；忽略和待定的不算', () => {
  const state = normalizePairs({
    v: 1,
    items: {
      [pairKeyOf('cmb:o1', 'ccb:i1')]: { status: 'confirmed', kind: 'transfer' },
      [pairKeyOf('cmb:o2', 'ccb:i2')]: { status: 'ignored', kind: 'transfer' },
      [pairKeyOf('cmb:o3', 'ccb:i3')]: { status: 'suggested', kind: 'transfer' },
    },
  });
  const keys = confirmedInternalKeys(state);
  assert.deepEqual([...keys].sort(), ['ccb:i1', 'cmb:o1']);
});

test('确认过的退款配对按 out/in 顺序返回，供 linkRefunds 强制配对', () => {
  const state = normalizePairs({
    v: 1,
    items: {
      [pairKeyOf('cmb:e1', 'cmb:r1')]: { status: 'confirmed', kind: 'refund' },
      [pairKeyOf('cmb:e2', 'cmb:r2')]: { status: 'ignored', kind: 'refund' },
    },
  });
  assert.deepEqual(confirmedRefundPairs(state), [{ outKey: 'cmb:e1', inKey: 'cmb:r1' }]);
  assert.equal(pairKeyOf('cmb:e1', 'cmb:r1').split('\u0001').length, 2);
});