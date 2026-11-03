// data/raw 의 원본을 출생연도(1950~2000)별 지표로 묶어 data/cohorts.json 으로 저장한다.
// 인구총조사 기준일은 2025-11-01 이므로, 만 a세 ≈ (2025 - a)년생으로 본다 (약 10/12가 일치).
import { readFile, writeFile } from 'node:fs/promises';

const CENSUS_YEAR = 2025;
const load = async (f) => JSON.parse(await readFile(`data/raw/${f}`, 'utf8'));

// 1) 출생아 수: 1970년부터는 통계청 공식치, 그 이전은 UN 추정치
const births = {};
for (const line of (await readFile('data/raw/un_wpp_births_kor.csv', 'utf8')).trim().split('\n').slice(1)) {
  const [y, n] = line.split(',');
  births[y] = { count: +n, source: 'UN WPP 2024' };
}
for (const r of (await load('kosis_births.json')).rows) births[r.PRD_DE] = { count: +r.DT, source: 'KOSIS 인구동향조사' };

// 각세 행만 골라 { 나이: { 항목ID: 값 } } 으로 만든다 (성별 '계')
const byAge = (rows) => {
  const out = {};
  for (const r of rows) {
    const m = /^(\d+)세$/.exec(r.C3_NM);
    if (!m || r.C2 !== '0') continue;
    (out[m[1]] ??= {})[r.ITM_ID] = +r.DT;
  }
  return out;
};
const edu = byAge((await load('kosis_education.json')).rows);
const mar = byAge((await load('kosis_marital.json')).rows);

// 자녀 수는 5세 단위 표. 나이가 속한 구간을 찾는다.
const childRows = (await load('kosis_children_2025.json')).rows;
const childBand = (age) => {
  const band = childRows.find((r) => {
    const m = /(\d+)\s*-\s*(\d+)세|(\d+)세 이상/.exec(r.C2_NM);
    if (!m) return false;
    return m[3] ? age >= +m[3] : age >= +m[1] && age <= +m[2];
  });
  return band?.C2_NM;
};
const children = (age) => {
  const label = childBand(age);
  const rows = childRows.filter((r) => r.C2_NM === label);
  const v = (id) => +rows.find((r) => r.ITM_ID === id)?.DT;
  const total = v('T01');
  return {
    band: label.replace(/\s/g, ''),
    incomplete: age < 45, // 45세 미만은 아직 출산이 끝나지 않았다
    pct: { 0: v('T02') / total, 1: v('T03') / total, 2: v('T04') / total, 3: v('T05') / total, '4+': v('T06') / total },
    avg: v('T14'),
  };
};

const EDU_LEVELS = { none: 'T90', elementary: 'T20', middle: 'T30', high: 'T40', college: 'T50', university: 'T60', master: 'T70', doctor: 'T80' };

const cohorts = {};
for (let y = 1950; y <= 2000; y++) {
  const age = CENSUS_YEAR - y;
  const e = edu[age];
  const m = mar[age];
  const alive = e.T10; // 2025년 국내 거주 내국인
  cohorts[y] = {
    age,
    births: births[y],
    alive2025: alive,
    aliveRatio: alive / births[y].count,
    education: Object.fromEntries(Object.entries(EDU_LEVELS).map(([k, id]) => [k, e[id] / alive])),
    marital: { never: m.T11 / m.T10, married: m.T12 / m.T10, widowed: m.T13 / m.T10, divorced: m.T14 / m.T10 },
    children: children(age),
  };
}

// 완료 기준: 51개 연도 × 5개 지표가 모두 숫자로 채워짐
const missing = [];
for (const [y, c] of Object.entries(cohorts)) {
  const vals = [c.births.count, c.alive2025, ...Object.values(c.education), ...Object.values(c.marital), ...Object.values(c.children.pct)];
  if (vals.some((v) => !Number.isFinite(v))) missing.push(y);
}
if (missing.length) throw new Error(`비어 있는 연도: ${missing.join(', ')}`);

await writeFile('data/cohorts.json', JSON.stringify(cohorts, null, 1));
console.log(`저장: data/cohorts.json (${Object.keys(cohorts).length}개 연도, 빈 값 없음)\n`);

const pct = (x) => `${Math.round(x * 1000)}명`;
console.log('출생연도 | 출생아 | 2025 생존(국내) | 대학교 이상 | 평생 미혼 | 자녀 0명(기혼여성)');
for (const y of [1950, 1955, 1958, 1960, 1965, 1970, 1975, 1980, 1990, 2000]) {
  const c = cohorts[y];
  const uni = c.education.university + c.education.master + c.education.doctor;
  console.log(`${y} | ${c.births.count.toLocaleString()} (${c.births.source === 'UN WPP 2024' ? 'UN' : 'KOSIS'}) | ${pct(c.aliveRatio)} | ${pct(uni)} | ${pct(c.marital.never)} | ${pct(c.children.pct[0])}${c.children.incomplete ? ' (진행 중)' : ''}`);
}
