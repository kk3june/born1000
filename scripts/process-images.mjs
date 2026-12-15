// images/raw/<사건ID>.(png|jpg|jpeg|webp) 원본을 카드용으로 자르고 압축해 images/events/<사건ID>.jpg 로 저장한다.
// 2:1 로 가운데를 자르고, 가로 960px, JPEG 품질 80 (macOS sips 사용).
// 실행: node scripts/process-images.mjs
import { readdir, readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

const events = JSON.parse(await readFile('data/events.json', 'utf8'));
const ids = new Set(events.map((e) => e.id));
await mkdir('images/events', { recursive: true });

const files = (await readdir('images/raw')).filter((f) => /\.(png|jpe?g|webp)$/i.test(f));
const done = [];
for (const f of files) {
  const id = f.replace(/\.[^.]+$/, '');
  if (!ids.has(id)) { console.log(`건너뜀 (모르는 사건 ID): ${f}`); continue; }
  const src = `images/raw/${f}`;
  const tmp = `images/events/${id}.tmp.png`;
  const out = `images/events/${id}.jpg`;
  const [w, h] = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', src], { encoding: 'utf8' }).match(/\d+$/gm).map(Number);
  const cropH = Math.min(h, Math.round(w / 2));
  const cropW = Math.min(w, cropH * 2);
  execFileSync('sips', ['-s', 'format', 'png', '-c', String(cropH), String(cropW), src, '--out', tmp], { stdio: 'ignore' });
  execFileSync('sips', ['-Z', '960', '-s', 'format', 'jpeg', '-s', 'formatOptions', '80', tmp, '--out', out], { stdio: 'ignore' });
  execFileSync('rm', [tmp]);
  done.push(id);
  console.log(`처리: ${src} (${w}×${h}) → ${out}`);
}
// events.json 에 카드 이미지 경로를 적는다 (images/events 에 있는 것 모두)
const has = (f) => access(f).then(() => true, () => false);
for (const e of events) {
  const file = `images/events/${e.id}.jpg`;
  if (await has(file)) e.image = file; else delete e.image;
}
await writeFile('data/events.json', `[\n${events.map((e) => `  ${JSON.stringify(e)}`).join(',\n')}\n]\n`);
const missing = events.filter((e) => !e.image).map((e) => e.id);
console.log(`\n${done.length}개 처리, 아직 없는 사건 ${missing.length}개${missing.length ? `: ${missing.join(', ')}` : ''}`);
