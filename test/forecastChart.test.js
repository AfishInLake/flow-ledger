import test from 'node:test';
import assert from 'node:assert/strict';

import { balanceOption, forecastOption, settlementOption } from '../src/utils/chartOptions.js';

// 只测「标点标签显示什么」：金额写进 value，formatter 拿到的一定是真实余额
const forecast = {
  startBalance: 7947.23,
  path: [
    { date: '2026-12-11', balance: 7900 },
    { date: '2026-12-14', balance: 7714.19 },
  ],
  low: { date: '2026-12-14', balance: 7714.19 },
  end: { date: '2027-01-10', balance: 11575.42 },
};

test('预测的谷底和月末标点带着金额，标签不是 ¥0', () => {
  const option = forecastOption([{ date: '2026-12-10', balance: 7947.23 }], forecast);
  const { data, label } = option.series[1].markPoint;
  assert.equal(data[0].value, 7714.19);
  assert.equal(data[1].value, 11575.42);
  assert.equal(label.formatter(data[0]), '¥7,714');
  assert.equal(label.formatter(data[1]), '¥11,575');
});

test('复盘图和下月预测同一套画法：实际实线 + 预测虚线 + 低点/月末标点', () => {
  const iso = (date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const rows = Array.from({ length: 30 }, (_, index) => ({
    date: iso(new Date(2026, 10, 11 + index)),
    lower: 900 - index * 10,
    base: index === 5 ? 300 : 1000 - index * 10,
    upper: 1100 - index * 10,
    actual: 1000 - index * 10 + (index === 5 ? -20 : 15),
  }));
  const option = settlementOption(rows);

  assert.equal(option.xAxis.data.length, 30);
  assert.deepEqual(option.xAxis.data.slice(0, 2), ['11-11', '11-12']);
  assert.deepEqual(option.series.map((item) => item.name), ['实际余额', '预测']);
  assert.notEqual(option.series[0].lineStyle.type, 'dashed');
  assert.ok(option.series[0].areaStyle);
  assert.deepEqual(option.series[0].data, rows.map((row) => row.actual));
  assert.equal(option.series[1].lineStyle.type, 'dashed');
  assert.deepEqual(option.series[1].data, rows.map((row) => row.base));
  assert.deepEqual(option.legend.data, ['实际余额', '预测']);

  // 标点和下月预测图一致：预测的最低点和月末，金额写进 value
  const marks = option.series[1].markPoint.data;
  assert.equal(marks[0].value, 300);
  assert.equal(marks[0].coord[0], '11-16');
  assert.equal(option.series[1].markPoint.label.formatter({ value: 300 }), '¥300.00');
  assert.equal(marks[1].value, rows.at(-1).base);
  assert.equal(marks[1].coord[0], '12-10');

  const tip = option.tooltip.formatter([
    { axisValueLabel: '11-11', marker: '', seriesName: '实际余额', value: 1015 },
    { axisValueLabel: '11-11', marker: '', seriesName: '预测', value: 1000 },
  ]);
  assert.ok(tip.includes('实际余额：¥1,015') && tip.includes('预测：¥1,000'), tip);
});

test('余额不到一块钱时，最低点标签保留两位小数', () => {
  const option = balanceOption([
    { date: '2026-03-11', balance: 0.14 },
    { date: '2026-12-10', balance: 7874.54 },
  ]);
  const { label } = option.series[0].markPoint;
  assert.equal(label.formatter({ value: 0.14 }), '¥0.14');
  assert.equal(label.formatter({ value: 7874.54 }), '¥7,875');
});