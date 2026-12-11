const SIG_EOCD = 0x06054b50;
const SIG_CEN = 0x02014b50;
const SIG_LOC = 0x04034b50;

export async function readZip(buffer) {
  const view = new DataView(buffer);
  const u8 = new Uint8Array(buffer);
  let eocd = -1;
  const min = Math.max(0, buffer.byteLength - 22 - 65535);
  for (let i = buffer.byteLength - 22; i >= min; i--) {
    if (view.getUint32(i, true) === SIG_EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('不是有效的 xlsx/zip 文件');
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const files = new Map();
  for (let n = 0; n < count; n++) {
    if (view.getUint32(offset, true) !== SIG_CEN) throw new Error('ZIP 中央目录损坏');
    const flags = view.getUint16(offset + 8, true);
    // bit 0 表示整份压缩包加密，密码没法在这里问，先让用户自己解压
    if (flags & 0x1) throw new Error('压缩包有密码，请先解压出里面的 PDF 再导入');
    const method = view.getUint16(offset + 10, true);
    const compSize = view.getUint32(offset + 20, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = new TextDecoder('utf-8').decode(u8.subarray(offset + 46, offset + 46 + nameLen));
    files.set(name, await readEntry(u8, view, localOffset, compSize, method));
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

async function readEntry(u8, view, localOffset, compSize, method) {
  if (view.getUint32(localOffset, true) !== SIG_LOC) throw new Error('ZIP 本地文件头损坏');
  const nameLen = view.getUint16(localOffset + 26, true);
  const extraLen = view.getUint16(localOffset + 28, true);
  const start = localOffset + 30 + nameLen + extraLen;
  const data = u8.subarray(start, start + compSize);
  if (method === 0) return data;
  if (method === 8) {
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  throw new Error(`不支持的 ZIP 压缩方式：${method}`);
}