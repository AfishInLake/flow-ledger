import { GROUP_NAMES } from './taxonomy.js';

// UI 只暴露 12 个公共大类；旧细分分类在 taxonomy.js 里迁移。
export const CATEGORIES = [...GROUP_NAMES, '退款'];

export const NEUTRAL_CATEGORIES = ['资金流转'];

const WX_RULES = [
  ['提现还款', /信用卡还款|提现/],
  ['投资理财', /理财通|零钱通|基金/],
  ['转账红包', /红包/],
  ['居住', /房东|房租|租金|公寓|物业|置业|水费|电费|燃气/],
  ['交通出行', /地铁|公交|打车|滴滴|高德|出租|加油|停车|12306|铁路|单车|哈啰|青桔|交通卡|一卡通|中铁/],
  ['买菜生鲜', /超市|生鲜|菜场|菜市|水果|果品|盒马|永辉|大润发/],
  ['餐饮', /餐饮|外卖|汉堡|炸鸡|咖啡|luckin|瑞幸|蜜雪|麦当劳|肯德基|星巴克|馄饨|面馆|饭店|烧烤|火锅|麻辣烫|米线|饺子|锅贴|包子|早餐|小炒|灌饼|奶茶|茶饮|零食|便利|粉丝汤/i],
  ['数码云服务', /阿里云|腾讯云|华为云|云服务|token|api|软件|数码|电子|服务器|深度求索|火山引擎/i],
  ['通讯', /话费|流量|移动|联通|电信/],
  ['娱乐', /电影|游戏|gam(e|es)\b|miHoYo|米哈游|hoyoverse|点券|原神|崩坏|绝区零|影院|ktv|会员|音乐|演出|爱奇艺|优酷|哔哩/i],
  ['医疗健康', /药|医院|诊所|挂号|口腔|体检/],
  ['学习办公', /图书|书店|当当|课程|教育|文具|打印|复印/],
  ['购物', /淘宝|天猫|京东|拼多多|抖音|商城|百货|商场|购物|旗舰店|专卖店|烟酒|商行/],
];

export function classifyWechat({ type = '', counterparty = '', item = '' }) {
  if (type.includes('退款')) return '退款';
  const text = `${type} ${counterparty} ${item}`;
  for (const [category, re] of WX_RULES) if (re.test(text)) return category;
  if (type === '转账') return '转账红包';
  if (type.includes('收款')) return '转账红包';
  return '其他';
}

const ALIPAY_MAP = {
  餐饮美食: '餐饮',
  日用百货: '购物',
  数码电器: '购物',
  家居家装: '购物',
  文化休闲: '娱乐',
  交通出行: '交通出行',
  生活服务: '其他',
  商业服务: '其他',
  充值缴费: '通讯',
  医疗健康: '医疗健康',
  教育培训: '学习办公',
  服饰装扮: '购物',
  爱车养车: '交通出行',
  转账红包: '转账红包',
  投资理财: '投资理财',
  信用借还: '提现还款',
  保险: '其他',
  退款: '退款',
  收入: '其他',
  其他: '其他',
};

export function classifyAlipay({ alipayCategory = '', counterparty = '', item = '' }) {
  const raw = alipayCategory.replace(/\s/g, '');
  if (raw.includes('退款')) return '退款';
  const text = `${counterparty} ${item}`;
  if (/阿里云|腾讯云|华为云|云服务|token|api|软件/i.test(text)) return '数码云服务';
  if (/房东|房租|物业/.test(text)) return '居住';
  return ALIPAY_MAP[raw] || '其他';
}

// 银行流水没有商户分类，只能从「摘要 + 对手信息」推；对手多是支付通道和公司全名
const BANK_RULES = [
  ['提现还款', /信用卡还款|还款|提现/],
  ['投资理财', /理财|基金|证券|保险/],
  ['转账红包', /微信转账|支付宝转账|转账|红包/],
  ['居住', /置业|房东|房租|租金|公寓|物业|水费|电费|燃气/],
  ['交通出行', /中铁|铁路|地铁|公交|一卡通|打车|滴滴|高德|加油|停车|单车|出行/],
  ['通讯', /中国移动|中国联通|中国电信|话费|流量/],
  ['娱乐', /企鹅科技|酷我|优酷|爱奇艺|腾讯视频|网易云|游戏|电影|影院|ktv|音乐/i],
  ['医疗健康', /医院|药房|诊所|口腔|体检/],
  ['学习办公', /书店|新华|图书|文具|打印|课程|教育/],
  ['买菜生鲜', /超市|生鲜|菜场|菜市|水果|盒马|永辉|大润发/],
  ['餐饮', /拉扎斯|饿了么|美团|蜜雪|包子|面馆|肯德基|麦当劳|星巴克|瑞幸|咖啡|餐饮|饭店|烧烤|火锅|奶茶|食品/],
  ['购物', /绿联|京东|淘宝|天猫|拼多多|商城|百货|购物|专卖店|旗舰店/],
  ['数码云服务', /腾讯云|阿里云|华为云|云服务|软件|数码/],
];

export function classifyBank({ summary = '', counterparty = '', holder = '' }) {
  if (summary.includes('退款')) return '退款';
  if (summary.includes('工资') || summary.includes('结息') || summary.includes('利息')) return '其他';
  // 自己给自己转账（对手名就是户名）不算收支
  if (holder && counterparty.includes(holder)) return '转账红包';
  const text = `${summary} ${counterparty}`;
  for (const [category, re] of BANK_RULES) if (re.test(text)) return category;
  return '其他';
}