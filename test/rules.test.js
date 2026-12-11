import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyWechat, classifyAlipay, NEUTRAL_CATEGORIES } from '../src/lib/rules.js';

test('微信规则命中', () => {
  assert.equal(classifyWechat({ type: '商户消费', counterparty: '好味面馆上海一分店', item: '/' }), '餐饮');
  assert.equal(classifyWechat({ type: '转账', counterparty: '26912房东 (兰果园)', item: '/' }), '居住');
  assert.equal(classifyWechat({ type: '商户消费', counterparty: '上海交通卡（复旦空中充）', item: '/' }), '交通出行');
  assert.equal(classifyWechat({ type: '转账', counterparty: '妈妈', item: '/' }), '转账红包');
  assert.equal(classifyWechat({ type: '商户消费', counterparty: '王', item: '收款方备注:二维码收款' }), '其他');
  // 商品名没有中文关键词时，要靠商户名识别游戏充值
  assert.equal(classifyWechat({ type: '商户消费', counterparty: 'miHoYo Games', item: '菲林底片×980' }), '娱乐');
  assert.equal(classifyWechat({ type: '商户消费', counterparty: 'Steam Games', item: '钱包充值' }), '娱乐');
});

test('支付宝映射与云服务覆盖', () => {
  assert.equal(classifyAlipay({ alipayCategory: '餐饮美食', counterparty: '淘宝闪购', item: '外卖订单' }), '餐饮');
  assert.equal(classifyAlipay({ alipayCategory: '日用百货', counterparty: '阿里云', item: 'Token Plan 个人版' }), '数码云服务');
  assert.equal(classifyAlipay({ alipayCategory: ' 数码电器', counterparty: '某店', item: '' }), '购物');
  assert.equal(classifyAlipay({ alipayCategory: '退款', counterparty: '某店', item: '' }), '退款');
});

test('不计收支分类集合固定', () => {
  assert.deepEqual([...NEUTRAL_CATEGORIES], ['资金流转']);
});