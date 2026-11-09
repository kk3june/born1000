import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { simulate } from '../src/simulate.mjs';
import { playThrough, compareEducation } from '../src/life.mjs';

const cohorts = JSON.parse(readFileSync(new URL('../data/cohorts.json', import.meta.url)));
const events = JSON.parse(readFileSync(new URL('../data/events.json', import.meta.url)));
const finance = JSON.parse(readFileSync(new URL('../data/finance.json', import.meta.url)));
const military = JSON.parse(readFileSync(new URL('../data/military.json', import.meta.url)));

function seeded(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

const RANK = { none: 0, elementary: 1, middle: 2, high: 3, college: 4, university: 5, master: 6, doctor: 7 };
const textOf = (life) => [life.summary, ...life.scenes.flatMap((s) => [
  ...s.lines, s.stat ?? '', s.edu ?? '', s.note ?? '', ...s.events.map((e) => e.title),
  ...(s.choice?.options.map((o) => o.label) ?? []), ...(s.vis?.groups.map((g) => g.label) ?? []),
])].join('\n');

const always = (s) => s.choice.options[0].key; // 늘 '간다' / '결혼하고 싶다'
const randomly = (rand) => (s) => s.choice.options[Math.floor(rand() * s.choice.options.length)].key;

test('모든 연도·성별, 아무렇게나 골라도 문장에 빈 값이 없다', () => {
  const rand = seeded(5);
  for (const year of Object.keys(cohorts)) {
    for (const sex of ['male', 'female']) {
      for (let i = 0; i < 40; i++) {
        const life = playThrough({ cohort: cohorts[year], birthYear: +year, sex, events, finance, military, rand }, randomly(rand));
        const text = textOf(life);
        assert.doesNotMatch(text, /undefined|NaN|null/, `${year} ${sex}\n${text}`);
        assert.equal(life.scenes.at(-1).key, 'now');
        for (const s of life.scenes) {
          if (!s.vis) continue;
          assert.ok(s.vis.groups.some((g) => g.key === s.vis.mine), `${year} ${s.key}: 내 무리 ${s.vis.mine} 없음`);
        }
      }
    }
  }
});

test('늘 "간다"를 고르면 학력·결혼 분포가 통계와 ±2%p 이내로 맞는다', () => {
  for (const [year, sex] of [[1955, 'female'], [1975, 'male'], [1990, 'female']]) {
    const cohort = cohorts[year];
    const alive = simulate(cohort, year, sex).filter((p) => p.alive);
    const expect = (pred) => alive.filter(pred).length / alive.length;
    const rand = seeded(year);
    const N = 8000;
    const runs = Array.from({ length: N }, () => playThrough({ cohort, birthYear: year, sex, events, finance, military, rand }, always).my);
    const got = (pred) => runs.filter(pred).length / N;
    for (const rank of [1, 2, 3, 5]) {
      const e = expect((p) => RANK[p.education] >= rank);
      const g = got((m) => RANK[m.education] >= rank);
      assert.ok(Math.abs(e - g) <= 0.02, `${year} ${sex} 학력 ${rank}단계 이상: 통계 ${e.toFixed(3)} / 결과 ${g.toFixed(3)}`);
    }
    const e = expect((p) => p.marital !== 'never');
    const g = got((m) => m.marital !== 'never');
    assert.ok(Math.abs(e - g) <= 0.02, `${year} ${sex} 결혼: 통계 ${e.toFixed(3)} / 결과 ${g.toFixed(3)}`);
    const domestic = alive.filter((p) => p.birthplace !== 'abroad');
    const eLeft = domestic.filter((p) => p.birthplace !== 'home').length / domestic.length;
    const gLeft = got((m) => m.birthplace !== 'home');
    assert.ok(Math.abs(eLeft - gLeft) <= 0.02, `${year} ${sex} 고향 떠남: 통계 ${eLeft.toFixed(3)} / 결과 ${gLeft.toFixed(3)}`);
    const eWork = expect((p) => p.work !== 'none');
    const gWork = got((m) => m.work !== 'none');
    assert.ok(Math.abs(eWork - gWork) <= 0.02, `${year} ${sex} 일: 통계 ${eWork.toFixed(3)} / 결과 ${gWork.toFixed(3)}`);
  }
});

test('"여기까지"를 고르면 그 단계에서 멈춘다', () => {
  const stop = (s) => (s.choice.options.some((o) => o.key === 'stop') ? 'stop' : 'no');
  const life = playThrough({ cohort: cohorts[1980], birthYear: 1980, sex: 'male', events, finance, military, rand: seeded(2) }, stop);
  assert.ok(['none', 'elementary'].includes(life.my.education));
  assert.equal(life.my.marital, 'never');
});

test('군 복무: 남자에게만, 스무 살 입대 연도의 복무기간으로 나온다', () => {
  const months = (year, sex) => {
    const life = playThrough({ cohort: cohorts[year], birthYear: year, sex, events, finance, military, rand: seeded(3) }, always);
    return life.scenes.find((s) => s.key === 'military')?.lines[1];
  };
  assert.match(months(1950, 'male'), /36개월/); // 1970년 입대
  assert.match(months(1957, 'male'), /33개월/); // 1977년 입대
  assert.match(months(1965, 'male'), /30개월/); // 1985년 입대
  assert.match(months(1975, 'male'), /26개월/); // 1995년 입대
  assert.match(months(1989, 'male'), /21~24개월/); // 2009년 입대 (단계적 단축)
  assert.match(months(2000, 'male'), /18~21개월/); // 2020년 입대
  assert.equal(months(1975, 'female'), undefined);
});

test('같은 사건은 한 번만 나온다', () => {
  const rand = seeded(4);
  for (const year of [1950, 1965, 1980, 1995]) {
    const life = playThrough({ cohort: cohorts[year], birthYear: year, sex: 'male', events, finance, military, rand }, always);
    const titles = life.scenes.flatMap((s) => s.events.map((e) => e.title));
    assert.equal(new Set(titles).size, titles.length, `${year}: ${titles.join(', ')}`);
  }
});

test('나이가 닿지 않은 갈림길은 나오지 않는다', () => {
  const life = playThrough({ cohort: cohorts[2000], birthYear: 2000, sex: 'female', events, finance, military, rand: seeded(9) }, always);
  for (const s of life.scenes) assert.ok(!s.key.startsWith('fork-') || s.key === 'fork-marriage' || +s.heading.replace('살', '') <= 25);
  assert.ok(!life.scenes.some((s) => s.key === 'old'));
});

test('학력이 다르면 이후 인생의 확률이 달라진다 (연쇄 효과)', () => {
  // 1960년생 남성: 국민학교에서 멈춘 사람과 대학교에 간 사람을 각각 4,000번 살려 본다
  const run = (strategy) => {
    const rand = seeded(17);
    return Array.from({ length: 4000 }, () => playThrough({ cohort: cohorts[1960], birthYear: 1960, sex: 'male', events, finance, military, rand }, strategy).my);
  };
  const stopEarly = (s) => (s.choice.options.some((o) => o.key === 'stop') ? 'stop' : s.choice.options[0].key);
  const low = run(stopEarly).filter((m) => m.education === 'elementary');
  const high = run(always).filter((m) => m.education === 'university');
  const rate = (list, pred) => list.filter(pred).length / list.length;
  assert.ok(low.length > 500 && high.length > 300);
  assert.ok(rate(low, (m) => m.housing === 'own') < rate(high, (m) => m.housing === 'own') - 0.2, '내 집');
  assert.ok(rate(low, (m) => m.marital === 'divorced') > rate(high, (m) => m.marital === 'divorced'), '이혼');
  assert.ok(rate(low, (m) => m.work === 'professional') < rate(high, (m) => m.work === 'professional'), '전문직');
});

test('1996년 이후 입학하면 초등학교, 그 전은 국민학교', () => {
  const t = (y) => textOf(playThrough({ cohort: cohorts[y], birthYear: y, sex: 'female', events, finance, military, rand: seeded(1) }, always));
  assert.match(t(1960), /국민학교/);
  assert.doesNotMatch(t(1995), /국민학교/);
});

test('세 갈래 갈림길: 고향·집·60살 일', () => {
  const run = (year, picks, seed = 5) => playThrough({ cohort: cohorts[year], birthYear: year, sex: 'male', events, finance, military, rand: seeded(seed) },
    (s) => picks[s.key] ?? s.choice.options[0].key);
  const old = run(1955, { 'fork-work': 'rest' });
  const keys = old.scenes.map((s) => s.key);
  assert.ok(keys.includes('fork-house') && keys.includes('fork-work'), keys.join(','));
  assert.equal(old.scenes.find((s) => s.key === 'fork-home').choice.options.length, 3);
  assert.equal(old.my.work, 'none'); // 쉬기를 고르면 일하지 않는다
  assert.match(old.scenes.find((s) => s.key === 'now-work').lines[0], /쉬기로/);
  const young = run(1995, {});
  assert.ok(!young.scenes.some((s) => s.key === 'fork-house' || s.key === 'fork-work'), '35세 미만은 집·60살 갈림길 없음');
  for (const seed of [1, 2, 3, 4, 6, 7]) {
    const life = run(1965, { 'fork-house': 'monthly', 'fork-home': 'stay' }, seed);
    assert.doesNotMatch(life.scenes.map((s) => s.lines.join(' ')).join(' '), /undefined/);
  }
});

test('다른 선택을 했다면: 내 학력과 다른 학력의 동갑 비교', () => {
  const low = compareEducation(cohorts[1960], 1960, 'female', 'elementary');
  assert.match(low.mine, /국민학교/);
  assert.match(low.other, /대학교/);
  const high = compareEducation(cohorts[1990], 1990, 'male', 'master');
  assert.match(high.other, /고등학교/);
  for (const c of [low, high]) for (const r of c.rows) assert.ok(r.mine && r.other && !/NaN|undefined/.test(r.mine + r.other), JSON.stringify(r));
  assert.ok(!compareEducation(cohorts[1995], 1995, 'male', 'high').rows.some((r) => r.label.includes('자기 집')), '35세 미만은 집 비교 없음');
});
