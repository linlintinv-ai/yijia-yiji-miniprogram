// 在 Node 里模拟小程序的本地缓存、文件系统和图片接口，用来测数据层
const nfs = require('fs');
const path = require('path');

function makeWx(root) {
  nfs.mkdirSync(root, { recursive: true });
  const storage = {};
  const toBuf = d => (typeof d === 'string' ? d : Buffer.from(d instanceof ArrayBuffer ? new Uint8Array(d) : d));
  const ab = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  const fsm = {
    accessSync: p => { if (!nfs.existsSync(p)) throw new Error('no such file'); },
    mkdirSync: (p, r) => nfs.mkdirSync(p, { recursive: !!r }),
    readdirSync: p => nfs.readdirSync(p),
    statSync: p => ({ size: nfs.statSync(p).size }),
    unlinkSync: p => nfs.unlinkSync(p),
    writeFileSync: (p, d, enc) => nfs.writeFileSync(p, typeof d === 'string' ? Buffer.from(d, enc || 'utf8') : toBuf(d)),
    appendFileSync: (p, d) => nfs.appendFileSync(p, toBuf(d)),
    readFileSync: (p, enc) => (enc ? nfs.readFileSync(p).toString(enc) : ab(nfs.readFileSync(p))),
    saveFile: ({ tempFilePath, filePath, success, fail }) => { try { nfs.copyFileSync(tempFilePath, filePath); success && success({ savedFilePath: filePath }); } catch (e) { fail && fail(e); } },
    copyFile: ({ srcPath, destPath, success, fail }) => { try { nfs.copyFileSync(srcPath, destPath); success && success(); } catch (e) { fail && fail(e); } },
    getFileInfo: ({ filePath, success, fail }) => { try { success({ size: nfs.statSync(filePath).size }); } catch (e) { fail && fail(e); } }
  };
  let tmpN = 0;
  const wx = {
    env: { USER_DATA_PATH: path.join(root, 'usr') },
    _storage: storage,
    getStorageSync: k => (k in storage ? JSON.parse(storage[k]) : ''),
    setStorageSync: (k, v) => { storage[k] = JSON.stringify(v); },
    removeStorageSync: k => { delete storage[k]; },
    getStorageInfoSync: () => ({ currentSize: Math.ceil(Object.values(storage).join('').length / 1024) }),
    getFileSystemManager: () => fsm,
    getImageInfo: ({ src, success }) => success({ width: 4032, height: 3024 }),
    // 假装压缩：输出 = 原文件按「宽度 × 质量」比例截短
    compressImage: ({ src, quality, compressedWidth, success }) => {
      const b = nfs.readFileSync(src);
      const ratio = (compressedWidth ? Math.pow(compressedWidth / 4032, 2) : 1) * (quality / 100) * 0.5;
      const out = path.join(root, 'tmp_' + (tmpN++) + '.jpg');
      nfs.writeFileSync(out, b.subarray(0, Math.max(10, Math.floor(b.length * ratio))));
      success({ tempFilePath: out });
    }
  };
  nfs.mkdirSync(wx.env.USER_DATA_PATH, { recursive: true });
  return wx;
}
module.exports = { makeWx };
