// Gemini 이미지 모델(나노 바나나)로 사건 카드 이미지를 만든다.
// 실행:
//   node --env-file=.env scripts/generate-images.mjs --list            # 쓸 수 있는 이미지 모델 확인
//   node --env-file=.env scripts/generate-images.mjs                   # 아직 없는 이미지만 생성
//   node --env-file=.env scripts/generate-images.mjs --only war,imf    # 지정한 사건만 (다시) 생성
// .env: GEMINI_API_KEY=..., (선택) GEMINI_IMAGE_MODEL=gemini-2.5-flash-image
// 결과: images/events/<사건ID>.jpg (960×480, 2:1). 자르기·압축은 macOS sips 를 쓴다.
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

const key = process.env.GEMINI_API_KEY;
if (!key) throw new Error('.env 에 GEMINI_API_KEY 가 없습니다');
const model = process.env.GEMINI_IMAGE_MODEL || 'gemini-2.5-flash-image';
const API = 'https://generativelanguage.googleapis.com/v1beta';
const args = process.argv.slice(2);

if (args.includes('--list')) {
  const res = await fetch(`${API}/models?pageSize=200`, { headers: { 'x-goog-api-key': key } });
  const { models = [], error } = await res.json();
  if (error) throw new Error(error.message);
  for (const m of models.filter((x) => /image/i.test(x.name))) console.log(m.name.replace('models/', ''), '|', m.displayName);
  process.exit(0);
}

const prompts = JSON.parse(await readFile('data/image-prompts.json', 'utf8'));
const events = JSON.parse(await readFile('data/events.json', 'utf8'));
const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null;
const eraOf = (year) => `${Math.floor(year / 10) * 10}s`;
const exists = (f) => access(f).then(() => true, () => false);

await mkdir('images/events', { recursive: true });

async function generate(text) {
  const body = (withRatio) => JSON.stringify({
    contents: [{ parts: [{ text }] }],
    generationConfig: { responseModalities: ['IMAGE'], ...(withRatio ? { imageConfig: { aspectRatio: '16:9' } } : {}) },
  });
  let res = await fetch(`${API}/models/${model}:generateContent`, {
    method: 'POST', headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' }, body: body(true),
  });
  let json = await res.json();
  if (json.error && /imageConfig|aspect/i.test(json.error.message)) { // 비율 지정을 지원하지 않는 모델
    res = await fetch(`${API}/models/${model}:generateContent`, {
      method: 'POST', headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' }, body: body(false),
    });
    json = await res.json();
  }
  if (json.error) throw new Error(json.error.message);
  const part = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData);
  if (!part) throw new Error(`이미지가 없습니다: ${JSON.stringify(json.candidates?.[0]?.finishReason ?? json.promptFeedback ?? json).slice(0, 200)}`);
  return Buffer.from(part.inlineData.data, 'base64');
}

for (const e of events) {
  const scene = prompts.events[e.id];
  const out = `images/events/${e.id}.jpg`;
  if (!scene) { console.log(`건너뜀 (프롬프트 없음): ${e.id}`); continue; }
  if (only ? !only.includes(e.id) : await exists(out)) continue;
  const text = `${scene} ${prompts.eras[eraOf(e.year)] ?? ''} ${prompts.common}`;
  try {
    const raw = `images/events/${e.id}.raw`;
    await writeFile(raw, await generate(text));
    // 2:1 로 가운데를 자르고 가로 960px, JPEG 품질 80
    const [w, h] = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', raw], { encoding: 'utf8' })
      .match(/\d+$/gm).map(Number);
    const cropH = Math.min(h, Math.round(w / 2));
    const cropW = Math.min(w, cropH * 2);
    execFileSync('sips', ['-c', String(cropH), String(cropW), raw, '--out', raw], { stdio: 'ignore' });
    execFileSync('sips', ['-Z', '960', '-s', 'format', 'jpeg', '-s', 'formatOptions', '80', raw, '--out', out], { stdio: 'ignore' });
    execFileSync('rm', [raw]);
    console.log(`생성: ${out}`);
  } catch (err) {
    console.log(`실패: ${e.id} - ${err.message}`);
  }
}
