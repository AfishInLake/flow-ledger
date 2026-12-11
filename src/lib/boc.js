// 中国银行交易流水 PDF：带打开口令、每页重复表头、区分借贷两方。
// 列结构和建行相近，但金额/余额右对齐，且记账时间精确到秒。
import { classifyBank } from './rules.js';
import { normalizeCategory } from './taxonomy.js';
import { merchantOf } from './ccb.js';

const round2 = (n) => Math.round(n * 100) / 100;

// 表头标签就够；不同版本列序变了也能对上
const COLUMNS = [
  ['date', '记账日期'],
  ['time', '记账时间'],
  ['currency', '币别'],
  ['amount', '金额'],
  ['balance', '余额'],
  ['item', '交易名称'],
  ['channel', '渠道'],
  ['branch', '网点名称'],
  ['memo', '附言'],
  ['name', '对方账户名'],
  ['account', '对方卡号'],
  ['bank', '对方开户行'],
];

const MAX_GAP = 80;
// 中行行距 18pt：折行落在基线下约 8pt，下一笔基线在 10pt 之外
const LINE_UP = 9;
const LINE_DOWN = 9;

const text = (value) => String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
const isPlaceholder = (value) => !value || /^[-—\s]+$/.test(value);

const digitsToIso = (digits) => `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;

function toIsoDate(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (value >= 19000101 && value < 99991232) return digitsToIso(String(Math.trunc(value)));
    return '';
  }
  const plain = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text(value));
  if (plain) {
    const month = plain[2].padStart(2, '0');
    const day = plain[3].padStart(2, '0');
    return `${plain[1]}-${month}-${day}`;
  }
  const digits = text(value).replace(/\D/g, '');
  return digits.length === 8 ? digitsToIso(digits) : '';
}

function toClock(value) {
  const match = /(\d{1,2}):(\d{2}):(\d{2})/.exec(text(value));
  if (!match) return '';
  return `${match[1].padStart(2, '0')}:${match[2]}:${match[3]}`;
}

function parseMoney(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  const raw = text(value).replace(/[,，\s￥¥]/g, '');
  return /^-?\d+(?:\.\d+)?$/.test(raw) ? Number(raw) : NaN;
}

// 对方账户名通常不打码，但会带「财付通-」「支付宝-」前缀；占位符则退回附言
function counterpartyOf(accountName, memo) {
  for (const candidate of [accountName, memo]) {
    const clean = text(candidate).replace(/\s+/g, '');
    if (isPlaceholder(clean)) continue;
    return merchantOf(clean) || clean;
  }
  return '';
}

function metaFromText(raw) {
  const out = {};
  const account = /借记卡号[:：]\s*([\d*]+)/.exec(raw);
  if (account) out.account = account[1];
  const holder = /客户姓名[:：]\s*([^\s:：]+)/.exec(raw);
  if (holder) out.holder = holder[1];

  const span = /交易区间[:：]\s*(\d{4}-\d{2}-\d{2})\s*至\s*(\d{4}-\d{2}-\d{2})/.exec(raw);
  if (span) {
    out.periodStart = span[1];
    out.periodEnd = span[2];
  }
  return out;
}

// 每页页头的「借方发生数 / 贷方发生数」是这一页的小计，逐页累加才是全期合计
function pageTotals(raw) {
  const expense = /借方发生数[:：]\s*([\d,]+\.\d{2})/.exec(raw);
  const income = /贷方发生数[:：]\s*([\d,]+\.\d{2})/.exec(raw);
  return {
    expense: expense ? parseMoney(expense[1]) : 0,
    income: income ? parseMoney(income[1]) : 0,
  };
}

function mergeMeta(meta, patch) {
  for (const [key, value] of Object.entries(patch)) {
    if (value !== '' && value !== undefined && meta[key] === undefined) meta[key] = value;
  }
}

function columnsOf(cells) {
  const map = {};
  cells.forEach((cell, index) => {
    const value = text(cell.text);
    for (const [key, label] of COLUMNS) {
      if (map[key] === undefined && value.includes(label)) map[key] = index;
    }
  });
  return map;
}

function nearestColumn(cell, anchors) {
  let best = null;
  for (const [key, x] of Object.entries(anchors)) {
    const distance = Math.abs(cell.x - x);
    if (!best || distance < best.distance) best = { key, distance };
  }
  return best && best.distance <= MAX_GAP ? best.key : null;
}

function anchorsOf(row) {
  const anchors = {};
  for (const [key, label] of COLUMNS) {
    const cell = row.cells.find((item) => item.text.includes(label));
    if (cell) anchors[key] = cell.x;
  }
  return anchors;
}

function hasHeader(row) {
  const values = row.cells.map((cell) => text(cell.text));
  return ['记账日期', '记账时间', '金额', '余额', '交易名称'].every((label) =>
    values.some((value) => value.includes(label)),
  );
}

function baselineIndex(baselines, y) {
  for (let index = 0; index < baselines.length; index++) {
    const gap = baselines[index].y - y;
    if (gap <= LINE_UP && gap >= -LINE_DOWN) return index;
  }
  return -1;
}

function isDataRow(got) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(text(got.date)) &&
    /^\d{2}:\d{2}:\d{2}$/.test(text(got.time)) &&
    Number.isFinite(parseMoney(got.amount))
  );
}

function buildBocRecords(extracted, meta) {
  const records = [];
  extracted.forEach((row, index) => {
    const date = toIsoDate(row.date);
    const clock = toClock(row.time);
    const rawAmount = parseMoney(row.amount);
    if (!date || !clock || !Number.isFinite(rawAmount)) return;

    const balance = parseMoney(row.balance);
    const item = text(row.item);
    const memo = text(row.memo);
    const accountName = text(row.name);
    const isRefund = item.includes('退货') || item.includes('退款') || memo.includes('退货') || memo.includes('退款');
    const target = normalizeCategory(
      isRefund
        ? '退款'
        : classifyBank({
            summary: `${item} ${memo}`,
            counterparty: accountName,
            holder: meta.holder || '',
          }),
    );
    const balanceKey = Number.isFinite(balance) ? balance.toFixed(2) : `#${index}`;

    records.push({
      id: `${date}T${clock}|${rawAmount.toFixed(2)}|${balanceKey}`,
      source: 'boc',
      time: new Date(`${date}T${clock}`),
      timeKnown: true,
      direction: rawAmount < 0 ? 'expense' : rawAmount > 0 ? 'income' : 'neutral',
      amount: round2(Math.abs(rawAmount)),
      category: target.name,
      categoryId: target.id,
      subcategory: isRefund ? '' : target.legacySub,
      counterparty: counterpartyOf(accountName, memo),
      item,
      method: meta.account ? `借记卡(${meta.account.slice(-4)})` : '借记卡',
      status: '',
      isRefund,
      voided: false,
      raw: {
        item,
        channel: text(row.channel),
        memo,
        balance: Number.isFinite(balance) ? balance : undefined,
        // 页面从新到旧印刷：同一秒有多笔时，负序号让审计按页面逆序还原真实先后
        seq: -index,
      },
    });
  });

  records.sort((a, b) => b.time - a.time);
  return {
    records,
    meta: {
      sourceLabel: '中国银行',
      periodStart: meta.periodStart || '',
      periodEnd: meta.periodEnd || '',
      account: meta.account || '',
      holder: meta.holder || '',
      // 中行页头只有每页借贷小计，累加后才是全期总额
      declared: {
        count: records.length,
        income: round2(meta.income || 0),
        expense: round2(meta.expense || 0),
        neutral: 0,
      },
    },
  };
}

// pdf.js 的 pages（每页按 y 分好行）→ 记录
export function parseBocPages(pages) {
  const meta = {};
  let declaredExpense = 0;
  let declaredIncome = 0;
  const extracted = [];

  for (const page of pages || []) {
    const rows = page.rows || [];
    const headerRow = rows.find((row) => hasHeader(row));
    if (!headerRow) continue;
    const anchors = anchorsOf(headerRow);

    const preamble = rows
      .filter((row) => row.y > headerRow.y)
      .map((row) => row.cells.map((cell) => cell.text).join(' '))
      .join(' ');
    mergeMeta(meta, metaFromText(preamble));
    const totals = pageTotals(preamble);
    declaredExpense += totals.expense;
    declaredIncome += totals.income;

    // 日期 + 时间 + 金额都成立的行是记录基线，折行文字再按基线归并
    const baselines = rows
      .map((row) => {
        let got = {};
        for (const cell of row.cells) {
          const key = nearestColumn(cell, anchors);
          if (key) got[key] = (got[key] || '') + cell.text;
        }
        if (!isDataRow(got)) return null;
        return { y: row.y, got };
      })
      .filter(Boolean)
      .sort((a, b) => b.y - a.y);
    if (!baselines.length) continue;

    const groups = baselines.map(() => ({}));
    for (const row of rows) {
      for (const cell of row.cells) {
        const key = nearestColumn(cell, anchors);
        if (!key) continue;
        const index = baselineIndex(baselines, cell.y ?? row.y);
        if (index < 0) continue;
        (groups[index][key] = groups[index][key] || []).push(cell.text);
      }
    }

    for (const group of groups) {
      const join = (key) => (group[key] || []).join('').replace(/\s+/g, ' ').trim();
      extracted.push({
        date: join('date'),
        time: join('time'),
        amount: join('amount'),
        balance: join('balance'),
        item: join('item'),
        channel: join('channel'),
        memo: join('memo'),
        name: join('name'),
      });
    }
  }

  return buildBocRecords(extracted, { ...meta, expense: declaredExpense, income: declaredIncome });
}