const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

function shot(svgFile, outPng) {
  const abs = path.resolve(svgFile);
  const dataUrl = 'data:image/svg+xml;base64,' + Buffer.from(fs.readFileSync(abs)).toString('base64');
  const html = `<!doctype html><html><body style="margin:0;background:#000"><img id="i" src="${dataUrl}"><script>
    const i = document.getElementById('i');
    i.onload = () => {
      const c = document.createElement('canvas');
      c.width = i.naturalWidth; c.height = i.naturalHeight;
      c.getContext('2d').drawImage(i, 0, 0);
      document.title = JSON.stringify({w: i.naturalWidth, h: i.naturalHeight, png: c.toDataURL('image/png')});
    };
  </script></body></html>`;
  fs.writeFileSync('shot.html', html);
  const url = 'file:///' + path.resolve('shot.html').replace(/\\/g, '/');
  execSync(`"${edge}" --headless --disable-gpu --no-sandbox --dump-dom --virtual-time-budget=4000 "${url}" > shot-dom.txt 2>&1`, { stdio: 'pipe' });
  const dom = fs.readFileSync('shot-dom.txt', 'utf8');
  const m = dom.match(/<title>(.*?)<\/title>/);
  if (!m) { console.error('no title captured for', svgFile); return; }
  const parsed = JSON.parse(m[1]);
  const b64 = parsed.png.split(',')[1];
  fs.writeFileSync(outPng, Buffer.from(b64, 'base64'));
  console.log(svgFile, '->', outPng, parsed.w + 'x' + parsed.h);
}
shot(process.argv[2] || 'tl.svg', process.argv[3] || 'tl.png');
shot(process.argv[4] || 'st.svg', process.argv[5] || 'st.png');
