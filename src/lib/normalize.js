import { splitHeaderIndex, cleanCell } from './csv.js';
import { excelSerialToDate } from './xlsx.js';
import { classifyWechat, classifyAlipay } from './rules.js';
import { normalizeCategory } from './taxonomy.js';

const SOURCE_LABEL = { wechat: '微信', alipay: '支付宝' };
const round2Amount = (n) => Math.round(n * 100) / 100;

export function parseAmount(value) {
  const text = cleanCell(value).replace(/[¥￥,\s]/g, '');
  const amount = Number(text);
  if (!text || !Number.isFinite(amount)) throw new Error(`金额无法解析：${cleanCell(value) || '(空)'}`);
  return round2Amount(amount);
}

export function parseDate(value) {
  const text = cleanCell(value);
  const serial = Number(text);
  if (/^\d{5}(\.\d+)?$/.test(text) && serial > 20000 && serial < 80000) return excelSerialToDate(serial);
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(text);
  if (!m) throw new Error(`无法解析时间：${text}`);
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
}

function headerMap(table, headerRow) {
  const map = {};
  (table[headerRow] || []).forEach((cell, i) => {
    map[cleanCell(cell).replace(/\s/g, '')] = i;
  });
  return map;
}

function declaredOf(table) {
  const text = table.slice(0, 40).map((r) => (r || []).map(cleanCell).join(' ')).join('\n');
  const count = Number((/共(\d+)笔记录/.exec(text) || [])[1] || 0);
  const income = Number((/收入[：:]\s*\d+笔\s*([\d.]+)元/.exec(text) || [])[1] || 0);
  const expense = Number((/支出[：:]\s*\d+笔\s*([\d.]+)元/.exec(text) || [])[1] || 0);
  const neutral = Number((/(?:中性交易|不计收支)[：:]\s*\d+笔\s*([\d.]+)元/.exec(text) || [])[1] || 0);
  const period = /起始时间[：:]\s*\[([^\]]+)\]\s*终止时间[：:]\s*\[([^\]]+)\]/.exec(text);
  return { declared: { count, income, expense, neutral }, period };
}

export function normalizeTable(kind, table) {
  const headerRow = splitHeaderIndex(table);
  if (headerRow < 0) throw new Error('未找到「交易时间」表头');
  const h = headerMap(table, headerRow);
  const { declared, period } = declaredOf(table);
  const records = [];
  for (const row of table.slice(headerRow + 1)) {
    if (!row || !cleanCell(row[0])) continue;
    records.push(kind === 'wechat' ? wechatRecord(row, h) : alipayRecord(row, h));
  }
  return {
    records,
    meta: {
      sourceLabel: SOURCE_LABEL[kind],
      periodStart: period ? period[1] : '',
      periodEnd: period ? period[2] : '',
      declared,
    },
  };
}

function wechatRecord(row, h) {
  const type = cleanCell(row[h['交易类型']]);
  const counterparty = cleanCell(row[h['交易对方']]);
  const item = cleanCell(row[h['商品']]);
  const rawDir = cleanCell(row[h['收/支']]);
  const status = cleanCell(row[h['当前状态']]);
  const amount = parseAmount(row[h['金额(元)']]);
  const direction = rawDir === '支出' ? 'expense' : rawDir === '收入' ? 'income' : 'neutral';
  const isRefund = type.includes('退款');
  const voided = !isRefund && status.includes('退款');
  const target = normalizeCategory(isRefund ? '退款' : classifyWechat({ type, counterparty, item }));
  return {
    id: cleanCell(row[h['交易单号']]),
    source: 'wechat',
    time: parseDate(h['交易时间'] != null ? row[h['交易时间']] : row[0]),
    direction,
    amount,
    category: target.name,
    categoryId: target.id,
    subcategory: isRefund ? '' : target.legacySub,
    counterparty,
    item,
    method: cleanCell(row[h['支付方式']]),
    status,
    isRefund,
    voided,
    raw: { type, rawDir },
  };
}

function alipayRecord(row, h) {
  const alipayCategory = cleanCell(row[h['交易分类']]);
  const counterparty = cleanCell(row[h['交易对方']]);
  const item = cleanCell(row[h['商品说明']]);
  const rawDir = cleanCell(row[h['收/支']]).replace(/\s/g, '');
  const status = cleanCell(row[h['交易状态']]);
  const amount = parseAmount(row[h['金额']]);
  const direction = rawDir === '支出' ? 'expense' : rawDir === '收入' ? 'income' : 'neutral';
  const isRefund = alipayCategory.includes('退款') || status === '退款成功';
  const voided = !isRefund && status === '交易关闭';
  const target = normalizeCategory(isRefund ? '退款' : classifyAlipay({ alipayCategory, counterparty, item }));
  return {
    id: cleanCell(row[h['交易订单号']]),
    source: 'alipay',
    time: parseDate(h['交易时间'] != null ? row[h['交易时间']] : row[0]),
    direction,
    amount,
    category: target.name,
    categoryId: target.id,
    subcategory: isRefund ? '' : target.legacySub,
    counterparty,
    item,
    method: cleanCell(row[h['收/付款方式']]),
    status,
    isRefund,
    voided,
    raw: { alipayCategory, rawDir },
  };
}

export function mergeRecords(groups) {
  const seen = new Set();
  const records = [];
  let duplicates = 0;
  for (const group of groups) {
    for (const rec of group.records) {
      const key = `${rec.source}:${rec.id}`;
      if (seen.has(key)) {
        duplicates++;
        continue;
      }
      seen.add(key);
      records.push(rec);
    }
  }
  records.sort((a, b) => a.time - b.time);
  return { records, duplicates };
}