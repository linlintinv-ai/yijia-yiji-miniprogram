// 一家医记 · 极简 ZIP 读写（只存储、不压缩：照片本身已是 JPEG，再压缩几乎没有收益）
// 写：边写边追加到文件，内存里每次只放一张照片。
// 读：读入整个备份包（单包约 20MB 以内），按中央目录取出每个文件。

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(u8) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function utf8Encode(str) {
  const out = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c >= 0xD800 && c <= 0xDBFF && i + 1 < str.length) {
      const d = str.charCodeAt(i + 1);
      if (d >= 0xDC00 && d <= 0xDFFF) { c = 0x10000 + ((c - 0xD800) << 10) + (d - 0xDC00); i++; }
    }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xC0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xF0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return new Uint8Array(out);
}

function utf8Decode(u8) {
  let s = '', i = 0;
  while (i < u8.length) {
    const a = u8[i++];
    let c;
    if (a < 0x80) c = a;
    else if (a < 0xE0) c = ((a & 31) << 6) | (u8[i++] & 63);
    else if (a < 0xF0) c = ((a & 15) << 12) | ((u8[i++] & 63) << 6) | (u8[i++] & 63);
    else c = ((a & 7) << 18) | ((u8[i++] & 63) << 12) | ((u8[i++] & 63) << 6) | (u8[i++] & 63);
    if (c > 0xFFFF) { c -= 0x10000; s += String.fromCharCode(0xD800 + (c >> 10), 0xDC00 + (c & 1023)); }
    else s += String.fromCharCode(c);
  }
  return s;
}

function dosTime(d) {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time, date };
}

// fs: wx.getFileSystemManager()；entries: [{ name, data: Uint8Array } | { name, path }]
function writeZip(fs, destPath, entries) {
  const now = dosTime(new Date());
  const central = [];
  let offset = 0;
  fs.writeFileSync(destPath, new ArrayBuffer(0));
  entries.forEach(e => {
    const data = e.data || new Uint8Array(fs.readFileSync(e.path));
    const name = utf8Encode(e.name);
    const crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true);
    h.setUint16(4, 20, true);
    h.setUint16(6, 0x0800, true); // 文件名 UTF-8
    h.setUint16(8, 0, true);      // 不压缩
    h.setUint16(10, now.time, true);
    h.setUint16(12, now.date, true);
    h.setUint32(14, crc, true);
    h.setUint32(18, data.length, true);
    h.setUint32(22, data.length, true);
    h.setUint16(26, name.length, true);
    h.setUint16(28, 0, true);
    fs.appendFileSync(destPath, h.buffer);
    fs.appendFileSync(destPath, name.slice().buffer);
    fs.appendFileSync(destPath, data.byteOffset === 0 && data.byteLength === data.buffer.byteLength ? data.buffer : data.slice().buffer);
    central.push({ name, crc, size: data.length, offset });
    offset += 30 + name.length + data.length;
  });
  let cdSize = 0;
  central.forEach(c => {
    const h = new DataView(new ArrayBuffer(46));
    h.setUint32(0, 0x02014b50, true);
    h.setUint16(4, 20, true);
    h.setUint16(6, 20, true);
    h.setUint16(8, 0x0800, true);
    h.setUint16(10, 0, true);
    h.setUint16(12, now.time, true);
    h.setUint16(14, now.date, true);
    h.setUint32(16, c.crc, true);
    h.setUint32(20, c.size, true);
    h.setUint32(24, c.size, true);
    h.setUint16(28, c.name.length, true);
    h.setUint32(42, c.offset, true);
    fs.appendFileSync(destPath, h.buffer);
    fs.appendFileSync(destPath, c.name.slice().buffer);
    cdSize += 46 + c.name.length;
  });
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, central.length, true);
  end.setUint16(10, central.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  fs.appendFileSync(destPath, end.buffer);
  return offset + cdSize + 22;
}

// 返回 { 文件名: Uint8Array }；只认本程序写出的「不压缩」包
function readZip(buffer) {
  const u8 = new Uint8Array(buffer);
  const dv = new DataView(buffer);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 22 - 65535); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('备份包不完整，请重新导出');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = {};
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('备份包已损坏');
    const method = dv.getUint16(p + 10, true);
    const crc = dv.getUint32(p + 16, true);
    const size = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = utf8Decode(u8.subarray(p + 46, p + 46 + nameLen));
    if (method !== 0) throw new Error('这个压缩包不是骆熠医记导出的备份');
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    const data = u8.subarray(start, start + size);
    if (crc32(data) !== crc) throw new Error('备份包里的「' + name + '」已损坏');
    files[name] = data;
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

module.exports = { writeZip, readZip, crc32, utf8Encode, utf8Decode };
