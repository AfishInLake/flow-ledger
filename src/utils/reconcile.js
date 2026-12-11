import { fmtMoney, round2 } from './format.js';
import { ledgerOfSource, SOURCE_TEXT } from '../lib/sources.js';

// 银行流水自带联机余额，是最可靠的自校验：上一笔余额 + 本笔金额 = 本笔余额。
export function auditBankBalance(records) {
  const rows = (records || []).filter(
    (rec) => rec && rec.raw && typeof rec.raw.balance === 'number' && Number.isFinite(rec.raw.balance),
  );
  if (!rows.length) {
    return {
      ok: false,
      checked: 0,
      breaks: [],
      startBalance: 0,
      endBalance: 0,
      netFlow: 0,
      expectedEnd: 0,
      difference: 0,
    };
  }

  const ordered = [...rows].sort(
    (a, b) => a.time - b.time || ((a.raw.seq ?? 0) - (b.raw.seq ?? 0)),
  );
  const signed = (rec) =>
    rec.direction === 'expense' ? -rec.amount : rec.direction === 'income' ? rec.amount : 0;

  const breaks = [];
  for (let index = 1; index < ordered.length; index++) {
    const previous = ordered[index - 1];
    const current = ordered[index];
    const expected = round2(previous.raw.balance + signed(current));
    const actual = round2(current.raw.balance);
    if (Math.abs(expected - actual) > 0.011) {
      breaks.push({
        date: current.time,
        counterparty: current.counterparty,
        previousBalance: previous.raw.balance,
        amount: signed(current),
        expected,
        actual,
        difference: round2(actual - expected),
      });
    }
  }

  const startBalance = round2(ordered[0].raw.balance);
  const endBalance = round2(ordered[ordered.length - 1].raw.balance);
  const netFlow = round2(
    ordered.slice(1).reduce((sum, rec) => sum + signed(rec), 0),
  );
  const expectedEnd = round2(startBalance + netFlow);
  return {
    ok: breaks.length === 0 && Math.abs(expectedEnd - endBalance) <= 0.011,
    checked: ordered.length - 1,
    breaks,
    startBalance,
    endBalance,
    netFlow,
    expectedEnd,
    difference: round2(expectedEnd - endBalance),
    start: ordered[0].time,
    end: ordered[ordered.length - 1].time,
  };
}

// 一份流水只能和自己的上一笔比余额：两家银行卡混在一起会串成假断点
// 按来源分组后各算各的，返回顺序按来源首次出现的顺序
export function auditBankAccounts(records) {
  const buckets = new Map();
  for (const rec of records || []) {
    const source = rec?.source || 'bank';
    if (!buckets.has(source)) buckets.set(source, []);
    buckets.get(source).push(rec);
  }
  return [...buckets.entries()].map(([source, rows]) => ({
    source,
    label: SOURCE_TEXT[source] || '银行卡',
    audit: auditBankBalance(rows),
  }));
}

function rawSums(records) {
  const sums = { income: 0, expense: 0, neutral: 0, refund: 0 };
  for (const rec of records) {
    sums[rec.direction] += rec.amount;
    if (rec.isRefund) sums.refund += rec.amount;
  }
  return {
    income: round2(sums.income),
    expense: round2(sums.expense),
    neutral: round2(sums.neutral),
    refund: round2(sums.refund),
  };
}

// 把「对账」翻译成人话：只回答一个问题 —— 和账单页面对得上吗？
export function reconcileGroups(groups) {
  const items = [];

  for (const group of groups) {
    if (ledgerOfSource(group.kind) === 'bank') {
      const audit = auditBankBalance(group.records);
      const head = `${group.meta?.sourceLabel || '银行卡'} ${group.records.length} 笔`;
      // 建行文件头带「总支出 / 总收入」，招行没有，有就叠加一层合计校验
      const declared = group.meta?.declared;
      const raw = rawSums(group.records);
      const hasTotals = Boolean(declared && (declared.income || declared.expense));
      const totalsOk = hasTotals
        ? Math.abs(raw.income - declared.income) <= 0.011 && Math.abs(raw.expense - declared.expense) <= 0.011
        : null;
      const ok = audit.ok && totalsOk !== false;
      let text;
      if (!ok) {
        text = audit.ok
          ? `${head}，余额连续，但和账单页的合计对不上（这里收入 ${fmtMoney(raw.income)}、支出 ${fmtMoney(raw.expense)}），建议重新导出这份流水。`
          : `${head}，余额有 ${audit.breaks.length} 处对不上，建议重新导出这份流水。`;
      } else {
        const tail = hasTotals ? '，合计与账单页面一致。' : '。';
        text = `${head}，余额连续：期初 ${fmtMoney(audit.startBalance)} → 期末 ${fmtMoney(audit.endBalance)}${tail}`;
      }
      items.push({ key: group.fileName, ok, text });
      continue;
    }

    const declared = group.meta?.declared;
    if (!declared || !declared.count) continue;

    const raw = rawSums(group.records);
    const countOk = declared.count === group.records.length;
    const incomeOk = Math.abs(raw.income - declared.income) <= 0.011;
    const neutralOk = Math.abs(raw.neutral - declared.neutral) <= 0.011;
    const gap = round2(Math.abs(raw.expense - declared.expense));
    const refundExplains = gap > 0.011 && Math.abs(gap - raw.refund) <= 0.011;
    const expenseOk = gap <= 0.011 || refundExplains;
    const ok = countOk && incomeOk && neutralOk && expenseOk;

    const head = `${group.meta.sourceLabel} ${group.records.length} 笔，收入 ${fmtMoney(raw.income)}、支出 ${fmtMoney(raw.expense)}`;
    let text;
    if (!ok) {
      text = `${head} —— 和账单页面对不上，可能是这份账单导出后又发生过退款，重新导出一份再试。`;
    } else if (refundExplains) {
      text = `${head} —— 账单页显示的支出已扣过退款，这里是按明细重算的，属正常差异。`;
    } else {
      text = `${head} —— 和账单页面对得上。`;
    }

    items.push({ key: group.fileName, ok, text });
  }

  return { ok: items.every((item) => item.ok), items };
}