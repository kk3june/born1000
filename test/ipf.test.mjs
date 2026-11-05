import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ipf } from '../scripts/ipf.mjs';

test('나이와 학력이 얽힌 착시를 걷어 낸다', () => {
  // 실제 구조: 나이 안에서는 학력과 무관하게 젊은층 80%, 노년층 20%가 일한다.
  // 그런데 저학력이 노년층에 몰려 있어서, 학력별 합계만 보면 저학력이 일을 덜 하는 것처럼 보인다.
  const pop = [[100, 900], [900, 100]]; // [젊은층, 노년층] × [저학력, 고학력]
  const truth = [[0.8, 0.8], [0.2, 0.2]];
  const byAge = pop.map((row, a) => [row.reduce((x, y) => x + y) * truth[a][0], row.reduce((x, y) => x + y) * (1 - truth[a][0])]);
  const byEdu = [0, 1].map((e) => {
    const work = pop[0][e] * truth[0][e] + pop[1][e] * truth[1][e];
    return [work, pop[0][e] + pop[1][e] - work];
  });
  // 학력별 합계만 보면 저학력 26%, 고학력 74%가 일함 (착시)
  assert.ok(byEdu[0][0] / 1000 < 0.3 && byEdu[1][0] / 1000 > 0.7);

  const cond = ipf(pop, byAge, byEdu);
  for (const a of [0, 1]) for (const e of [0, 1]) assert.ok(Math.abs(cond[a][e][0] - truth[a][e]) < 0.01, `${a},${e}: ${cond[a][e][0]}`);
});

test('학력 효과가 실제로 있으면 그것은 남긴다', () => {
  const pop = [[500, 500], [500, 500]];
  const truth = [[0.6, 0.9], [0.1, 0.4]];
  const byAge = pop.map((row, a) => {
    const work = row[0] * truth[a][0] + row[1] * truth[a][1];
    return [work, row[0] + row[1] - work];
  });
  const byEdu = [0, 1].map((e) => {
    const work = pop[0][e] * truth[0][e] + pop[1][e] * truth[1][e];
    return [work, pop[0][e] + pop[1][e] - work];
  });
  const cond = ipf(pop, byAge, byEdu);
  for (const a of [0, 1]) for (const e of [0, 1]) assert.ok(Math.abs(cond[a][e][0] - truth[a][e]) < 0.03, `${a},${e}: ${cond[a][e][0]}`);
});
