import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { playThrough } from '../src/life.mjs';

const cohorts = JSON.parse(readFileSync(new URL('../data/cohorts.json', import.meta.url)));
const events = JSON.parse(readFileSync(new URL('../data/events.json', import.meta.url)));
const finance = JSON.parse(readFileSync(new URL('../data/finance.json', import.meta.url)));
const military = JSON.parse(readFileSync(new URL('../data/military.json', import.meta.url)));

test('월급·살림·군 복무 장면에 숫자로 그릴 수 있는 시각 자료가 있다', () => {
  const { scenes } = playThrough({ cohort: cohorts[1960], birthYear: 1960, sex: 'male',
    events, finance, military, rand: () => 0.5 }, (scene) => scene.choice.options[0].key);
  const pay = scenes.find((scene) => scene.key === 'first-pay').visual;
  assert.equal(pay.kind, 'bars');
  assert.equal(pay.items.length, 4);
  assert.equal(pay.items.filter((item) => item.selected).length, 1);
  assert.ok(pay.items.every((item) => item.value > 0 && item.text.includes('원')));

  const money = scenes.find((scene) => scene.key === 'now-money').visual;
  assert.equal(money.kind, 'cards');
  assert.equal(money.items.length, 2);
  assert.ok(money.items.every((item) => item.income.includes('원') && item.netWorth.includes('원')));

  const service = scenes.find((scene) => scene.key === 'military').visual;
  assert.equal(service.kind, 'badge');
  assert.match(service.value, /개월/);
});
