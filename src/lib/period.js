// 时间范围：以「最后一笔账单」为基准，而不是电脑的今天。
// 用户导入的多是历史账单，用今天当基准会出现「近 30 天一片空白」的错觉。
const DAY = 86400000;

export const PERIODS = [
  { value: 'all', label: '全部' },
  { value: '30d', label: '近 30 天' },
  { value: 'month', label: '本月' },
  { value: 'custom', label: '自选区间' },
];

const pad2 = (n) => String(n).padStart(2, '0');

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function anchorOf(records) {
  if (!records || !records.length) return null;
  let max = records[0].time;
  for (const rec of records) {
    if (rec.time > max) max = rec.time;
  }
  return startOfDay(max);
}

export function rangeOf(records) {
  if (!records || !records.length) return { start: null, end: null };
  let min = records[0].time;
  let max = records[0].time;
  for (const rec of records) {
    if (rec.time < min) min = rec.time;
    if (rec.time > max) max = rec.time;
  }
  return { start: startOfDay(min), end: startOfDay(max) };
}

export function periodStart(period, anchor) {
  if (!anchor) return null;
  if (period === '30d') return new Date(anchor.getTime() - 29 * DAY);
  if (period === 'month') return new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  return null;
}

export function filterByPeriod(records, period, anchor = anchorOf(records)) {
  const start = periodStart(period, anchor);
  if (!start) return records;
  const end = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate(), 23, 59, 59, 999);
  return records.filter((rec) => rec.time >= start && rec.time <= end);
}

// 自选区间：start/end 为 YYYY-MM-DD，含首尾两天
export function filterByRange(records, startText, endText) {
  if (!startText || !endText) return records;
  const start = new Date(`${startText}T00:00:00`);
  const end = new Date(`${endText}T23:59:59.999`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return records;
  return records.filter((rec) => rec.time >= start && rec.time <= end);
}

// 账单里出现过的月份，给「按月看」做快捷选项
export function monthOptions(records) {
  const seen = new Set();
  for (const rec of records) {
    seen.add(`${rec.time.getFullYear()}-${pad2(rec.time.getMonth() + 1)}`);
  }
  return [...seen].sort().map((key) => {
    const [year, month] = key.split('-').map(Number);
    const lastDay = new Date(year, month, 0).getDate();
    return {
      value: key,
      label: `${month} 月`,
      title: `${year} 年 ${month} 月`,
      start: `${key}-01`,
      end: `${key}-${pad2(lastDay)}`,
    };
  });
}

export function fmtDay(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

// 不完整月份的徽标：说明这份账单在这个月里覆盖了哪几天。
// 四种形态——截至 N 日（月末缺）/ N 日起（月初缺）/ N–M 日（首尾都缺）/ 整月（不显示）；
// 只有一天数据的月份写成「仅 N 日」，避免出现「15–15 日」这种读起来像笔误的写法。
export function partialMonthLabel(row) {
  if (!row || !row.partial) return '';
  const from = Number(row.fromDay) || 1;
  const last = Number(row.throughDay) || 0;
  const total = Number(row.daysInMonth) || 0;
  if (!total || !last) return '';
  if (from === last) return `仅 ${from} 日`;
  const startMissing = from > 1;
  const endMissing = last < total;
  if (startMissing && endMissing) return `${from}–${last} 日`;
  if (endMissing) return `截至 ${last} 日`;
  if (startMissing) return `${from} 日起`;
  return '';
}

// 一句人话，说明当前范围是怎么算出来的
export function periodCaption(period, anchor) {
  if (!anchor) return '';
  if (period === '30d') {
    return `截至 ${pad2(anchor.getMonth() + 1)}-${pad2(anchor.getDate())}，往前 30 天`;
  }
  if (period === 'month') {
    return `${anchor.getFullYear()} 年 ${anchor.getMonth() + 1} 月`;
  }
  if (period === 'custom') return '自选区间';
  return '全部已导入的账单';
}