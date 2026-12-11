<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import AppShell from './components/layout/AppShell.vue';
import AppFooter from './components/layout/AppFooter.vue';
import SettingsDrawer from './components/layout/SettingsDrawer.vue';
import SectionCard from './components/layout/SectionCard.vue';
import WelcomePanel from './components/welcome/WelcomePanel.vue';
import PeriodBar from './components/controls/PeriodBar.vue';
import FilterBar from './components/controls/FilterBar.vue';
import HomePage from './components/home/HomePage.vue';
import ReconcilePage from './components/reconcile/ReconcilePage.vue';
import LedgerNote from './components/feedback/LedgerNote.vue';
import Toast from './components/feedback/Toast.vue';
import CalendarHeatmap from './components/charts/CalendarHeatmap.vue';
import AmountSpread from './components/charts/AmountSpread.vue';
import HourSpend from './components/charts/HourSpend.vue';
import CategoryRanking from './components/charts/CategoryRanking.vue';
import MerchantRanking from './components/charts/MerchantRanking.vue';
import MethodBreakdown from './components/charts/MethodBreakdown.vue';
import TrendDaily from './components/charts/TrendDaily.vue';
import DailyStructure from './components/charts/DailyStructure.vue';
import TrendCumulative from './components/charts/TrendCumulative.vue';
import TrendMonthly from './components/charts/TrendMonthly.vue';
import BiggestExpenses from './components/analysis/BiggestExpenses.vue';
import WeekdaySpend from './components/analysis/WeekdaySpend.vue';
import TopFlows from './components/analysis/TopFlows.vue';
import IncomeStructure from './components/analysis/IncomeStructure.vue';
import RankTable from './components/tables/RankTable.vue';
import OtherCleanupCard from './components/analysis/OtherCleanupCard.vue';
import CashForecast from './components/analysis/CashForecast.vue';
import BillPairs from './components/analysis/BillPairs.vue';
import DetailTable from './components/detail/DetailTable.vue';
import RecordCards from './components/detail/RecordCards.vue';
import DetailFooter from './components/detail/DetailFooter.vue';
import CategoryMarkDialog from './components/detail/CategoryMarkDialog.vue';
import PasswordDialog from './components/import/PasswordDialog.vue';
import RecordSheet from './components/records/RecordSheet.vue';
import { useBills } from './composables/useBills.js';
import { useLedger } from './composables/useLedger.js';
import { useCategoryRules } from './composables/useCategoryRules.js';
import { useOverrides } from './composables/useOverrides.js';
import { useTaxonomy } from './composables/useTaxonomy.js';
import { useScope } from './composables/useScope.js';
import { useFilters } from './composables/useFilters.js';
import { useExport } from './composables/useExport.js';
import { usePeriod } from './composables/usePeriod.js';
import { useTab } from './composables/useTab.js';
import { useMedia } from './composables/useMedia.js';
import { useToast } from './composables/useToast.js';
import { useViewMode } from './composables/useViewMode.js';
import {
  computeTotals,
  monthlyRows,
  dailyRows,
  dailyCategoryRows,
  cumulativeRows,
  categoryRows,
  counterpartyRows,
  methodRows,
  weekdayRows,
  amountBucketRows,
  hourRows,
  topExpenseRecords,
  balanceRows,
  balanceSpan,
  topRecords,
  incomeRows,
  subcategoryRows,
} from './lib/stats.js';
import { fmtDay, monthOptions, rangeOf } from './lib/period.js';
import { SOURCE_TEXT, ledgerOf, ledgerOfSource } from './lib/sources.js';
import { applyCategoryRules, countRuleMatches } from './lib/categoryRules.js';
import { applyOverrides, recordKey } from './lib/overrides.js';
import { applyTagEffects } from './lib/tags.js';
import { applyTaxonomyToRecords, GROUP_BY_NAME, PUBLIC_GROUPS } from './lib/taxonomy.js';
import { buildHomeSummary, buildTodos } from './lib/home.js';
import { buildForecast, backtestForecast } from './lib/forecast.js';
import { linkRefunds } from './lib/refunds.js';
import { loadPairs, savePairs, manualPairOf, pairKeyOf, PAIRS_VERSION, confirmedInternalKeys } from './lib/pairs.js';
import { matchLedgerOverlap } from './lib/overlap.js';
import { auditBankAccounts } from './utils/reconcile.js';
import { fmtDate, fmtMoney, round2 } from './utils/format.js';

const {
  groups,
  errors,
  busy,
  progress,
  restored,
  savedAt,
  storageState,
  hydrated,
  records,
  duplicates,
  pendingPassword,
  passwordError,
  passwordTrying,
  addFiles,
  submitPassword,
  cancelPassword,
  removeGroup,
  clearAll,
} = useBills();
const {
  rules: categoryRules,
  addRule: addCategoryRule,
  removeRule: removeCategoryRule,
  renameSubcategory: renameRuleSubcategory,
  clearRules: clearCategoryRules,
} = useCategoryRules();
const {
  overrides,
  setOverride,
  removeOverride,
  renameSubcategory: renameOverrideSubcategory,
  removeTag,
  clearAll: clearOverrides,
} = useOverrides();
const {
  taxonomy,
  add: addL2,
  remove: removeL2,
  rename: renameL2,
  setBucketGroup,
  reset: resetTaxonomy,
} = useTaxonomy();
// 配对状态存本机：确认过的卡间互转从预测里剔除，解除的退款不再自动复活。
// 只影响统计口径，余额链和明细都不动。
const pairsState = ref(loadPairs());
const linkedRecords = computed(() => linkRefunds(records.value, pairsState.value));
const adjustedRecords = computed(() => applyCategoryRules(linkedRecords.value, categoryRules.value));
// 单笔覆盖最后落到记录上：排除/分类/标签/备注都会影响账本、统计和首页
// 标签的连带分类（工资→其他）也要在载入时归位，老数据才不会漏算工资
const overriddenRecords = computed(() =>
  applyTaxonomyToRecords(
    applyTagEffects(applyOverrides(adjustedRecords.value, overrides.value.items)),
    taxonomy.value,
  ),
);
const { ledger, options: ledgerOptions, ledgerRecords } = useLedger(overriddenRecords);
const { transfers, refundsOffset, scope } = useScope(ledger);
const { tab, go } = useTab();
const { period, scoped, range, caption, customStart, customEnd, setCustomRange, reset: resetPeriod } = usePeriod(ledgerRecords, ledger);
const { toasts, toast } = useToast();
const { view } = useViewMode();
const { downloadCsv, downloadXlsx } = useExport();

const {
  keyword,
  source,
  direction,
  category,
  from,
  to,
  min,
  max,
  tags,
  exclude,
  refundUnmatched,
  sortKey,
  sortDir,
  filtered,
  categories,
  toggleSort,
  resetFilters,
} = useFilters(scoped);

const isMobile = useMedia('(max-width: 720px)');

// 明细页：单笔详情面板。标签候选取自当前账本 + 当前期间（scoped），
// 钱包筛选里不该冒出只有银行卡才有的标签。
const sheetOpen = ref(false);
const selectedRecord = ref(null);
const selectedKey = computed(() => (selectedRecord.value ? recordKey(selectedRecord.value) : ''));
// 只有这笔真的有覆盖记录时才显示「清除本笔记覆盖」，避免点了没反应的假按钮
const selectedHasOverride = computed(() =>
  selectedRecord.value ? Boolean(overrides.value.items[recordKey(selectedRecord.value)]) : false,
);
const tagOptions = computed(() =>
  [...new Set(scoped.value.flatMap((rec) => rec.tags || []))].sort((a, b) => a.localeCompare(b, 'zh-CN')),
);
// 设置抽屉的标签汇总：同一份 scoped，带上每个标签的笔数
const tagList = computed(() => {
  const map = new Map();
  for (const rec of scoped.value) {
    for (const tag of rec.tags || []) map.set(tag, (map.get(tag) || 0) + 1);
  }
  return [...map.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
});

const hasData = computed(() => records.value.length > 0);
const isBank = computed(() => ledger.value === 'bank');
const sourceOptions = computed(() => {
  const seen = new Set(ledgerRecords.value.map((rec) => rec.source));
  return Object.entries(SOURCE_TEXT)
    .filter(([value]) => seen.has(value))
    .map(([value, label]) => ({ value, label }));
});
const totals = computed(() => computeTotals(scoped.value, scope.value));
// 明细页底部的结算栏：跟着当前筛选结果实时重算（不分页，一次给全）
const detailTotals = computed(() => computeTotals(filtered.value, scope.value));
const monthly = computed(() => monthlyRows(scoped.value, scope.value));
const daily = computed(() => dailyRows(scoped.value, scope.value));
const categoryList = computed(() => categoryRows(scoped.value, scope.value));
const categoryNames = computed(() => categoryList.value.map((row) => row.name));

// 分析页的小类钻取：默认选当前支出最高的公共大类
const subGroupId = ref('food');
watch(
  categoryList,
  (rows) => {
    const available = rows.map((row) => GROUP_BY_NAME.get(row.name)?.id).filter(Boolean);
    if (!available.includes(subGroupId.value)) subGroupId.value = available[0] || 'other';
  },
  { immediate: true },
);
const subcategoryList = computed(() => subcategoryRows(scoped.value, scope.value, subGroupId.value));
const subGroupTotal = computed(() => {
  const group = PUBLIC_GROUPS.find((item) => item.id === subGroupId.value);
  return categoryList.value.find((row) => row.name === group?.name)?.amount || 0;
});
const incomeList = computed(() => incomeRows(scoped.value, scope.value));
// 日 × 分类：分析页「每天花在什么地方」用来画堆叠柱和表格
const dailyCategoryList = computed(() => dailyCategoryRows(scoped.value, scope.value));
const cumulative = computed(() => cumulativeRows(scoped.value, scope.value));
// 「其他」里还没归类的对方：给个入口一键标记，避免分类一直堆在「其他」
const otherMerchants = computed(() =>
  counterpartyRows(
    scoped.value.filter((rec) => rec.category === '其他'),
    scope.value,
    10,
  ),
);
const merchantList = computed(() => counterpartyRows(scoped.value, scope.value, 20));
const methodList = computed(() => methodRows(scoped.value, scope.value));
const weekdayList = computed(() => weekdayRows(scoped.value, scope.value));
const amountBuckets = computed(() => amountBucketRows(scoped.value, scope.value));
const hourList = computed(() => hourRows(scoped.value, scope.value));
const biggest = computed(() => topExpenseRecords(scoped.value, scope.value, 5));
// 银行账本：余额曲线 + 大额收支，钱包账本用不上这两个
const balanceSeries = computed(() => balanceRows(scoped.value));

// 预测用全部银行卡流水（不受区间筛选影响），图上只画最近 120 天，否则一年的曲线挤成一团
const internalKeys = computed(() => confirmedInternalKeys(pairsState.value));
const cashForecast = computed(() =>
  isBank.value ? buildForecast(ledgerRecords.value, { internal: internalKeys.value }) : null,
);
// 回测用同一本账往回退 30 天，和真实逐日对账
const cashBacktest = computed(() =>
  isBank.value ? backtestForecast(ledgerRecords.value, { internal: internalKeys.value }) : null,
);
const forecastHistory = computed(() => {
  const rows = balanceRows(ledgerRecords.value);
  const last = rows.at(-1);
  if (!last) return [];
  const cutoff = new Date(`${last.date}T12:00:00`);
  cutoff.setDate(cutoff.getDate() - 120);
  const key = fmtDate(cutoff);
  return rows.filter((row) => row.date >= key);
});
// 区间期初/期末结余：期初会把第一天已发生的交易还原回去。
// 第二个参数传整本账：区间内没交易的卡，余额也得算进合计
const balanceSpanData = computed(() => balanceSpan(scoped.value, ledgerRecords.value));
const bigFlowsWide = computed(() => topRecords(scoped.value, scope.value, 10));

// 首页：结论指标 + 待办，都按当前账本的期间重算。
// 生活消费永远是消费视角：转账/充值/提现不进三桶（房租、给家人靠标签/分类转成普通支出）。
const consumptionScope = computed(() => ({ transfers: 'none', refundsOffset: refundsOffset.value }));
const homeSummary = computed(() => buildHomeSummary(scoped.value, consumptionScope.value, taxonomy.value.buckets));
// 最近记录用整段时间的最后 5 笔，不受明细页筛选影响
const recent = computed(() => [...scoped.value].sort((a, b) => b.time - a.time).slice(0, 5));

// 对账页只看两本账能不能对上：跨账本重叠笔数 + 银行余额是否连续
const walletRecords = computed(() => overriddenRecords.value.filter((rec) => ledgerOf(rec) === 'wallet'));
const bankRecords = computed(() => overriddenRecords.value.filter((rec) => ledgerOf(rec) === 'bank'));
const overlap = computed(() =>
  walletRecords.value.length && bankRecords.value.length
    ? matchLedgerOverlap(walletRecords.value, bankRecords.value)
    : null,
);
const bankAudits = computed(() =>
  bankRecords.value.length ? auditBankAccounts(bankRecords.value) : [],
);
// 首页只关心「都通过了吗、共验了多少笔」；分卡明细去对账页看
const bankAudit = computed(() => {
  if (!bankAudits.value.length) return null;
  const all = bankAudits.value.map((item) => item.audit);
  return {
    ok: all.every((audit) => audit.ok),
    checked: all.reduce((sum, audit) => sum + audit.checked, 0),
    breaks: all.flatMap((audit) => audit.breaks),
  };
});
// 首页待办：重叠是全量的，两本账都看得到；余额断点只跟银行卡有关
const todos = computed(() =>
  buildTodos(scoped.value, scope.value, {
    overlap: overlap.value,
    audit: isBank.value ? bankAudit.value : null,
  }),
);
// 没有联机余额字段时 audit.checked 为 0，这时不显示「连续/断点」
const hasBankAudit = computed(() => Boolean(bankAudit.value && bankAudit.value.checked));
// 对账页是全量的：退款也按两本账加起来算，不受期间影响
const refundStats = computed(() => {
  const wallet = computeTotals(walletRecords.value, scope.value);
  const bank = computeTotals(bankRecords.value, scope.value);
  return {
    refund: round2(wallet.refund + bank.refund),
    refundMatched: round2(wallet.refundMatched + bank.refundMatched),
    refundUnmatched: round2(wallet.refundUnmatched + bank.refundUnmatched),
  };
});
// 单笔详情面板：从对账页点重叠记录进来时，顺带告诉它另一本账的对应那笔。
// 这里按 source:id 比，不按对象身份：ref 会把记录包成 reactive 代理，直接 === 对不上。
const selectedOverlap = computed(() => {
  if (!selectedRecord.value || !overlap.value) return null;
  const key = recordKey(selectedRecord.value);
  return overlap.value.pairs.find(
    (pair) => recordKey(pair.wallet) === key || recordKey(pair.bank) === key,
  ) || null;
});
// 详情面板得知道这笔是从哪本账打开的：从银行卡侧进来时该说「钱包那笔」而不是它自己
const selectedOverlapSide = computed(() => {
  if (!selectedOverlap.value || !selectedRecord.value) return 'wallet';
  return recordKey(selectedOverlap.value.bank) === recordKey(selectedRecord.value) ? 'bank' : 'wallet';
});

const rangeText = computed(() => {
  const { start, end } = range.value;
  return start && end ? `${fmtDay(start)} ~ ${fmtDay(end)}` : '';
});

// 首页自己显示期间说明，避免和上面那行 range-meta 重复
const homeCaption = computed(() => (rangeText.value ? `${caption.value} · ${rangeText.value}` : caption.value));

const months = computed(() => monthOptions(ledgerRecords.value));
const dataRange = computed(() => rangeOf(ledgerRecords.value));
const minDay = computed(() => (dataRange.value.start ? fmtDay(dataRange.value.start) : ''));
const maxDay = computed(() => (dataRange.value.end ? fmtDay(dataRange.value.end) : ''));

const summary = computed(() => {
  const parts = groups.value
    .filter((group) => ledgerOfSource(group.kind) === ledger.value)
    .map((group) => `${group.meta.sourceLabel} ${group.records.length} 笔`);
  const dedupe = duplicates.value ? `，重复导入已合并 ${duplicates.value} 笔` : '';
  return `已导入 ${parts.join(' · ') || '0 笔'}${dedupe}`;
});

const neutralNote = computed(() => {
  if (transfers.value !== 'none' || !totals.value.neutralExpense) return '';
  return `另有转账、红包、还款 ${fmtMoney(totals.value.neutralExpense)} 没有算进支出，可以在设置里改成「转出算支出」。`;
});

// 退款默认挂回原单冲减：账单收入列里的退款不会重复算成收入，结余仍等于所有进出的净额
const refundNote = computed(() => {
  if (!refundsOffset.value || !totals.value.refund) return '';
  return `退款 ${fmtMoney(totals.value.refund)} 已冲减原支出，不算收入`;
});

const settingsOpen = ref(false);
const restoredDismissed = ref(false);
const fileInput = ref(null);
const markOpen = ref(false);
const markTarget = ref(null);

const categoryRuleList = computed(() =>
  categoryRules.value.map((rule) => ({ ...rule, count: countRuleMatches(records.value, rule.keyword) })),
);

// 恢复提示只是 reassuring，不需要一直挂着：8 秒后自动消失，也可手动关
let restoreTimer = null;
watch(
  restored,
  (value) => {
    clearTimeout(restoreTimer);
    if (!value) return;
    restoreTimer = setTimeout(() => {
      restoredDismissed.value = true;
    }, 8000);
  },
  { immediate: true },
);
onBeforeUnmount(() => clearTimeout(restoreTimer));

watch(hasData, (value) => {
  if (value) restoredDismissed.value = false;
  // 账单被清空/全部移除后没有内容可看，别停在明细或对账页
  else go('home');
});

// 存档读完仍然没有账单，说明确实没导入过：老书签里的 #records 之类回到首页
watch(hydrated, (ready) => {
  if (ready && !hasData.value) go('home');
});

function pickFiles() {
  fileInput.value?.click();
}

function onPickFiles(event) {
  const files = event.target.files;
  if (files && files.length) addFiles(files);
  event.target.value = '';
}

function handleFiles(files) {
  addFiles(files);
}

function pickCategory(name) {
  // 从首页分类 Top5 跳明细：先清掉上一轮的搜索/标签/金额区间，只留这次要看的分类
  resetFilters();
  category.value = name;
  go('records');
  toast(`已筛选「${name}」`);
}

// 首页「查看全部」：同上，避免带着首页看不到的旧筛选跳过去
function viewAllRecords() {
  resetFilters();
  go('records');
}

// 首页待办点一下就带着对应筛选去明细；对账类的直接跳对账页
function goTodo(action) {
  if (!action) return;
  if (action.tab === 'reconcile') return go('reconcile');
  resetFilters();
  const f = action.filters || {};
  if (f.category) category.value = f.category;
  if (f.direction) direction.value = f.direction;
  if (f.tags) tags.value = f.tags;
  if (f.exclude) exclude.value = f.exclude;
  if (f.refundUnmatched) refundUnmatched.value = true;
  go('records');
}

function openMark(record) {
  if (!record || !record.counterparty) {
    toast('这笔没有交易对方，没法按对方标记');
    return;
  }
  markTarget.value = { counterparty: record.counterparty, category: record.category || '其他' };
  markOpen.value = true;
}

function openMarkByName(row) {
  const name = typeof row === 'string' ? row : row.name;
  const hit = records.value.find((rec) => rec.counterparty === name);
  openMark({ counterparty: name, category: hit ? hit.category : '其他' });
}

function handleSaveMark({ keyword, category, replaceId }) {
  addCategoryRule(keyword, category, replaceId);
  const count = countRuleMatches(records.value, keyword);
  markOpen.value = false;
  toast(`已把「${keyword}」的 ${count} 笔记录标为${category}`);
}

function openRecord(record) {
  if (!record) return;
  selectedRecord.value = record;
  sheetOpen.value = true;
}

// 关闭时把选中记录一起清掉，避免明细表格残留 is-selected 高亮
function closeSheet() {
  sheetOpen.value = false;
  selectedRecord.value = null;
}

function sameTags(a = [], b = []) {
  return a.length === b.length && a.every((tag) => b.includes(tag));
}

// 只写改动过的字段：计入开关/分类/标签/备注跟当前一致就不落 patch，避免覆盖里堆空值和空壳条目。
function saveRecord(payload) {
  const rec = selectedRecord.value;
  if (!rec) return;
  // 没有单号的记录写覆盖会用一个key命中一批同名记录，直接拒绝并说明原因
  if (!rec.id) {
    closeSheet();
    toast('这笔没有单号，无法保存单笔覆盖');
    return;
  }
  const categoryChanged = payload.category !== rec.category;
  const subChanged = (payload.subcategory || '') !== (rec.subcategory || '');
  const tagsChanged = !sameTags(payload.tags, rec.tags || []);
  setOverride(recordKey(rec), {
    exclude: Boolean(rec.excludedFromSpend) === payload.exclude ? undefined : payload.exclude,
    category: categoryChanged ? payload.category : undefined,
    subcategory: categoryChanged || subChanged ? payload.subcategory : undefined,
    tags: tagsChanged ? payload.tags : undefined,
    note: payload.note === (rec.note || '') ? undefined : payload.note,
  });
  // 分类/小类/标签都没变时不建规则：同规则不会带来变化，只会让设置里多一条无效项
  if (payload.applyToMerchant && (categoryChanged || subChanged || tagsChanged)) {
    addCategoryRule(rec.counterparty, payload.category, '', {
      subcategory: payload.subcategory,
      // 只在这笔真的改过标签时才记进规则，避免把单笔的个人标签扩散给同商户
      tags: tagsChanged ? payload.tags : undefined,
    });
  }
  closeSheet();
  toast(payload.exclude ? '已设为不计入个人支出' : '已保存这笔记录');
}

function clearRecord() {
  if (selectedRecord.value) removeOverride(recordKey(selectedRecord.value));
  closeSheet();
}

function removeRuleWithToast(ruleId) {
  const rule = categoryRules.value.find((item) => item.id === ruleId);
  removeCategoryRule(ruleId);
  if (rule) toast(`已取消「${rule.keyword}」的分类标记`);
}

// 删除一个标签等于把它从所有记录上摘掉，覆盖表里只留其余字段
function handleRemoveTag(tag) {
  removeTag(tag);
  if (tags.value === tag) tags.value = '';
  toast(`已删除标签「${tag}」`);
}

function handleRemoveMark(ruleId) {
  removeRuleWithToast(ruleId);
  markOpen.value = false;
}

function handleRemoveGroup(index) {
  removeGroup(index);
  toast('已移除这份账单');
}

async function handleClearAll() {
  await clearAll();
  clearCategoryRules();
  // 标签、备注、单笔覆盖也存在本机，一起清掉才算「清除本机数据」
  clearOverrides();
  resetTaxonomy();
  resetFilters();
  // 账单都清空了，配对状态留着只会指向不存在的记录
  updatePairs({});
  // 两本账各自记住的期间/自选区间也要归位，否则清空后再导入还停在上次的区间
  resetPeriod();
  restoredDismissed.value = true;
  settingsOpen.value = false;
  // 数据清空后回到欢迎页所在的首页
  go('home');
  toast('本机数据已清除');
}

// 恢复提示条不直接一键清空：清数据有二次确认，统一走设置抽屉那条路
function openSettingsForClear() {
  restoredDismissed.value = true;
  settingsOpen.value = true;
}

function handleAddL2({ groupId, name }) {
  addL2(groupId, name);
  toast(`已添加小类「${name}」`);
}

function handleRemoveL2({ groupId, name }) {
  removeL2(groupId, name);
  toast(`已删除小类「${name}」`);
}

function handleRenameL2({ groupId, from, to }) {
  renameRuleSubcategory(groupId, from, to);
  renameOverrideSubcategory(groupId, from, to);
  renameL2(groupId, from, to);
  toast(`小类「${from}」已改为「${to}」`);
}

function handleSetBucket({ name, groupId }) {
  setBucketGroup(name, groupId);
}

function handleExport(kind) {
  if (kind === 'xlsx') downloadXlsx(filtered.value);
  else downloadCsv(filtered.value);
}

function updatePairs(items) {
  pairsState.value = { v: PAIRS_VERSION, items };
  savePairs(pairsState.value);
}

// 确认/忽略落状态；撤销把这一对从状态里删掉，回到自动判断
function handlePairStatus(status, row) {
  const items = { ...pairsState.value.items };
  const key = pairKeyOf(row.outKey, row.inKey);
  if (status) items[key] = { status: status === 'confirm' ? 'confirmed' : 'ignored', kind: row.kind };
  else delete items[key];
  updatePairs(items);
  if (status === 'confirm') {
    toast(row.kind === 'refund' ? '已确认这笔退款冲减原支出' : '已确认这次卡间互转，不计入支出');
  } else if (status === 'ignore') {
    toast(row.kind === 'refund' ? '已解除这对退款，原单恢复全额' : '已忽略这对互转');
  } else {
    toast('已撤销，这一对回到自动判断');
  }
}

function handleManualPair({ first, second }) {
  const pair = manualPairOf(first, second);
  if (!pair) {
    toast('这两笔方向相同，配不成一对');
    return;
  }
  const items = { ...pairsState.value.items };
  items[pairKeyOf(pair.outKey, pair.inKey)] = { status: 'confirmed', kind: pair.kind };
  updatePairs(items);
  toast(pair.kind === 'refund' ? '已按退款冲减原支出' : '已按卡间互转抵消，不计入支出');
}

function handleResetPairs() {
  updatePairs({});
  toast('已清除全部配对，恢复默认判断');
}
</script>

<template>
  <div class="app-root">
    <input ref="fileInput" class="sr-only" type="file" accept=".xlsx,.xls,.csv,.pdf,.zip" multiple @change="onPickFiles" />

    <AppShell
      :tab="tab"
      :ledger="ledger"
      :ledger-options="ledgerOptions"
      :has-data="hasData"
      :storage-state="storageState"
      :counts="{ records: ledgerRecords.length }"
      @update:tab="go"
      @update:ledger="ledger = $event"
      @add="pickFiles"
      @settings="settingsOpen = true"
    >
      <template #tools>
        <!-- 对账页看的是全部账单，期间和视图切换对它没意义，直接不显示 -->
        <PeriodBar
          v-if="hasData && tab !== 'reconcile'"
          :model-value="period"
          :view="view"
          :show-view="tab !== 'records'"
          :custom-start="customStart"
          :custom-end="customEnd"
          :months="months"
          :min-date="minDay"
          :max-date="maxDay"
          @update:model-value="period = $event"
          @update:view="view = $event"
          @apply-range="setCustomRange($event.start, $event.end)"
        />
      </template>

      <WelcomePanel
        v-if="!hasData"
        :busy="busy"
        :progress="progress"
        :errors="errors"
        @files="handleFiles"
        @pick="pickFiles"
      />

      <template v-else>
        <div v-if="restored && !restoredDismissed" class="restore-note">
          <span>上次导入的账单已经恢复（{{ groups.length }} 份文件）。</span>
          <span class="restore-actions">
            <button type="button" class="link" @click="openSettingsForClear">去设置清除</button>
            <button type="button" class="link" @click="restoredDismissed = true">知道了</button>
          </span>
        </div>

        <p v-if="tab !== 'home' && tab !== 'reconcile'" class="range-meta">{{ caption }}<template v-if="rangeText"> · {{ rangeText }}</template></p>

        <div v-if="errors.length" class="alert">
          <p v-for="(item, index) in errors" :key="index">{{ item }}</p>
        </div>

        <!-- 对账页自己说明口径，别再叠一条「两本账互不去重」的账本说明 -->
        <LedgerNote v-if="tab !== 'reconcile'" :ledger="ledger" :options="ledgerOptions" />

        <section v-if="tab === 'home'" class="tab-panel">
          <HomePage
            :is-bank="isBank"
            :transfers="transfers"
            :totals="totals"
            :summary="homeSummary"
            :todos="todos"
            :monthly="monthly"
            :daily="daily"
            :categories="categoryList"
            :recent="recent"
            :balance-series="balanceSeries"
            :span="balanceSpanData"
            :audit="hasBankAudit ? bankAudit : null"
            :caption="homeCaption"
            @todo-go="goTodo"
            @pick-category="pickCategory"
            @view-all="viewAllRecords"
            @open-record="openRecord"
          />
          <p class="footnote">{{ summary }}<template v-if="refundNote">；{{ refundNote }}</template><template v-if="neutralNote">；{{ neutralNote }}</template></p>
        </section>

        <section v-else-if="tab === 'records'" class="tab-panel records-panel">
          <SectionCard title="全部记录" hint="搜索、筛选、导出都在这页；点分类可以标记这个对方">
            <FilterBar
              v-model:keyword="keyword"
              v-model:source="source"
              v-model:direction="direction"
              v-model:category="category"
              v-model:tags="tags"
              v-model:exclude="exclude"
              v-model:refund-unmatched="refundUnmatched"
              v-model:from="from"
              v-model:to="to"
              v-model:min="min"
              v-model:max="max"
              :categories="categories"
              :sources="sourceOptions"
              :tag-options="tagOptions"
              @reset="resetFilters"
            />
            <DetailTable
              v-if="!isMobile"
              :rows="filtered"
              :sort-key="sortKey"
              :sort-dir="sortDir"
              :selected-key="selectedKey"
              @sort="toggleSort"
              @mark="openMark"
              @open="openRecord"
            />
            <RecordCards v-else :rows="filtered" @mark="openMark" @open="openRecord" />
            <DetailFooter
              :count="filtered.length"
              :records-total="scoped.length"
              :income="detailTotals.income"
              :expense="detailTotals.expense"
              :balance="detailTotals.balance"
              @export="handleExport"
            />
          </SectionCard>
        </section>

        <section v-else-if="tab === 'analysis'" class="tab-panel">
          <template v-if="isBank">
            <CashForecast
              v-if="cashForecast"
              :history="forecastHistory"
              :forecast="cashForecast"
              :backtest="cashBacktest"
            />
            <BillPairs
              :records="ledgerRecords"
              :state="pairsState"
              @confirm="handlePairStatus('confirm', $event)"
              @ignore="handlePairStatus('ignore', $event)"
              @restore="handlePairStatus(null, $event)"
              @manual="handleManualPair"
              @reset="handleResetPairs"
            />
            <CategoryRanking :rows="categoryList" :total="totals.expense" @pick="pickCategory" />
            <section class="card">
              <div class="section-head">
                <h2>小类分布</h2>
                <select v-model="subGroupId" aria-label="选择大类查看小类">
                  <option v-for="group in PUBLIC_GROUPS" :key="group.id" :value="group.id">{{ group.name }}</option>
                </select>
              </div>
              <RankTable :rows="subcategoryList" name-label="小类" :total="subGroupTotal" ranked />
            </section>
            <IncomeStructure :rows="incomeList" />
            <AmountSpread :rows="amountBuckets" :total="totals.expense" />
            <TopFlows :expense="bigFlowsWide.expense" :income="bigFlowsWide.income" />
            <TrendMonthly :rows="monthly" />
          </template>
          <template v-else>
            <div class="split">
              <CategoryRanking :rows="categoryList" :total="totals.expense" @pick="pickCategory" />
              <MethodBreakdown :rows="methodList" :total="totals.expense" />
            </div>
            <section class="card">
              <div class="section-head">
                <h2>小类分布</h2>
                <select v-model="subGroupId" aria-label="选择大类查看小类">
                  <option v-for="group in PUBLIC_GROUPS" :key="group.id" :value="group.id">{{ group.name }}</option>
                </select>
              </div>
              <RankTable :rows="subcategoryList" name-label="小类" :total="subGroupTotal" ranked />
            </section>
            <OtherCleanupCard :rows="otherMerchants" @mark="openMarkByName" />
            <MerchantRanking :rows="merchantList" :total="totals.expense" @mark="openMarkByName" />
            <CalendarHeatmap :rows="daily" />
            <div class="split">
              <WeekdaySpend :rows="weekdayList" :total="totals.expense" />
              <HourSpend :rows="hourList" :total="totals.expense" />
            </div>
            <AmountSpread :rows="amountBuckets" :total="totals.expense" />
            <BiggestExpenses :rows="biggest" />
            <IncomeStructure :rows="incomeList" />
            <TrendDaily :rows="daily" />
            <DailyStructure :rows="dailyCategoryList" :categories="categoryNames" />
            <TrendCumulative :rows="cumulative" />
            <TrendMonthly :rows="monthly" />
          </template>
        </section>

        <!-- 对账：重叠只做证据级标注，余额看银行流水自己的联机余额 -->
        <section v-else-if="tab === 'reconcile'" class="tab-panel">
          <ReconcilePage
            :overlap="overlap"
            :audits="bankAudits"
            :refunds="refundStats"
            :has-wallet="walletRecords.length > 0"
            :has-bank="bankRecords.length > 0"
            @open-record="openRecord"
          />
        </section>
      </template>

      <template #footer>
        <AppFooter />
      </template>
    </AppShell>

    <SettingsDrawer
      :open="settingsOpen"
      :groups="groups"
      :transfers="transfers"
      :refunds-offset="refundsOffset"
      :saved-at="savedAt"
      :storage-state="storageState"
      :category-rules="categoryRuleList"
      :tags="tagList"
      @close="settingsOpen = false"
      @update:transfers="transfers = $event"
      @update:refundsOffset="refundsOffset = $event"
      @remove-group="handleRemoveGroup"
      @remove-rule="removeRuleWithToast"
      @remove-tag="handleRemoveTag"
      :taxonomy="taxonomy"
      @add-l2="handleAddL2"
      @remove-l2="handleRemoveL2"
      @rename-l2="handleRenameL2"
      @set-bucket="handleSetBucket"
      @clear-all="handleClearAll"
    />

    <CategoryMarkDialog
      :open="markOpen"
      :record="markTarget"
      :records="records"
      :rules="categoryRules"
      @close="markOpen = false"
      @save="handleSaveMark"
      @remove="handleRemoveMark"
    />

    <PasswordDialog
      :open="Boolean(pendingPassword)"
      :file-name="pendingPassword?.file?.name || ''"
      :error="passwordError"
      :busy="passwordTrying"
      @submit="submitPassword"
      @cancel="cancelPassword"
    />

    <RecordSheet
      :open="sheetOpen"
      :record="selectedRecord"
      :records="overriddenRecords"
      :impact-records="scoped"
      :rules="categoryRules"
      :has-override="selectedHasOverride"
      :overlap-pair="selectedOverlap"
      :overlap-side="selectedOverlapSide"
      :subcategories="taxonomy.subcategories"
      @close="closeSheet"
      @save="saveRecord"
      @remove="clearRecord"
    />

    <Toast :toasts="toasts" />
  </div>
</template>