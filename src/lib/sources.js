export const SOURCE_TEXT = {
  wechat: '微信',
  alipay: '支付宝',
  cmb: '招商银行',
  ccb: '建设银行',
  boc: '中国银行',
};

export const sourceText = (source) => SOURCE_TEXT[source] || source;

// 两本账：钱包看消费方向，银行卡看收支结余，各自独立统计
export const LEDGER_TEXT = {
  wallet: '钱包',
  bank: '银行卡',
};

const BANK_SOURCES = new Set(['cmb', 'ccb', 'boc']);

export const ledgerOfSource = (source) => (BANK_SOURCES.has(source) ? 'bank' : 'wallet');

export const ledgerOf = (rec) => ledgerOfSource(rec && rec.source);