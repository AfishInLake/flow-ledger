<script setup>
import DropZone from '@/components/import/DropZone.vue';

defineProps({
  busy: { type: Boolean, default: false },
  progress: { type: String, default: '' },
  errors: { type: Array, default: () => [] },
});
const emit = defineEmits(['files', 'pick']);

// 三句话讲清「数据不出本机」，比一整段承诺更好扫
const promises = ['不联网', '不上传', '可清空'];

const guides = [
  {
    id: 'wechat',
    title: '微信支付：账单怎么下载',
    steps: [
      '微信 → 我 → 服务 → 钱包',
      '点右上角「账单」',
      '点「常见问题」→「下载账单」',
      '用途选「用于个人对账」，选好时间范围，填一个邮箱',
      '在邮箱里收到压缩包，解压出来的 .xlsx 就是账单',
    ],
  },
  {
    id: 'alipay',
    title: '支付宝：账单怎么下载',
    steps: [
      '支付宝 → 我的 → 账单',
      '点右上角「···」→「开具交易流水证明」',
      '用途选「用于个人对账」，选好时间范围',
      '填一个邮箱，收到压缩包后解压出来的 .csv 就是账单',
    ],
  },
  {
    id: 'cmb',
    title: '招商银行：交易流水怎么下载',
    steps: [
      '招商银行 App → 我的 → 全部功能，搜「交易流水」或「流水打印」',
      '选好时间范围，申请交易流水，文件格式选 PDF',
      '下载下来的 .pdf 直接拖进来；压缩包如果带密码，先解压出 PDF 再导入',
      '流水里包含微信/支付宝的扣款，和钱包账单一起导入会重复计算，建议二选一',
    ],
  },
  {
    id: 'ccb',
    title: '建设银行：交易流水怎么下载',
    steps: [
      '建设银行 App → 我的账户 → 活期账户 → 更多 →「交易明细」',
      '选好起止日期，点「导出」，文件格式选 Excel 或 PDF',
      '下载下来的 hqmx_*.xls 或 hqmx_*.pdf 直接拖进来',
      '流水里包含微信/支付宝的扣款，和钱包账单一起导入会重复计算，建议二选一',
    ],
  },
  {
    id: 'boc',
    title: '中国银行：交易流水怎么下载',
    steps: [
      '中国银行 App → 我的 → 更多 →「交易流水」或「流水打印」',
      '选好时间范围，导出 PDF 格式的明细',
      '导出时设置的打开口令要记下来，导入时会弹框让你输入；口令只用于本次导入，不会保存',
      '流水里包含微信/支付宝的扣款，和钱包账单一起导入会重复计算，建议二选一',
    ],
  },
];
</script>

<template>
  <section class="welcome">
    <div class="welcome-head">
      <h2>导入账单，先看结论</h2>
      <p>微信支付、支付宝、招商银行、建设银行和中国银行流水都能读，几份一起导入也可以。文件只在你自己的浏览器里解析。</p>
    </div>

    <div class="welcome-actions">
      <button type="button" class="btn btn-primary btn-lg" :disabled="busy" @click="emit('pick')">选择文件</button>
      <span class="chip chip-static">支持的格式：微信 .xlsx / .csv · 支付宝 .csv · 招行 .pdf · 建行 .xls / .pdf · 中行 .pdf</span>
    </div>

    <ul class="welcome-tags">
      <li v-for="item in promises" :key="item">{{ item }}</li>
    </ul>

    <DropZone :busy="busy" :progress="progress" @files="emit('files', $event)" />

    <div v-if="errors.length" class="alert">
      <p v-for="(item, index) in errors" :key="index">{{ item }}</p>
      <p class="alert-tip">不是这几家的账单？确认一下文件是从官方「个人对账」入口导出的原始文件，不要手动改过表头。银行流水目前支持招商银行、建设银行、中国银行导出的明细。</p>
    </div>

    <div class="guides">
      <details v-for="guide in guides" :key="guide.id" class="guide">
        <summary>
          <span>{{ guide.title }}</span>
          <span class="guide-toggle" aria-hidden="true"></span>
        </summary>
        <ol class="guide-steps">
          <li v-for="(step, index) in guide.steps" :key="index">{{ step }}</li>
        </ol>
      </details>
    </div>
  </section>
</template>