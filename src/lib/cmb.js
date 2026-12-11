import { classifyBank } from './rules.js';
import { normalizeCategory } from './taxonomy.js';

const round2 = (n) => Math.round(n * 100) / 100;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONEY_RE = /^-?[\d,]+\.\d{2}$/;

// 招商银行 PDF 的六列；每页都有中英文双语表头，用中文表头定位列
const COLUMNS = [
  ['date', '记账日期'],
  ['currency', '货币'],
  ['amount', '交易金额'],
  ['balance', '联机余额'],
  ['summary', '交易摘要'],
  ['counterparty', '对手信息'],
];

// 单元格到列锚点的最大距离，超过就当成页码、页眉之类的噪声
const MAX_GAP = 80;
// 没有相邻记录时，一行最多向上/向下扩展多少来找换行文字
const EDGE = 14;
// PDF 里没有时间的记录，统一挂在当天中午，避免和当天具体时间混排时看起来像凌晨交易
const NOON = 12;

function anchorsOf(row) {
  const anchors = {};
  for (const [key, label] of COLUMNS) {
    const cell = row.cells.find((item) => item.text.includes(label));
    if (cell) anchors[key] = cell.x;
  }
  return anchors;
}

function nearestColumn(cell, anchors) {
  let best = null;
  for (const [key, x] of Object.entries(anchors)) {
    const distance = Math.abs(cell.x - x);
    if (!best || distance < best.distance) best = { key, distance };
  }
  return best && best.distance <= MAX_GAP ? best.key : null;
}

function collectColumns(rows, anchors) {
  // rows 已按 y 从大到小排好，同一列的多行文字按阅读顺序拼起来
  const parts = {};
  for (const row of rows) {
    for (const cell of row.cells) {
      const key = nearestColumn(cell, anchors);
      if (!key) continue;
      (parts[key] = parts[key] || []).push(cell.text);
    }
  }
  const text = (key) => (parts[key] || []).join('').replace(/\s+/g, ' ').trim();
  return {
    date: text('date'),
    currency: text('currency'),
    amount: text('amount'),
    balance: text('balance'),
    summary: (parts.summary || []).join('').replace(/\s+/g, ''),
    counterparty: text('counterparty'),
  };
}

// PDF 的对手信息太长时会折成 2~3 行，和金额不在同一行：
// 以相邻两条记录的垂直中点作为分界，把这之间的文本都归给本条记录
function bandOf(rows, index) {
  const row = rows[index];
  const upper = index > 0 ? (rows[index - 1].y + row.y) / 2 : row.y + EDGE;
  const lower = index < rows.length - 1 ? (rows[index + 1].y + row.y) / 2 : row.y - EDGE;
  return { row, upper, lower };
}

export function parseCmbPages(pages) {
  let account = '';
  let holder = '';
  let periodStart = '';
  let periodEnd = '';
  const records = [];

  for (const page of pages) {
    let anchors = null;
    for (const row of page.rows) {
      const joined = row.cells.map((cell) => cell.text).join('');
      if (!periodStart) {
        const period = /(\d{4}-\d{2}-\d{2})\s*--\s*(\d{4}-\d{2}-\d{2})/.exec(joined);
        if (period) {
          periodStart = period[1];
          periodEnd = period[2];
        }
      }
      if (!holder) {
        const match = /户\s*名：(.{1,20}?)(?=账号：|\s|$)/.exec(joined);
        if (match) holder = match[1];
      }
      if (!account) {
        const match = /账号：([\d*]+)/.exec(joined);
        if (match) account = match[1];
      }
      if (joined.includes('记账日期')) {
        anchors = anchorsOf(row);
        break;
      }
    }
    if (!anchors) continue;

    // 先找出所有真正的数据行，再按相邻数据行的中点划分每条记录的文字范围
    const dataRows = [];
    for (const row of page.rows) {
      const got = {};
      for (const cell of row.cells) {
        const key = nearestColumn(cell, anchors);
        if (key) got[key] = (got[key] || '') + cell.text;
      }
      if (DATE_RE.test((got.date || '').trim()) && MONEY_RE.test((got.amount || '').trim())) {
        dataRows.push({ y: row.y, fallback: got });
      }
    }
    if (!dataRows.length) continue;
    dataRows.sort((a, b) => b.y - a.y);

    for (let index = 0; index < dataRows.length; index++) {
      const { row, upper, lower } = bandOf(dataRows, index);
      const rows = page.rows.filter((item) => item.y > lower && item.y < upper);
      const got = collectColumns(rows, anchors);

      const date = (got.date || '').trim();
      if (!DATE_RE.test(date)) continue;
      const amountText = (got.amount || '').trim();
      if (!MONEY_RE.test(amountText)) continue;
      const rawAmount = Number(amountText.replace(/,/g, ''));
      if (!Number.isFinite(rawAmount)) continue;

      const summary = got.summary;
      const counterparty = got.counterparty;
      const balance = Number((got.balance || '').replace(/,/g, '')) || 0;
      const isRefund = summary.includes('退款');
      const target = normalizeCategory(isRefund ? '退款' : classifyBank({ summary, counterparty, holder }));
      // 银行流水只到日期，没有具体时间；中午落点让同一天的记录排在一起
      const time = new Date(`${date}T${String(NOON).padStart(2, '0')}:00:00`);

      const seq = records.length;
      records.push({
        // 银行流水没有单号，用「日期 + 金额 + 余额」做唯一键
        id: `${date}|${rawAmount.toFixed(2)}|${balance.toFixed(2)}`,
        source: 'cmb',
        time,
        timeKnown: false,
        direction: rawAmount < 0 ? 'expense' : rawAmount > 0 ? 'income' : 'neutral',
        amount: round2(Math.abs(rawAmount)),
        category: target.name,
        categoryId: target.id,
        subcategory: isRefund ? '' : target.legacySub,
        counterparty,
        item: summary,
        method: account ? `储蓄卡(${account.slice(-4)})` : '储蓄卡',
        status: '',
        isRefund,
        voided: false,
        raw: { summary, balance, seq },
      });
    }
  }

  records.sort((a, b) => b.time - a.time);
  return {
    records,
    meta: {
      sourceLabel: '招商银行',
      periodStart,
      periodEnd,
      account,
      holder,
      declared: { count: 0, income: 0, expense: 0, neutral: 0 },
    },
  };
}
