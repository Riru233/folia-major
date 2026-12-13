import { chromium } from 'playwright';
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 900, height: 600 } });
await p.setContent(`
<div id="shell" style="zoom: 1.5">
  <div id="host" style="position:absolute; left:100px; top:80px; font: 40px/1.2 sans-serif; transform: rotate(12deg) scale(1.2); width:120px; height:60px">AB</div>
</div>`);
const out = await p.evaluate(() => {
  const el = document.getElementById('host');
  const r = el.getBoundingClientRect();
  const q = el.getBoxQuads({ box: 'border' })[0];
  return {
    rect: { x: r.x, y: r.y, w: r.width, h: r.height },
    quad: { p1: [q.p1.x, q.p1.y], p2: [q.p2.x, q.p2.y], p3: [q.p3.x, q.p3.y], p4: [q.p4.x, q.p4.y] },
    offset: [el.offsetWidth, el.offsetHeight],
    zoom: getComputedStyle(document.getElementById('shell')).zoom,
  };
});
console.log(JSON.stringify(out, null, 1));
await b.close();
