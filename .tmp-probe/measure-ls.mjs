import { chromium } from 'playwright';
const b = await chromium.launch();
const p = await b.newPage();
await p.setContent(`<div id="host" style="font: 40px/1.2 sans-serif; letter-spacing: 8px; display:inline-block; position:absolute; top:100px; left:100px">AB</div>`);
const out = await p.evaluate(() => {
  const host = document.getElementById('host');
  const t = host.firstChild;
  const r = (i) => { const rg = document.createRange(); rg.setStart(t, i); rg.setEnd(t, i+1); const b = rg.getBoundingClientRect(); return {left:b.left, width:b.width, top:b.top, height:b.height}; };
  const A = r(0), B = r(1);
  const box = host.getBoundingClientRect();
  return { box: {left: box.left, width: box.width}, A, B, offsetWidth: host.offsetWidth };
});
console.log(JSON.stringify(out, null, 2));
await b.close();
