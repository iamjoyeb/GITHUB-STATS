const { execSync } = require('child_process');
const path = require('path');
const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const fs = require('fs');
function shot(svgFile, outPng) {
  const abs = path.resolve(svgFile);
  const dataUrl = 'data:image/svg+xml;base64,' + Buffer.from(fs.readFileSync(abs)).toString('base64');
  const html = `<!doctype html><html><body style="margin:0;background:#000">${dataUrl ? `<img id="i" src="${dataUrl}">` : ''}<script>
    const i = document.getElementById('i');
    i.onload = () => {
      const c = document.createElement('canvas');
      c.width = i.naturalWidth; c.height = i.naturalHeight;
      c.getContext('2d').drawImage(i, 0, 0);
      document.title = JSON.stringify({w: i.naturalWidth, h: i.naturalHeight, data: Array.from(c.getContext('2d').getImageData(0,0,c.width,c.height).data)});
    };
  </script></body></html>`;
  fs.writeFileSync('shot.html', html);
  const url = 'file:///' + path.resolve('shot.html').replace(/\/g, '/');
  execSync(`"${edge}" --headless --disable-gpu --no-sandbox --dump-dom --virtual-time-budget=3000 "${url}" > shot-dom.txt 2>&1`, { stdio: 'pipe' });
  const dom = fs.readFileSync('shot-dom.txt', 'utf8');
  const m = dom.match(/<title>(.*?)<\/title>/);
  if (!m) { console.error('no title for', svgFile); return; }
  const { w, h, data } = JSON.parse(m[1]);
  // write PNG manually: simple RGBA -> PNG via zlib
  const zlib = require('zlib');
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; data.slice(y * w * 4, (y + 1) * w * 4).forEach((v, j) => raw[y * (w * 4 + 1) + 1 + j] = v); }
  const idat = zlib.deflateSync(raw);
  function chunk(type, buf) { const len = Buffer.alloc(4); len.writeUInt32BE(buf.length); const t = Buffer.from(type); const crcBuf = Buffer.concat([t, buf]); let crc = 0xFFFFFFFF; for (const b of crcBuf) { crc ^= b; for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (0xEDB88320 & -(crc & 1)); } crc = (crc ^ 0xFFFFFFFF) >>> 0; const crcB = Buffer.alloc(4); crcB.writeUInt32BE(crc); return Buffer.concat([len, t, buf, crcB]); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const png = Buffer.concat([Buffer.from([0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A]), chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
  fs.writeFileSync(outPng, png);
  console.log(svgFile, '->', outPng, w + 'x' + h);
}
shot('tl.svg', 'tl.png');
shot('st.svg', 'st.png');
