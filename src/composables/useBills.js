import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { parseFile } from '../lib/detect.js';
import { normalizeTable, mergeRecords } from '../lib/normalize.js';
import { clearSnapshot, loadSnapshot, saveSnapshot } from '../lib/storage.js';

export function useBills() {
  const groups = shallowRef([]);
  const errors = ref([]);
  const busy = ref(false);
  const progress = ref('');
  const restored = ref(false);
  const savedAt = ref('');
  const storageState = ref('idle'); // idle | saved | blocked
  // 本机存档读完之前不能断定「真的没有账单」，App 用它决定要不要纠正旧 hash
  const hydrated = ref(false);

  const merged = computed(() => mergeRecords(groups.value));
  const records = computed(() => merged.value.records);
  const duplicates = computed(() => merged.value.duplicates);

  let saveTimer = null;

  onMounted(async () => {
    const snap = await loadSnapshot();
    if (snap) {
      groups.value = snap.groups;
      restored.value = true;
      savedAt.value = snap.savedAt;
    }
    hydrated.value = true;
  });

  onBeforeUnmount(() => clearTimeout(saveTimer));

  watch(groups, () => {
    if (!hydrated.value) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(persist, 400);
  });

  async function persist() {
    if (!groups.value.length) {
      await clearSnapshot();
      savedAt.value = '';
      storageState.value = 'idle';
      return;
    }
    const result = await saveSnapshot(groups.value);
    if (result.ok) {
      storageState.value = 'saved';
      savedAt.value = new Date().toISOString();
    } else {
      storageState.value = 'blocked';
    }
  }

  const pendingPassword = ref(null); // 等口令的加密 PDF：{ file, buffer }
  const passwordError = ref('');
  const passwordTrying = ref(false);
  // 导入队列；遇到加密 PDF 时暂停在这里，等用户输完口令再继续
  let queue = null;

  async function addFiles(fileList) {
    const incoming = Array.from(fileList || []);
    if (!incoming.length) return;

    busy.value = true;
    queue = { items: incoming, index: 0, groups: [...groups.value], errors: [] };
    await drain();
  }

  function pushParsed(target, file, parsed) {
    if (parsed.records) {
      target.groups.push({
        fileName: file.name,
        kind: parsed.kind,
        records: parsed.records,
        meta: parsed.meta,
      });
    } else {
      target.groups.push({
        fileName: file.name,
        kind: parsed.kind,
        ...normalizeTable(parsed.kind, parsed.table),
      });
    }
  }

  async function drain() {
    while (queue && queue.index < queue.items.length) {
      const file = queue.items[queue.index];
      progress.value = `正在读取 ${queue.index + 1}/${queue.items.length}：${file.name}`;
      if (!/\.(xlsx|xls|csv|pdf|zip)$/i.test(file.name)) {
        queue.errors.push(
          `${file.name}：支持微信 .xlsx、支付宝 .csv、招商银行 / 建设银行 / 中国银行流水 .pdf / .xls / .zip`,
        );
        queue.index++;
        continue;
      }
      let buffer;
      try {
        buffer = await file.arrayBuffer();
        const parsed = await parseFile(file.name, buffer);
        pushParsed(queue, file, parsed);
      } catch (err) {
        if (err && err.name === 'PasswordException') {
          pendingPassword.value = { file, buffer };
          passwordError.value = '';
          progress.value = '';
          return;
        }
        queue.errors.push(`${file.name}：${err.message || '解析失败'}`);
      }
      queue.index++;
    }
    finishImport();
  }

  function finishImport() {
    if (!queue) return;
    groups.value = queue.groups;
    errors.value = queue.errors;
    progress.value = '';
    busy.value = false;
    restored.value = false;
    queue = null;
  }

  async function submitPassword(password) {
    if (!pendingPassword.value || !queue) return;
    const { file, buffer } = pendingPassword.value;
    passwordTrying.value = true;
    try {
      const parsed = await parseFile(file.name, buffer, { password });
      pushParsed(queue, file, parsed);
      pendingPassword.value = null;
      passwordError.value = '';
      passwordTrying.value = false;
      queue.index++;
      await drain();
    } catch (err) {
      passwordTrying.value = false;
      if (err && err.name === 'PasswordException') {
        passwordError.value = '口令不对，再试一次';
        return;
      }
      queue.errors.push(`${file.name}：${err.message || '解析失败'}`);
      pendingPassword.value = null;
      passwordError.value = '';
      queue.index++;
      await drain();
    }
  }

  function cancelPassword() {
    if (!pendingPassword.value || !queue) return;
    queue.errors.push(`${pendingPassword.value.file.name}：已跳过（这个 PDF 需要打开口令）`);
    pendingPassword.value = null;
    passwordError.value = '';
    queue.index++;
    drain();
  }

  function removeGroup(index) {
    groups.value = groups.value.filter((_, i) => i !== index);
  }

  async function clearAll() {
    groups.value = [];
    errors.value = [];
    restored.value = false;
    pendingPassword.value = null;
    passwordError.value = '';
    passwordTrying.value = false;
    queue = null;
    busy.value = false;
    progress.value = '';
    await clearSnapshot();
    savedAt.value = '';
    storageState.value = 'idle';
  }

  function reset() {
    groups.value = [];
    errors.value = [];
    busy.value = false;
    progress.value = '';
    pendingPassword.value = null;
    passwordError.value = '';
    passwordTrying.value = false;
    queue = null;
  }

  return {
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
    reset,
  };
}