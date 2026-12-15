import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startLife } from '../src/life.mjs';
import { seededRandom, replayLife } from '../src/share.mjs';

const cohorts = JSON.parse(readFileSync(new URL('../data/cohorts.json', import.meta.url)));
const events = JSON.parse(readFileSync(new URL('../data/events.json', import.meta.url)));
const finance = JSON.parse(readFileSync(new URL('../data/finance.json', import.meta.url)));
const military = JSON.parse(readFileSync(new URL('../data/military.json', import.meta.url)));

test('공유 링크의 시드와 선택으로 같은 결과를 다시 만든다', () => {
  const args = { cohort: cohorts[1960], birthYear: 1960, sex: 'male', events, finance, military };
  const seed = 12345;
  const life = startLife({ ...args, rand: seededRandom(seed) });
  const choices = [];
  let step = life.steps.next();
  let nowStat = '';
  while (!step.done) {
    if (step.value.key === 'now') nowStat = step.value.stat;
    const pick = step.value.choice?.options[0].key;
    if (pick) choices.push(pick);
    step = life.steps.next(pick);
  }
  const replayed = replayLife({ ...args, seed, choices });
  assert.deepEqual({ summary: replayed.summary, my: replayed.my, nowStat: replayed.nowStat }, { ...step.value, nowStat });
  assert.equal(Object.keys(replayed.picks).length, choices.length);
  assert.equal(replayLife({ ...args, seed, choices: ['invalid'] }), null);
  assert.equal(replayLife({ ...args, seed, choices: [...choices, 'no'] }), null);
});
