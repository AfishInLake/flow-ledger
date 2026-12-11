export const pad2 = (n) => String(n).padStart(2, '0');

export const round2 = (n) => Math.round(n * 100) / 100;

export const fmtMoney = (n) =>
  (n < 0 ? '-¥' : '¥') + Math.abs(Number(n) || 0).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export const fmtMoneyShort = (n) => {
  const value = Number(n) || 0;
  const sign = value < 0 ? '-¥' : '¥';
  return sign + Math.round(Math.abs(value)).toLocaleString('zh-CN');
};

export const fmtDateTime = (date) =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ` +
  `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;

export const fmtDate = (date) =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;

// 银行流水只到日期，没有具体时间，展示时不要编一个 12:00:00 出来
export const fmtRecordTime = (row) => (row.timeKnown === false ? fmtDate(row.time) : fmtDateTime(row.time));

export const fmtDateKey = (date) => `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}`;