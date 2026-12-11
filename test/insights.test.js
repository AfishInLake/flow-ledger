import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInsight } from '../src/lib/insights.js';

test('结论句包含金额、最大分类与占比', () => {
  const totals = { expense: 1000, income: 3000, balance: 2000, avgDaily: 33.33, days: 30, count: 12 };
  const insight = buildInsight(totals, [{ name: '餐饮', share: 0.32, amount: 320 }], [{ name: '美团', count: 7 }]);
  assert.match(insight.headline, /¥1,000\.00/);
  assert.match(insight.headline, /餐饮/);
  assert.match(insight.headline, /32%/);
  assert.match(insight.detail, /美团/);
  assert.match(insight.detail, /结余/);
});

test('没有分类时只报金额', () => {
  const totals = { expense: 88, income: 0, balance: -88, avgDaily: 8, days: 11, count: 3 };
  const insight = buildInsight(totals, [], []);
  assert.match(insight.headline, /¥88\.00/);
});

test('没有可统计记录时给出引导', () => {
  const insight = buildInsight({ count: 0 }, [], []);
  assert.match(insight.headline, /没有可统计/);
  assert.match(insight.detail, /时间范围|设置/);
});