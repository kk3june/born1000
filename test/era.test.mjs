import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { illustration, ILLUSTRATED, KIND_NAME } from '../src/illustrations.mjs';
import { playThrough } from '../src/life.mjs';

const read = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url)));
const events = read('events.json');
const era = read('era.json');
const cohorts = read('cohorts.json');

test('모든 사건에 ID, 분야, 설명, 일러스트가 있다', () => {
  const ids = events.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length, 'ID 중복');
  for (const e of events) {
    assert.ok(e.id && e.detail, `${e.title}: ID·설명`);
    assert.ok(KIND_NAME[e.kind], `${e.id}: 분야 ${e.kind}`);
    assert.ok(ILLUSTRATED.includes(e.id), `${e.id}: 일러스트`);
    assert.match(illustration(e.id), /^<svg [^>]*viewBox="0 0 320 160"/);
    assert.doesNotMatch(illustration(e.id), /undefined|NaN/);
  }
});

test('그때와 지금 데이터가 출생연도 전체와 2025년을 덮는다', () => {
  for (let y = 1950; y <= era.now; y++) {
    if (y >= 1953) assert.ok(era.gni[y] > 0, `${y} 국민소득`); // 국민계정은 1953년부터
    assert.ok(era.births[y] > 0, `${y} 출생아`);
    if (y >= 1965) assert.ok(era.cpi[y] > 0, `${y} 물가`);
  }
});

test('장면의 사건에는 카드에 필요한 ID·분야·연도가 실려 있다', () => {
  const life = playThrough({ cohort: cohorts[1960], birthYear: 1960, sex: 'female', events,
    finance: read('finance.json'), military: read('military.json'), rand: () => 0.3 }, (s) => s.choice.options[0].key);
  const shown = life.scenes.flatMap((s) => s.events);
  assert.ok(shown.length > 10);
  for (const e of shown) assert.ok(e.id && e.kind && e.year === 1960 + e.age, JSON.stringify(e));
  for (const s of life.scenes.filter((x) => x.events.length)) assert.ok(s.eraYear || s.events[0], s.key);
});

test('사건 카드 이미지 경로가 실제 파일을 가리킨다', async () => {
  const { existsSync } = await import('node:fs');
  for (const e of events.filter((x) => x.image)) {
    assert.match(e.image, /^images\/events\/[\w-]+\.jpg$/);
    assert.ok(existsSync(new URL(`../${e.image}`, import.meta.url)), e.image);
  }
});
