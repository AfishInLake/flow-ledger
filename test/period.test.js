import test from 'node:test';
import assert from 'node:assert/strict';
import { ref } from 'vue';
import {
  anchorOf,
  filterByPeriod,
  filterByRange,
  monthOptions,
  periodCaption,
  rangeOf,
  fmtDay,
} from '../src/lib/period.js';
import { usePeriod } from '../src/composables/usePeriod.js';

const rec = (iso) => ({ time: new Date(iso), amount: 1 });

const records = [
  rec('2026-07-02T10:00:00'),
  rec('2026-09-15T10:00:00'),
  rec('2026-10-01T09:00:00'),
  rec('2026-11-20T23:00:00'),
  rec('2026-11-23T18:30:00'),
];

test('基准日取最后一笔账单的自然日', () => {
  const anchor = anchorOf(records);
  assert.equal(anchor.getFullYear(), 2026);
  assert.equal(anchor.getMonth(), 10);
  assert.equal(anchor.getDate(), 23);
  assert.equal(anchor.getHours(), 0);
});

test('本月以最后一笔账单所在月份为准', () => {
  const rows = filterByPeriod(records, 'month');
  assert.equal(rows.length, 2);
  assert.ok(rows.every((row) => row.time.getMonth() === 10));
});

test('近 30 天含起点当天，与前一个月初不会混淆', () => {
  const rows = filterByPeriod(records, '30d');
  assert.equal(rows.length, 2);
  const start = new Date(2026, 9, 25);
  assert.ok(rows.every((row) => row.time >= start));
});

test('全部返回原始集合', () => {
  assert.equal(filterByPeriod(records, 'all').length, records.length);
});

test('范围和文案是人话', () => {
  const anchor = anchorOf(records);
  assert.match(periodCaption('30d', anchor), /11-23/);
  assert.match(periodCaption('month', anchor), /2026 年 11 月/);
  const { start, end } = rangeOf(records);
  assert.equal(start.getDate(), 2);
  assert.equal(end.getDate(), 23);
});

test('空数据不报错', () => {
  assert.equal(anchorOf([]), null);
  assert.equal(periodCaption('all', null), '');
  assert.deepEqual(rangeOf([]), { start: null, end: null });
});

test('自定义区间包含首尾两天', () => {
  const rows = filterByRange(records, '2026-09-01', '2026-09-30');
  assert.deepEqual(
    rows.map((row) => fmtDay(row.time)),
    ['2026-09-15'],
  );
  const edge = [rec('2026-09-01T00:00:00'), rec('2026-09-30T23:59:00'), rec('2026-10-01T00:00:00')];
  assert.equal(filterByRange(edge, '2026-09-01', '2026-09-30').length, 2);
});

test('起止留空或格式不对时不做过滤', () => {
  assert.equal(filterByRange(records, '', '2026-09-30').length, records.length);
  assert.equal(filterByRange(records, '2026-09-01', '').length, records.length);
  assert.equal(filterByRange(records, '2026-09-01', 'not-a-date').length, records.length);
});

test('月份选项按时间排序，起止取自然月', () => {
  const months = monthOptions(records);
  assert.deepEqual(
    months.map((m) => m.value),
    ['2026-07', '2026-09', '2026-10', '2026-11'],
  );
  assert.deepEqual(months[0], {
    value: '2026-07',
    label: '7 月',
    title: '2026 年 7 月',
    start: '2026-07-01',
    end: '2026-07-31',
  });
  const leap = monthOptions([rec('2027-02-01T10:00:00')]);
  assert.equal(leap[0].end, '2027-02-28');
});

test('usePeriod.reset 清空两本账各自的期间与自选区间', () => {
  const ledger = ref('wallet');
  const period = usePeriod(ref(records), ledger);
  period.period.value = '30d';
  period.setCustomRange('2026-11-01', '2026-11-10');
  ledger.value = 'bank';
  period.period.value = 'month';

  period.reset();

  assert.equal(period.period.value, 'all');
  assert.equal(period.customStart.value, '');
  assert.equal(period.customEnd.value, '');
  assert.equal(period.scoped.value.length, records.length);
  ledger.value = 'wallet';
  assert.equal(period.period.value, 'all');
  assert.equal(period.customStart.value, '');
});