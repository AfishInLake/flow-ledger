import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// 真实账单样本不进仓库：默认读 <repo>/samples，可用 BILL_SAMPLES_DIR 指向别的目录。
// 样本缺失时相关集成用例自动 skip，见 samples/README.md。
export const SAMPLES_DIR = process.env.BILL_SAMPLES_DIR
  ? resolve(process.env.BILL_SAMPLES_DIR)
  : resolve(root, 'samples');

const sample = (name) => resolve(SAMPLES_DIR, name);

export const WECHAT_XLSX = sample('wechat.xlsx');
export const ALIPAY_CSV = sample('alipay.csv');
export const CMB_PDF = sample('cmb.pdf');
export const CCB_XLS = sample('ccb.xls');
export const CCB_PDF = sample('ccb.pdf');
export const BOC_PDF = sample('boc.pdf');

// 中行 PDF 有打开口令；不写进代码，跑真实用例时用 BOC_PDF_PASSWORD 传入
export const BOC_PDF_PASSWORD = process.env.BOC_PDF_PASSWORD || '';

export const hasSample = (file) => existsSync(file);
export const hasSamples = (...files) => files.every((file) => existsSync(file));

// 直接给 node:test 的 skip 选项：缺样本时返回原因，齐了返回 false
export const skipUnless = (...files) => {
  const missing = files.filter((file) => !existsSync(file));
  return missing.length ? `缺少样本：${missing.map((file) => basename(file)).join('、')}` : false;
};

export const loadFile = (file) => ({ name: basename(file), bytes: new Uint8Array(readFileSync(file)) });
export const round2 = (n) => Math.round(n * 100) / 100;