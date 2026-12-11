import { expenseAmountOf } from './stats.js';
import { ensureRefundLinks } from './refunds.js';
import { DEFAULT_BUCKETS, groupIdOf } from './taxonomy.js';

const r2 = (n) => Math.round(n * 100) / 100;
const PENDING_TAGS = ['给家人', '还朋友', '公司垫付'];

export function bucketOf(record, buckets = DEFAULT_BUCKETS) {
  const tags = record.tags || [];
  if (tags.includes('房租')) return 'rent';
  if (tags.includes('给家人')) return 'family';
  const groupId = groupIdOf(record);
  if (groupId === buckets.rent) return 'rent';
  if (groupId === buckets.family) return 'family';
  return 'living';
}

export function buildHomeSummary(records, scope, buckets = DEFAULT_BUCKETS) {
  // 与 stats.js 其他公开函数一致：入口做幂等配对兜底，不原地修改入参数组。
  const rows = ensureRefundLinks(Array.isArray(records) ? records : []);
  const summary = { living: 0, rent: 0, family: 0, totalExpense: 0, excludedCount: 0 };
  for (const rec of rows) {
    if (rec.excludedFromSpend) {
      summary.excludedCount++;
      continue;
    }
    const amount = expenseAmountOf(rec, scope);
    if (!amount) continue;
    summary.totalExpense += amount;
    summary[bucketOf(rec, buckets)] += amount;
  }
  return {
    living: r2(summary.living),
    rent: r2(summary.rent),
    family: r2(summary.family),
    totalExpense: r2(summary.totalExpense),
    excludedCount: summary.excludedCount,
  };
}

export function buildTodos(records, scope, { overlap = null, audit = null } = {}) {
  const rows = ensureRefundLinks(Array.isArray(records) ? records : []);
  const items = [];

  const unclassified = rows.filter(
    (rec) => groupIdOf(rec) === 'other' && !rec.isRefund && !rec.voided && !rec.excludedFromSpend && expenseAmountOf(rec, scope) > 0,
  );
  if (unclassified.length) {
    items.push({
      key: 'unclassified',
      label: '未分类',
      count: unclassified.length,
      amount: r2(unclassified.reduce((sum, rec) => sum + expenseAmountOf(rec, scope), 0)),
      tone: 'warn',
      // 点进明细时排除「已设不计入」的其他记录，条数才和首页待办一致
      action: { tab: 'records', filters: { category: '其他', exclude: 'no' } },
    });
  }

  const refunds = rows.filter((rec) => rec.isRefund && !rec.refundMatched);
  if (refunds.length) {
    items.push({
      key: 'refund-unmatched',
      label: '退款未配对',
      count: refunds.length,
      amount: r2(refunds.reduce((sum, rec) => sum + rec.amount, 0)),
      tone: 'warn',
      action: { tab: 'records', filters: { refundUnmatched: true } },
    });
  }

  const transfers = rows.filter(
    (rec) => groupIdOf(rec) === 'money' && rec.direction === 'expense' && !rec.isRefund && !rec.voided && !rec.excludedFromSpend &&
      !PENDING_TAGS.some((tag) => (rec.tags || []).includes(tag)),
  );
  if (transfers.length) {
    items.push({
      key: 'transfer-pending',
      label: '转账待确认',
      count: transfers.length,
      amount: r2(transfers.reduce((sum, rec) => sum + rec.amount, 0)),
      tone: 'info',
      action: { tab: 'records', filters: { category: '资金流转', direction: 'expense' } },
    });
  }

  if (overlap?.matchedCount) {
    items.push({
      key: 'overlap',
      label: '钱包与银行重叠',
      count: overlap.matchedCount,
      amount: r2(overlap.matchedAmount ?? 0),
      tone: 'info',
      action: { tab: 'reconcile' },
    });
  }

  if (audit?.breaks?.length) {
    items.push({
      key: 'bank-breaks',
      label: '余额断点',
      count: audit.breaks.length,
      amount: 0,
      tone: 'danger',
      action: { tab: 'reconcile' },
    });
  }

  return items;
}
