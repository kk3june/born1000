import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { simulate, allocate, TOTAL } from '../src/simulate.mjs';

const cohorts = JSON.parse(readFileSync(new URL('../data/cohorts.json', import.meta.url)));
const TOLERANCE = 0.01; // 통계 비율과 ±1%p 이내 (학력별로 나눠 반올림하므로 일부는 ±1.5%p)

const share = (list, key, value) => list.filter((p) => p[key] === value).length / list.length;

test('allocate 는 합이 정확히 n 이다', () => {
  assert.deepEqual(allocate({ a: 1, b: 1, c: 1 }, 1000), { a: 334, b: 333, c: 333 });
  assert.equal(Object.values(allocate({ x: 0.123, y: 0.456, z: 0.421 }, 937)).reduce((a, b) => a + b), 937);
});

for (const [year, c] of Object.entries(cohorts)) {
  for (const sex of ['all', 'male', 'female']) {
    test(`${year}년생 ${sex}: 1,000명이 통계와 ±1%p 이내로 맞는다`, () => {
      const people = simulate(c, +year, sex);
      assert.equal(people.length, TOTAL);

      const alive = people.filter((p) => p.alive);
      assert.ok(Math.abs(alive.length / TOTAL - c.aliveRatio) <= TOLERANCE, '생존 비율');

      const { education, marital } = c.bySex[sex];
      for (const [level, v] of Object.entries(education)) {
        assert.ok(Math.abs(share(alive, 'education', level) - v.total) <= TOLERANCE, `학력 ${level}`);
      }
      for (const status of ['never', 'married', 'widowed', 'divorced']) {
        assert.ok(Math.abs(share(alive, 'marital', status) - marital[status]) <= TOLERANCE, `혼인 ${status}`);
      }

      for (const [k, v] of Object.entries(c.family.siblings.pct)) {
        assert.ok(Math.abs(share(alive, 'siblings', k) - v) <= TOLERANCE, `형제 ${k}`);
      }

      const { work, place } = c.bySex[sex];
      assert.ok(Math.abs(alive.filter((p) => p.work !== 'none').length / alive.length - work.working) <= TOLERANCE, '일하는 비율');
      const away = Object.values(place).reduce((a, cell) => a + cell.away, 0);
      assert.ok(Math.abs(share(alive, 'birthplace', 'away') - away) <= TOLERANCE, '다른 시도 출생');
      const seoul = Object.values(place['11']).reduce((a, b) => a + b, 0);
      assert.ok(Math.abs(share(alive, 'region', '11') - seoul) <= TOLERANCE, '서울 거주');
      // 집은 남녀 합 기준 통계라, 성별마다 학력 구성에 따라 달라진다. 학력별 비율의 기댓값과 비교한다.
      if (c.housing) {
        const expectOwn = Object.entries(education).reduce((a, [l, v]) => a + v.total * c.housingByEdu[l].own, 0);
        assert.ok(Math.abs(share(alive, 'housing', 'own') - expectOwn) <= TOLERANCE, '자기 집');
        if (sex === 'all') assert.ok(Math.abs(share(alive, 'housing', 'own') - c.housing.own) <= TOLERANCE, '자기 집(전체)');
      } else assert.ok(alive.every((p) => p.housing === null), '35세 미만은 집 정보 없음');

      // 자녀는 결혼한 사람의 학력 구성에 따라 달라진다. 학력별 비율의 기댓값과 비교한다.
      const married = alive.filter((p) => p.marital !== 'never');
      for (const n of Object.keys(c.children.pct)) {
        const expect = married.reduce((a, p) => a + c.childrenByEdu[p.education][n], 0) / married.length;
        // 학력 그룹마다 반올림 오차(최대 0.5명)가 쌓이므로 결혼한 사람이 적을수록 허용 범위를 넓힌다
        const tol = TOLERANCE + 4 / married.length;
        if (married.length >= 100) assert.ok(Math.abs(share(married, 'children', n) - expect) <= tol, `자녀 ${n}`);
      }
    });
  }
}

test('같은 연도·성별이면 결과가 항상 같다', () => {
  assert.deepEqual(simulate(cohorts[1958], 1958, 'female'), simulate(cohorts[1958], 1958, 'female'));
  assert.notDeepEqual(simulate(cohorts[1958], 1958, 'female'), simulate(cohorts[1959], 1959, 'female'));
});
