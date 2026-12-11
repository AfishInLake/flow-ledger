import { classifyBank } from './rules.js';
import { normalizeCategory } from './taxonomy.js';

const round2 = (n) => Math.round(n * 100) / 100;
const MONEY_RE = /^-?[\d,]+\.\d{2}$/;

// 建行 PDF/XLS 表头：中文标签就够，不同版本列序变了也能对上
const COLUMNS = [
  ['seq', '序号'],
  ['summary', '摘要'],
  ['date', '交易日期'],
  ['amount', '交易金额'],
  ['balance', '账户余额'],
  ['memo', '交易地点'],
  ['account', '对方账号'],
];

// 单元格到列锚点的最大距离；建行 PDF 的表头和数据列起点差 14~31pt
const MAX_GAP = 80;
// 折行文字相对记录基线的上下限：行距 20pt，最多折两行
const LINE_UP = 6;
const LINE_DOWN = 10;
const NOON = 12;

const text = (value) => String(value == null ? '' : value).replace(/\s+/g, ' ').trim();

const digitsToIso = (digits) => `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;

// 交易日期可能是 20251221、2025-12-21，也可能是 Excel 序列号
function toIsoDate(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    // 8 位数字（20251221）优先按日期理解，否则会掉进序列号分支算出下个世纪
    if (value >= 19000101 && value < 99991232) return digitsToIso(String(Math.trunc(value)));
    const date = new Date(Math.round((value - 25569) * 86400000));
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');
    return `${date.getUTCFullYear()}-${month}-${day}`;
  }
  const digits = text(value).replace(/\D/g, '');
  return digits.length === 8 ? digitsToIso(digits) : '';
}

function parseMoney(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  const raw = text(value).replace(/[,，\s￥¥]/g, '');
  return /^-?\d+(?:\.\d+)?$/.test(raw) ? Number(raw) : NaN;
}

// 对方户名大多被打码（4******9202/***公司），打码时改用附言里的商户
function accountNameOf(cell) {
  const raw = text(cell).replace(/\s+/g, '');
  const slash = raw.indexOf('/');
  return slash >= 0 ? raw.slice(slash + 1) : raw;
}

// 渠道前缀清洗后取末段商户名；中行也复用这套规则
export function merchantOf(memo) {
  let value = text(memo).replace(/\s+/g, '');
  const channel = /^(?:支付宝|财付通|微信支付|银联入账|银联|网联|京东支付|抖音支付)[-－]/;
  while (channel.test(value)) value = value.replace(channel, '');
  const parts = value.split(/[-－]/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : '';
}

function counterpartyOf(accountCell, memo) {
  const name = accountNameOf(accountCell);
  if (name && !name.includes('*')) return name;
  return merchantOf(memo) || name;
}

function metaFromText(raw) {
  const out = {};
  const account = /卡号\/账号[:：]\s*([\d*]+)/.exec(raw);
  if (account) out.account = account[1];
  const holder = /客户名称[:：]\s*([^\s:：]+)/.exec(raw);
  if (holder) out.holder = holder[1];

  const span = /起止日期[:：]\s*(\d{8})\s*[-~—–]\s*(\d{8})/.exec(raw);
  const start = /起始日期[:：]\s*(\d{8})/.exec(raw);
  const end = /结束日期[:：]\s*(\d{8})/.exec(raw);
  if (span) {
    out.periodStart = digitsToIso(span[1]);
    out.periodEnd = digitsToIso(span[2]);
  } else if (start && end) {
    out.periodStart = digitsToIso(start[1]);
    out.periodEnd = digitsToIso(end[1]);
  }

  const expense = /总\s*支出\s*[：:]\s*([\d,]+\.\d{2})/.exec(raw);
  if (expense) out.expense = parseMoney(expense[1]);
  const income = /总\s*收入\s*[：:]\s*([\d,]+\.\d{2})/.exec(raw);
  if (income) out.income = parseMoney(income[1]);
  return out;
}

function mergeMeta(meta, patch) {
  for (const [key, value] of Object.entries(patch)) {
    if (value !== '' && value !== undefined && meta[key] === undefined) meta[key] = value;
  }
}

function isDateValue(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && ((value > 20000 && value < 80000) || (value >= 19000101 && value < 99991232));
  }
  return Boolean(toIsoDate(value));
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

function rowToExtracted(row, cols) {
  const cell = (key) => (cols[key] === undefined ? '' : row[cols[key]]);
  return {
    seq: cell('seq'),
    summary: text(cell('summary')),
    date: cell('date'),
    amount: cell('amount'),
    balance: cell('balance'),
    memo: text(cell('memo')),
    account: text(cell('account')),
  };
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
  const values = row.map ? row.map((value) => text(value)) : row.cells.map((cell) => text(cell.text));
  return ['交易日期', '交易金额', '账户余额'].every((label) => values.some((value) => value.includes(label)));
}

// 折行文字挂在最近的记录基线上：行距 20pt，只有本记录的折行落在上下限内
function baselineIndex(baselines, y) {
  for (let index = 0; index < baselines.length; index++) {
    const gap = baselines[index].y - y;
    if (gap <= LINE_UP && gap >= -LINE_DOWN) return index;
  }
  return -1;
}

function buildCcbRecords(extracted, meta) {
  const records = [];
  extracted.forEach((row, index) => {
    const date = toIsoDate(row.date);
    const rawAmount = parseMoney(row.amount);
    if (!date || !Number.isFinite(rawAmount)) return;
    const balance = parseMoney(row.balance);
    const summary = text(row.summary);
    const memo = text(row.memo);
    const accountName = text(row.account);
    const isRefund = summary.includes('退货') || summary.includes('退款');
    const target = normalizeCategory(
      isRefund
        ? '退款'
        : classifyBank({
            summary: `${summary} ${memo}`,
            counterparty: accountName,
            holder: meta.holder || '',
          }),
    );
    const balanceKey = Number.isFinite(balance) ? balance.toFixed(2) : `#${index}`;

    records.push({
      id: `${date}|${rawAmount.toFixed(2)}|${balanceKey}`,
      source: 'ccb',
      time: new Date(`${date}T${String(NOON).padStart(2, '0')}:00:00`),
      timeKnown: false,
      direction: rawAmount < 0 ? 'expense' : rawAmount > 0 ? 'income' : 'neutral',
      amount: round2(Math.abs(rawAmount)),
      category: target.name,
      categoryId: target.id,
      subcategory: isRefund ? '' : target.legacySub,
      counterparty: counterpartyOf(accountName, memo),
      item: summary,
      method: meta.account ? `储蓄卡(${meta.account.slice(-4)})` : '储蓄卡',
      status: '',
      isRefund,
      voided: false,
      raw: {
        summary,
        memo,
        balance: Number.isFinite(balance) ? balance : undefined,
        seq: index,
      },
    });
  });

  records.sort((a, b) => b.time - a.time);
  return {
    records,
    meta: {
      sourceLabel: '建设银行',
      periodStart: meta.periodStart || '',
      periodEnd: meta.periodEnd || '',
      account: meta.account || '',
      holder: meta.holder || '',
      // 建行文件头没有笔数，只有总额；count 占位，金额才是真校验
      declared: {
        count: records.length,
        income: Number.isFinite(meta.income) ? meta.income : 0,
        expense: Number.isFinite(meta.expense) ? meta.expense : 0,
        neutral: 0,
      },
    },
  };
}

// Excel / CSV 矩阵 → 记录
export function parseCcbTable(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const headerIndex = list.findIndex((row) => Array.isArray(row) && hasHeader(row));
  if (headerIndex < 0) {
    throw new Error('这个表格不是建设银行活期明细（需要「交易日期 / 交易金额 / 账户余额」表头）');
  }
  const cols = columnsOf(list[headerIndex].map((value) => ({ text: text(value) })));
  const preamble = list
    .slice(0, headerIndex)
    .map((row) => (Array.isArray(row) ? row.map(text).join(' ') : ''))
    .join(' ');
  const meta = metaFromText(preamble);

  const extracted = [];
  for (let index = headerIndex + 1; index < list.length; index++) {
    const row = list[index];
    if (!Array.isArray(row)) continue;
    const got = rowToExtracted(row, cols);
    if (!isDateValue(got.date)) continue;
    if (!Number.isFinite(parseMoney(got.amount))) continue;
    extracted.push(got);
  }
  return buildCcbRecords(extracted, meta);
}

// pdf.js 的 pages（每页按 y 分好行）→ 记录
export function parseCcbPages(pages) {
  const meta = {};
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

    // 先找出每条记录的基线（日期 + 金额都成立的行），折行文字再按基线归并
    const baselines = rows
      .map((row) => {
        let got = {};
        for (const cell of row.cells) {
          const key = nearestColumn(cell, anchors);
          if (key) got[key] = (got[key] || '') + cell.text;
        }
        if (!isDateValue(got.date) || !Number.isFinite(parseMoney(got.amount))) return null;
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
        seq: join('seq'),
        summary: join('summary'),
        date: join('date'),
        amount: join('amount'),
        balance: join('balance'),
        memo: join('memo'),
        account: join('account'),
      });
    }
  }

  return buildCcbRecords(extracted, meta);
}