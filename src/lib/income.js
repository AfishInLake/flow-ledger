// 收入分类：工资、利息、报销、退款、转账收入、其他收入。
// 直接看账单原文，不依赖消费分类，避免工资被归到「其他」。
export const INCOME_CATEGORIES = ['工资', '利息', '报销', '退款', '转账收入', '其他收入'];

const textOf = (rec) =>
  [rec.counterparty, rec.item, rec.raw?.summary, rec.raw?.type, rec.raw?.alipayCategory]
    .filter(Boolean)
    .join(' ');

export function classifyIncome(rec) {
  if (!rec) return '其他收入';
  if (rec.isRefund) return '退款';
  // 账单摘要只有「汇兑」时看不出是工资，用户打的「工资」标签优先
  if ((rec.tags || []).includes('工资')) return '工资';
  const text = textOf(rec);
  if (/工资|代发|薪资|薪水|劳务|奖金|薪酬/.test(text)) return '工资';
  if (/结息|利息/.test(text)) return '利息';
  if (/报销|垫付|公司付款/.test(text)) return '报销';
  if (rec.category === '转账红包') return '转账收入';
  if (/转账|红包|代付/.test(text)) return '转账收入';
  return '其他收入';
}