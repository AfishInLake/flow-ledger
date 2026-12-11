// .xls（Excel 97-2003 / BIFF8）只读解析：OLE2 复合文档 → Workbook 流 → 单元格矩阵。
// 银行流水导出只会用到字符串/数字单元格，这里不实现公式、样式和日期格式。

const OLE_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const FREE = 0xfffffffa;

const utf16 = new TextDecoder('utf-16le');
const latin1 = new TextDecoder('latin1');

export function isXls(bytes) {
  return bytes.length > 8 && OLE_SIGNATURE.every((value, index) => bytes[index] === value);
}

const concat = (parts) => {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
};

// 目录项名是 UTF-16LE，末尾带 \0
function entryName(bytes, nameLen) {
  const end = Math.max(0, Math.min(nameLen, 64) - 2);
  return utf16.decode(bytes.subarray(0, end));
}

// 取 OLE2 里的 Workbook 流；大流走 FAT，小于 miniCutoff 的走 miniFAT
function workbookStream(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sectorSize = 1 << view.getUint16(30, true);
  const miniSize = 1 << view.getUint16(32, true);
  const dirStart = view.getUint32(48, true);
  const miniCutoff = view.getUint32(56, true);
  const miniFATStart = view.getUint32(60, true);
  const difatStart = view.getUint32(68, true);
  const numDIFAT = view.getUint32(72, true);

  // 头部固定 512 字节；v4 的扇区从 4096 开始，同样满足 (sector + 1) * sectorSize
  const sectorAt = (sector) => {
    const start = (sector + 1) * sectorSize;
    return bytes.subarray(start, start + sectorSize);
  };
  const viewOf = (chunk) => new DataView(chunk.buffer, chunk.byteOffset, chunk.byteLength);

  // DIFAT：头部 109 项，不够时再顺着 DIFAT 扇区链找
  const fatSectors = [];
  for (let i = 0; i < 109; i++) {
    const sector = view.getUint32(76 + i * 4, true);
    if (sector < FREE) fatSectors.push(sector);
  }
  let difat = difatStart;
  for (let n = 0; n < numDIFAT && difat < FREE; n++) {
    const data = viewOf(sectorAt(difat));
    const per = sectorSize / 4 - 1;
    for (let i = 0; i < per; i++) {
      const sector = data.getUint32(i * 4, true);
      if (sector < FREE) fatSectors.push(sector);
    }
    difat = data.getUint32(per * 4, true);
  }

  const fat = [];
  for (const sector of fatSectors) {
    const data = viewOf(sectorAt(sector));
    for (let i = 0; i < sectorSize / 4; i++) fat.push(data.getUint32(i * 4, true));
  }

  const chainOf = (start) => {
    const list = [];
    const seen = new Set();
    for (let sector = start; sector < FREE && !seen.has(sector); sector = fat[sector]) {
      seen.add(sector);
      list.push(sector);
    }
    return list;
  };

  const directory = concat(chainOf(dirStart).map(sectorAt));
  const entries = [];
  for (let offset = 0; offset + 128 <= directory.length; offset += 128) {
    const entry = directory.subarray(offset, offset + 128);
    const type = entry[66];
    if (!type) continue;
    const data = viewOf(entry);
    entries.push({
      name: entryName(entry, data.getUint16(64, true)),
      type,
      start: data.getUint32(116, true),
      size: data.getUint32(120, true),
    });
  }

  const target = entries.find((item) => item.type === 2 && (item.name === 'Workbook' || item.name === 'Book'));
  if (!target) throw new Error('这个 .xls 里没有 Workbook 数据');
  const root = entries.find((item) => item.type === 5);

  if (target.size >= miniCutoff || !root) {
    return concat(chainOf(target.start).map(sectorAt)).subarray(0, target.size);
  }

  const miniStream = concat(chainOf(root.start).map(sectorAt)).subarray(0, root.size);
  const miniFAT = [];
  const miniFATBytes = concat(chainOf(miniFATStart).map(sectorAt));
  const miniView = viewOf(miniFATBytes);
  for (let i = 0; i + 4 <= miniFATBytes.length; i += 4) miniFAT.push(miniView.getUint32(i, true));

  const parts = [];
  const seen = new Set();
  for (let sector = target.start; sector < FREE && !seen.has(sector); sector = miniFAT[sector]) {
    seen.add(sector);
    parts.push(miniStream.subarray(sector * miniSize, (sector + 1) * miniSize));
  }
  return concat(parts).subarray(0, target.size);
}

// SST 的字符串可能横跨 CONTINUE 记录：跨块时块首会多一个编码标志字节
class BlockReader {
  constructor(blocks) {
    this.blocks = blocks;
    this.bi = 0;
    this.off = 0;
  }

  get eof() {
    return this.bi >= this.blocks.length;
  }

  ensure() {
    while (!this.eof && this.off >= this.blocks[this.bi].length) {
      this.bi++;
      this.off = 0;
    }
  }

  u8() {
    this.ensure();
    return this.eof ? 0 : this.blocks[this.bi][this.off++];
  }

  u16() {
    return this.u8() | (this.u8() << 8);
  }

  u32() {
    return (this.u16() | (this.u16() << 16)) >>> 0;
  }

  skip(count) {
    let left = count;
    while (left > 0) {
      this.ensure();
      if (this.eof) return;
      const take = Math.min(left, this.blocks[this.bi].length - this.off);
      this.off += take;
      left -= take;
    }
  }
}

function readUnicodeString(reader) {
  const cch = reader.u16();
  const flags = reader.u8();
  const hasExt = flags & 0x04;
  const hasRich = flags & 0x08;
  const cRun = hasRich ? reader.u16() : 0;
  const cbExt = hasExt ? reader.u32() : 0;

  let high = flags & 0x01;
  let text = '';
  let remaining = cch;
  while (remaining > 0) {
    if (reader.off >= reader.blocks[reader.bi].length) {
      reader.bi++;
      reader.off = 0;
      if (reader.eof) break;
      high = reader.blocks[reader.bi][reader.off++] & 0x01;
    }
    const block = reader.blocks[reader.bi];
    const unit = high ? 2 : 1;
    const take = Math.min(remaining, Math.floor((block.length - reader.off) / unit));
    if (take > 0) {
      const slice = block.subarray(reader.off, reader.off + take * unit);
      text += unit === 2 ? utf16.decode(slice) : latin1.decode(slice);
      reader.off += take * unit;
      remaining -= take;
    } else if (reader.bi + 1 < reader.blocks.length) {
      reader.bi++;
      reader.off = 0;
      high = reader.blocks[reader.bi][reader.off++] & 0x01;
    } else {
      break;
    }
  }
  // 富文本格式和扩展数据不关心，直接跳过（跨块时不带编码标志）
  reader.skip(cRun * 4 + cbExt);
  return text;
}

function parseSst(blocks) {
  const reader = new BlockReader(blocks);
  reader.u32(); // 引用总数
  const unique = reader.u32();
  const out = [];
  for (let i = 0; i < unique && !reader.eof; i++) out.push(readUnicodeString(reader));
  return out;
}

// RK 编码：bit0 除以 100，bit1 为 30 位整数，否则是 double 的高 32 位
function decodeRk(rk) {
  let value;
  if (rk & 0x02) {
    value = rk >> 2;
  } else {
    const buffer = new ArrayBuffer(8);
    const view = new DataView(buffer);
    view.setUint32(0, 0, true);
    view.setUint32(4, rk & 0xfffffffc, true);
    value = view.getFloat64(0, true);
  }
  return rk & 0x01 ? value / 100 : value;
}

function readBoundsheet(data) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const offset = view.getUint32(0, true);
  const cch = data[6];
  const flags = data[7];
  const raw = data.subarray(8, 8 + cch * (flags & 0x01 ? 2 : 1));
  return { offset, name: flags & 0x01 ? utf16.decode(raw) : latin1.decode(raw) };
}

function readSheet(stream, startOffset, sst) {
  const view = new DataView(stream.buffer, stream.byteOffset, stream.byteLength);
  const cells = new Map();
  let pending = null;
  const put = (row, col, value) => {
    if (!cells.has(row)) cells.set(row, new Map());
    cells.get(row).set(col, value);
  };

  let pos = startOffset;
  while (pos + 4 <= stream.length) {
    const type = view.getUint16(pos, true);
    const len = view.getUint16(pos + 2, true);
    const data = stream.subarray(pos + 4, pos + 4 + len);
    pos += 4 + len;
    if (type === 0x000a) break; // EOF
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);

    if (type === 0x00fd) {
      put(dv.getUint16(0, true), dv.getUint16(2, true), sst[dv.getUint32(6, true)] ?? '');
    } else if (type === 0x0203) {
      put(dv.getUint16(0, true), dv.getUint16(2, true), dv.getFloat64(6, true));
    } else if (type === 0x027e) {
      put(dv.getUint16(0, true), dv.getUint16(2, true), decodeRk(dv.getUint32(6, true)));
    } else if (type === 0x00bd) {
      const row = dv.getUint16(0, true);
      let col = dv.getUint16(2, true);
      for (let i = 4; i + 6 <= len - 2; i += 6) put(row, col++, decodeRk(dv.getUint32(i + 2, true)));
    } else if (type === 0x0204) {
      const cch = dv.getUint16(6, true);
      const flags = data[8];
      const raw = data.subarray(9, 9 + cch * (flags & 0x01 ? 2 : 1));
      put(dv.getUint16(0, true), dv.getUint16(2, true), flags & 0x01 ? utf16.decode(raw) : latin1.decode(raw));
    } else if (type === 0x0006) {
      const row = dv.getUint16(0, true);
      const col = dv.getUint16(2, true);
      if (dv.getUint16(6, true) === 0xffff) {
        const kind = data[8];
        if (kind === 0) pending = { row, col };
        else if (kind === 1) put(row, col, data[9] !== 0);
      } else {
        put(row, col, dv.getFloat64(6, true));
      }
    } else if (type === 0x0207 && pending) {
      const cch = dv.getUint16(0, true);
      const flags = data[2];
      const raw = data.subarray(3, 3 + cch * (flags & 0x01 ? 2 : 1));
      put(pending.row, pending.col, flags & 0x01 ? utf16.decode(raw) : latin1.decode(raw));
      pending = null;
    }
  }

  let maxRow = -1;
  let maxCol = -1;
  for (const [row, cols] of cells) {
    maxRow = Math.max(maxRow, row);
    for (const col of cols.keys()) maxCol = Math.max(maxCol, col);
  }
  const rows = [];
  for (let row = 0; row <= maxRow; row++) {
    const line = new Array(maxCol + 1).fill('');
    const cols = cells.get(row);
    if (cols) for (const [col, value] of cols) line[col] = value;
    rows.push(line);
  }
  return rows;
}

// globals 段：收集 BOUNDSHEET 偏移和共享字符串表（SST 可能紧跟多段 CONTINUE）
export function parseWorkbookStream(stream) {
  const view = new DataView(stream.buffer, stream.byteOffset, stream.byteLength);
  const sheets = [];
  let sst = [];

  let pos = 0;
  while (pos + 4 <= stream.length) {
    const type = view.getUint16(pos, true);
    const len = view.getUint16(pos + 2, true);
    if (pos + 4 + len > stream.length) break;
    const data = stream.subarray(pos + 4, pos + 4 + len);
    pos += 4 + len;
    if (type === 0x0085) {
      sheets.push(readBoundsheet(data));
    } else if (type === 0x00fc) {
      const blocks = [data];
      while (pos + 4 <= stream.length && view.getUint16(pos, true) === 0x003c) {
        const clen = view.getUint16(pos + 2, true);
        blocks.push(stream.subarray(pos + 4, pos + 4 + clen));
        pos += 4 + clen;
      }
      sst = parseSst(blocks);
    } else if (type === 0x000a) {
      break;
    }
  }

  // 银行明细只有一张表；多表时取第一张有内容的
  for (const sheet of sheets) {
    const rows = readSheet(stream, sheet.offset, sst);
    if (rows.length) return rows;
  }
  return [];
}

export function readXls(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (!isXls(bytes)) throw new Error('不是有效的 .xls 文件');
  return parseWorkbookStream(workbookStream(bytes));
}