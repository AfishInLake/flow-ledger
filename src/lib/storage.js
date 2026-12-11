// 本机存档：把解析后的账单存进浏览器，下次打开直接接着看。
// 用 JSON 字符串做载体，IndexedDB 和 localStorage 两条路都能走：
// 单文件 HTML 用 file:// 打开时，部分浏览器不允许 IndexedDB，此时自动退回 localStorage。
export const SNAPSHOT_VERSION = 1;
const DB_NAME = 'flow-ledger';
const STORE = 'snapshots';
const KEY = 'current';
const LS_KEY = 'flow-ledger:snapshot';
const MAX_CHARS = 4 * 1000 * 1000;

export function serializeSnapshot(groups, now = new Date()) {
  const payload = {
    v: SNAPSHOT_VERSION,
    savedAt: now.toISOString(),
    groups: groups.map((group) => ({
      fileName: group.fileName,
      kind: group.kind,
      meta: group.meta,
      records: group.records.map((rec) => ({
        ...rec,
        time: rec.time.toISOString(),
      })),
    })),
  };
  return JSON.stringify(payload);
}

export function deserializeSnapshot(text) {
  if (!text || typeof text !== 'string') return null;
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!data || data.v !== SNAPSHOT_VERSION || !Array.isArray(data.groups)) return null;

  const groups = [];
  for (const group of data.groups) {
    if (!group || typeof group.fileName !== 'string' || !Array.isArray(group.records)) return null;
    const records = [];
    for (const rec of group.records) {
      if (!rec || typeof rec.amount !== 'number' || typeof rec.time !== 'string') return null;
      records.push({ ...rec, time: new Date(rec.time) });
    }
    groups.push({ ...group, records });
  }
  return groups.length ? { groups, savedAt: data.savedAt || '' } : null;
}

function idbOpen() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('no-idb'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('idb-open-failed'));
  });
}

async function idbRun(mode, run) {
  const db = await idbOpen();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = run(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req ? req.result : undefined);
    tx.onerror = () => reject(tx.error || new Error('idb-tx-failed'));
    tx.onabort = () => reject(tx.error || new Error('idb-tx-aborted'));
  });
}

function localGet() {
  try {
    return localStorage.getItem(LS_KEY);
  } catch {
    return null;
  }
}

function localSet(text) {
  try {
    localStorage.setItem(LS_KEY, text);
    return true;
  } catch {
    return false;
  }
}

function localClear() {
  try {
    localStorage.removeItem(LS_KEY);
  } catch {
    /* 无痕模式等情况下忽略 */
  }
}

export async function loadSnapshot() {
  try {
    const text = await idbRun('readonly', (store) => store.get(KEY));
    const parsed = deserializeSnapshot(text);
    if (parsed) return parsed;
  } catch {
    /* 走 localStorage */
  }
  return deserializeSnapshot(localGet());
}

export async function saveSnapshot(groups) {
  let text;
  try {
    text = serializeSnapshot(groups);
  } catch {
    return { ok: false, reason: 'serialize' };
  }
  if (text.length > MAX_CHARS) return { ok: false, reason: 'too-large' };

  try {
    await idbRun('readwrite', (store) => store.put(text, KEY));
    return { ok: true, backend: 'idb' };
  } catch {
    /* 走 localStorage */
  }
  if (localSet(text)) return { ok: true, backend: 'local' };
  return { ok: false, reason: 'blocked' };
}

export async function clearSnapshot() {
  try {
    await idbRun('readwrite', (store) => store.delete(KEY));
  } catch {
    /* 走 localStorage */
  }
  localClear();
}