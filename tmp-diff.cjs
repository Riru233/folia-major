// 临时脚本：比较 glow=0 / glow=1 两张截图，确认光晕真的画出来了（以及画在哪）。
const fs = require('fs');
const { PNG } = require('pngjs');

const load = (p) => PNG.sync.read(fs.readFileSync(p));
const a = load('C:/Users/11251/AppData/Local/Temp/liuli-glow-0.png');
const b = load('C:/Users/11251/AppData/Local/Temp/liuli-glow-1.png');

let diff = 0;
let maxDiff = 0;
let maxAt = null;
let minX = Infinity, minY = Infinity, maxX = -1, maxY = -1;
for (let y = 0; y < a.height; y += 1) {
    for (let x = 0; x < a.width; x += 1) {
        const i = (y * a.width + x) * 4;
        const d = Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]);
        if (d > 6) {
            diff += 1;
            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
        }
        if (d > maxDiff) { maxDiff = d; maxAt = [x, y]; }
    }
}
console.log('changed pixels:', diff, 'max delta:', maxDiff, 'at', maxAt);
console.log('bbox:', minX, minY, maxX, maxY);
