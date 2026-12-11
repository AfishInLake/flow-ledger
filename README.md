# 流水账本 · 本地离线的账单分析工具

把微信支付、支付宝和银行流水拖进来，在本机看清真实收支、消费结构和余额变化。所有解析都在浏览器里完成：没有后端、没有账号、不联网、不上传。

> 账单文件只停留在你的内存和浏览器 localStorage 里。仓库里不含任何真实账单、姓名或卡号。

不想装 Node：[Releases](https://github.com/AfishInLake/flow-ledger/releases/latest) 里有打包好的单文件 HTML，下载后双击就能用。

## 效果

下面这套截图用的是编造的演示账单：人名、卡号、公司、商户全部虚构，金额和日期也是随手写的。

| 首页 · 钱包账本 | 明细 · 搜索与筛选 |
| --- | --- |
| ![首页](screenshots/01-home-wallet.png) | ![明细](screenshots/02-records.png) |

| 分析 · 分类与账户结构 | 现金流预测 · 历史余额 + 未来 31 天 |
| --- | --- |
| ![分析](screenshots/03-analysis-wallet.png) | ![预测](screenshots/04-forecast.png) |

| 对账 · 重叠消费与余额连续性 | 首页 · 银行卡账本 |
| --- | --- |
| ![对账](screenshots/05-reconcile.png) | ![银行卡首页](screenshots/06-home-bank.png) |

手机端：

| 首页 | 明细 |
| --- | --- |
| ![手机首页](screenshots/07-mobile-home.png) | ![手机明细](screenshots/08-mobile-records.png) |

## 功能

**导入**

- 微信支付 xlsx、支付宝 csv（GBK）、招商银行 PDF/zip、建设银行 xls/PDF、中国银行 PDF（带打开口令时弹框输入）
- 按文件内容识别来源，不依赖文件名；同一批文件重复拖入会自动去重
- 导入后可直接看到每份账单自带的「总收/总支」与本工具算出的是否一致

**两本账，各算各的**

- 钱包账本：微信 + 支付宝，看生活消费与退款
- 银行卡账本：银行流水，看工资、房租、转账和余额曲线
- 两本账不做跨来源强行合并，避免把「微信零钱提现」和「银行卡入账」当成两笔收入

**首页**

- 本月/本期间真实收入、真实支出、真实结余、生活消费
- 待办清单：退款没配到原单、余额对不上、重叠消费等需要你确认的事

**明细**

- 按时间、来源、分类、标签、关键词筛选，支持只看不计入支出的流水
- 点任意商户即可标记分类或打标签；标记按「完整名称」精确匹配，不会误伤相似商户
- 批量规则、标签、转账配对都能持久化到本地
- 一键导出当前筛选结果为 CSV

**分析**

- 分类排行、小类下钻、商户排行、每日/每月趋势、累计曲线
- 日历热力图、时段分布、星期分布、支付方式结构、单笔金额分布
- 收入结构、大额流水 Top N、退款与转账明细

**对账**

- 银行余额连续性校验：每张卡单独成链，找出余额断裂的那一笔
- 钱包 × 银行卡同额配对：找出「同一笔消费被两边各记一次」的重叠
- 手工确认内部转账后，两边都不再计入收支

**预测**

- 自动识别房租、工资等固定项（相邻月同一天、金额相近也算）
- 现金流预测：按天给出余额路径与「省着花 / 中性 / 继续大手」三档
- 上月回测：把预测和实际余额逐日对比，看模型是否靠谱

## 快速开始

要求 Node.js **>= 20.19**。

```bash
npm install
npm run dev        # http://127.0.0.1:5173
```

构建：

```bash
npm run build      # 产出 dist/ 和可双击打开的单文件 流水账本.html
npm run build:dist # 只要 dist/，不做内联
```

`流水账本.html` 把 JS、CSS、pdf.js worker 全部内联，可以拷到任何机器上双击打开，不需要装环境，也不会发任何网络请求。

## 支持的账单

| 来源 | 格式 | 备注 |
| --- | --- | --- |
| 微信支付 | `.xlsx` | 微信导出的账单压缩包解压后得到 |
| 支付宝 | `.csv` | GBK 编码，自动识别 |
| 招商银行 | `.pdf` / `.zip` | zip 里通常是单个 PDF，直接拖 zip 也行 |
| 建设银行 | `.xls` / `.pdf` | 老式 OLE2 xls 与 PDF 两种导出口径都支持 |
| 中国银行 | `.pdf` | 有打开口令时会在导入流程里提示输入 |

新增银行需要自己写解析器：在 `src/lib/` 下加一个模块，实现「PDF 行/表格 → 记录数组」，再到 `src/lib/detect.js` 里挂上识别分支。

## 测试

```bash
npm test
```

- 222 个用例，覆盖解析、分类、统计口径、退款配对、余额对账、预测与导出
- 其中一批是真实账单的集成测试。真实账单不进仓库：把导出的文件放进 `samples/`，命名规则见 [samples/README.md](samples/README.md)，或用 `BILL_SAMPLES_DIR` 指向别的目录
- 缺哪个样本就跳过哪组用例，不影响其他测试；中国银行样本还需 `BOC_PDF_PASSWORD`
- 没有样本时 `npm test` 仍然全绿（187 通过 / 35 跳过）；装了 python3 + openpyxl 会额外校验导出的 Excel 能被第三方库打开，没装就跳过

```bash
# 带真实样本 + 中行口令
BILL_SAMPLES_DIR=~/bills BOC_PDF_PASSWORD='******' npm test
```

## 统计口径

默认口径写在 `src/lib/stats.js` 的 `DEFAULT_SCOPE`，设置面板可切换：

- 转账与资金流转：默认**不计入**收支（自己给自己、卡对卡倒账不该算收入或消费）
- 退款：默认**冲减原单**，按净额计入支出；关掉后按全额计支出、退款单独记收入
- 本人转账按「对手名 == 户名」识别，所以银行流水里的提现、还款不会被当成收入

## 隐私

- 纯前端，没有服务端、没有埋点，代码里没有任何 `fetch`/XHR 调用
- 账单数据只存在内存与浏览器 localStorage；清站点数据即清空
- 导出的 CSV 由本地生成，不经过网络
- 公开提 Issue 前，请先把金额、卡号、姓名、单位名替换掉

## 项目结构

```
.
├── src/
│   ├── components/   # 按页面分组：home / records / analysis / reconcile / import / layout ...
│   ├── composables/  # 状态与业务编排：账本、筛选、期间、导入、导出、标记、标签
│   ├── lib/          # 纯函数层：解析器（xlsx / zip / xls / csv / pdf）、银行解析、统计、预测、配对
│   ├── utils/        # 格式化与对账工具
│   ├── styles/
│   ├── App.vue
│   └── main.js
├── test/             # node:test 用例；helpers.js 负责样本路径与 skip 规则
├── samples/          # 本地真实账单样本（gitignore，只保留 README）
├── screenshots/      # README 用的演示截图（同样是假数据）
├── scripts/
│   └── build-single.mjs  # 把 dist 内联成单个离线 HTML
├── .github/workflows/ci.yml
├── jsconfig.json
├── vite.config.js
└── index.html
```

## 技术栈

Vue 3 + Vite + ECharts；PDF 用 pdf.js（worker 内联，`file://` 下也能跑）；xlsx/zip/xls 解析器手写，不引第三方表格库；测试用 Node 内置 `node:test`，无测试框架依赖。

## License

[MIT](LICENSE)