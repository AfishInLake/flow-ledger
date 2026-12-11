import { fmtMoney } from '../utils/format.js';

const pct = (share) => `${Math.round(share * 100)}%`;

// 首页那句「看完就懂」的结论，全部用日常话讲
export function buildInsight(totals, categories = [], merchants = []) {
  if (!totals || !totals.count) {
    return {
      headline: '这段时间没有可统计的收支',
      detail: '换个时间范围，或在设置里把转账和红包也算进来试试。',
    };
  }

  const top = categories[0];
  const merchant = merchants[0];
  const headline = top
    ? `这段时间你花了 ${fmtMoney(totals.expense)}，最大头是${top.name}（${pct(top.share)}）`
    : `这段时间你花了 ${fmtMoney(totals.expense)}`;

  const details = [];
  if (merchant) details.push(`去得最多的是「${merchant.name}」，共 ${merchant.count} 笔`);
  if (totals.days > 0) details.push(`平均每天花 ${fmtMoney(totals.avgDaily)}`);
  if (totals.balance >= 0) details.push(`收大于支，结余 ${fmtMoney(totals.balance)}`);

  return {
    headline,
    detail: details.join('；') + '。',
  };
}