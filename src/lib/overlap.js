// 跨账本重叠：银行卡里的快捷支付，往往就是微信/支付宝里的同一笔消费。
// 这里只做证据级粗配，不替用户决定是否去重。
const DAY = 86400000;
const r2 = (n) => Math.round(n * 100) / 100;
const normalize = (text) => String(text || '').replace(/\s+/g, '').toLowerCase();
const dayIndex = (date) => Math.floor(
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() / DAY,
);

function counterpartyScore(wallet, bank) {
  const left = normalize(wallet.counterparty);
  const right = normalize(bank.counterparty);
  if (!left || !right) return 0;
  if (left === right) return 2;
  if (left.includes(right) || right.includes(left)) return 1;
  return 0;
}

export function matchLedgerOverlap(walletRecords, bankRecords, { days = 2 } = {}) {
  const wallet = (walletRecords || []).filter(
    (rec) => rec && rec.direction === 'expense' && !rec.isRefund && !rec.voided,
  );
  const bank = (bankRecords || []).filter(
    (rec) => rec && rec.direction === 'expense' && !rec.isRefund,
  );

  const pairs = [];
  for (const bankRecord of bank) {
    let best = null;
    for (const walletRecord of wallet) {
      if (Math.abs(walletRecord.amount - bankRecord.amount) > 0.01) continue;
      const distance = Math.abs(dayIndex(walletRecord.time) - dayIndex(bankRecord.time));
      if (distance > days) continue;
      const cpScore = counterpartyScore(walletRecord, bankRecord);
      const score = cpScore * 100 - distance * 10;
      if (!best || score > best.score) best = { walletRecord, distance, cpScore, score };
    }
    if (!best) continue;
    pairs.push({
      bank: bankRecord,
      wallet: best.walletRecord,
      days: best.distance,
      sameCounterparty: best.cpScore > 0,
    });
  }

  return {
    pairs,
    matchedCount: pairs.length,
    matchedAmount: r2(pairs.reduce((sum, pair) => sum + pair.bank.amount, 0)),
    unmatchedBank: bank.length - pairs.length,
  };
}