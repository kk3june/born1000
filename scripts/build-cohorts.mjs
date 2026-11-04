// data/raw 의 원본을 출생연도(1950~2000)별 지표로 묶어 data/cohorts.json 으로 저장한다.
// 인구총조사 기준일은 2025-11-01 이므로, 만 a세 ≈ (2025 - a)년생으로 본다 (약 10/12가 일치).
import { readFile, writeFile } from 'node:fs/promises';
import { REGION_NAME } from '../src/regions.mjs';

const CENSUS_YEAR = 2025;
const FIRST = 1950;
const LAST = 2000;
const load = async (f) => JSON.parse(await readFile(`data/raw/${f}`, 'utf8'));
// KOSIS는 해당 없는 칸을 '-'로 준다 (예: 시군구가 하나뿐인 세종의 '같은 시도 다른 시군구')
const num = (dt) => (dt === '-' ? 0 : +dt);

// 1) 출생아 수: 1970년부터는 통계청 공식치, 그 이전은 UN 추정치
const births = {};
for (const line of (await readFile('data/raw/un_wpp_births_kor.csv', 'utf8')).trim().split('\n').slice(1)) {
  const [y, n] = line.split(',');
  births[y] = { count: +n, source: 'UN WPP 2024' };
}
for (const r of (await load('kosis_births.json')).rows) births[r.PRD_DE] = { count: +r.DT, source: 'KOSIS 인구동향조사' };

// 각세 행을 { 성별코드: { 나이: { 항목ID: 값 } } } 으로 만든다 (성별 0=계, 1=남, 2=여)
const byAge = (rows) => {
  const out = { 0: {}, 1: {}, 2: {} };
  for (const r of rows) {
    const m = /^(\d+)세$/.exec(r.C3_NM);
    if (!m) continue;
    (out[r.C2][m[1]] ??= {})[r.ITM_ID] = +r.DT;
  }
  return out;
};
const edu = byAge((await load('kosis_education.json')).rows);
const mar = byAge((await load('kosis_marital.json')).rows);

// 학력: 각 단계의 '계'(졸업·재학·중퇴 등 포함)와 '졸업'
const EDU_LEVELS = {
  none: ['T90'], elementary: ['T20', 'T21'], middle: ['T30', 'T31'], high: ['T40', 'T41'],
  college: ['T50', 'T51'], university: ['T60', 'T61'], master: ['T70', 'T71'], doctor: ['T80', 'T81'],
};
const education = (e) => Object.fromEntries(Object.entries(EDU_LEVELS).map(([k, [total, grad]]) => [k, {
  total: e[total] / e.T10,
  graduated: grad ? e[grad] / e.T10 : null,
}]));

const marital = (m, age) => ({
  final: age >= 50, // 50세 이상만 '평생 미혼'으로 부른다 (통계청 생애미혼율 기준). 그 아래는 '지금 미혼'.
  never: m.T11 / m.T10, married: m.T12 / m.T10, widowed: m.T13 / m.T10, divorced: m.T14 / m.T10,
});

// 자녀 수는 5세 단위 표. 나이가 속한 구간을 찾는다.
const childRows = (await load('kosis_children_2025.json')).rows;
const children = (age) => {
  const label = childRows.map((r) => r.C2_NM).find((name) => {
    const m = /(\d+)\s*-\s*(\d+)세|(\d+)세 이상/.exec(name);
    return m && (m[3] ? age >= +m[3] : age >= +m[1] && age <= +m[2]);
  });
  const v = (id) => +childRows.find((r) => r.C2_NM === label && r.ITM_ID === id).DT;
  const total = v('T01');
  return {
    band: label.replace(/\s/g, ''),
    incomplete: age < 45, // 45세 미만은 아직 출산이 끝나지 않았다
    pct: { 0: v('T02') / total, 1: v('T03') / total, 2: v('T04') / total, 3: v('T05') / total, '4+': v('T06') / total },
    avg: v('T14'),
  };
};

// 5세 구간 표에서 나이가 속한 구간의 이름을 찾는다 ('70~74세', '70-74세', '70 ~ 74세', '75세 이상')
const inBand = (label, age) => {
  const m = /(\d+)\s*[~-]\s*(\d+)세|(\d+)세 이상/.exec(label);
  return !!m && (m[3] ? age >= +m[3] : age >= +m[1] && age <= +m[2]);
};

// 사는 곳과 출생지: 시도 × 출생지 유형의 결합 비율 (성별별)
// home: 태어난 시군구에 그대로 / province: 같은 시도 안 다른 시군구 / away: 다른 시도 / abroad: 국외 등
const birthRows = (await load('kosis_birthplace.json')).rows;
const place = (sexCode, age) => {
  const rows = birthRows.filter((r) => r.C2 === String(sexCode) && inBand(r.C3_NM, age));
  const v = (region, id) => num(rows.find((r) => r.C1 === region && r.ITM_ID === id)?.DT ?? '-');
  const out = {};
  let total = 0;
  for (const code of Object.keys(REGION_NAME)) {
    const cell = { home: v(code, 'T10') + v(code, 'T20'), province: v(code, 'T31'), away: v(code, 'T32'), abroad: v(code, 'T40') };
    out[code] = cell;
    total += cell.home + cell.province + cell.away + cell.abroad;
  }
  for (const cell of Object.values(out)) for (const k of Object.keys(cell)) cell[k] /= total;
  return out;
};

// 일: 일하는 비율과, 일하는 사람의 직업 비율
const OCCUPATIONS = { T02: 'manager', T03: 'professional', T04: 'clerk', T05: 'service', T06: 'sales', T07: 'farming',
  T08: 'craft', T09: 'machine', T10: 'labor', T11: 'other' };
const workRows = (await load('kosis_work.json')).rows;
const occRows = (await load('kosis_occupation.json')).rows;
const work = (sexCode, age) => {
  const pick = (rows, id) => num(rows.find((r) => r.C2 === String(sexCode) && inBand(r.C3_NM, age) && r.ITM_ID === id).DT);
  const occTotal = pick(occRows, 'T00');
  return {
    working: pick(workRows, 'T10') / pick(workRows, 'T00'),
    occupations: Object.fromEntries(Object.entries(OCCUPATIONS).map(([id, key]) => [key, pick(occRows, id) / occTotal])),
  };
};

// 집: 가구주 나이 기준이라 35세 이상에만 쓴다 (그 아래는 부모와 사는 경우가 많아 맞지 않음)
const houseRows = (await load('kosis_housing.json')).rows;
const housing = (age) => {
  if (age < 35) return null;
  const rows = houseRows.filter((r) => inBand(r.C2_NM, age));
  const v = (id) => num(rows.find((r) => r.ITM_ID === id).DT);
  const t = v('T10');
  return { own: v('T20') / t, jeonse: v('T30') / t, monthly: (v('T40') + v('T50') + v('T60')) / t, free: v('T70') / t };
};

// 생존 비율: 출생신고 지연 등으로 서류상 출생연도가 1~2년씩 어긋나므로
// 앞뒤 2년(5년 창)의 생존자 합 ÷ 출생아 합으로 매끈하게 만든다. 범위 끝에서는 창이 잘린다.
const aliveAt = (y) => edu[0][CENSUS_YEAR - y].T10;
const smoothRatio = (y) => {
  let alive = 0;
  let born = 0;
  for (let k = Math.max(FIRST, y - 2); k <= Math.min(LAST, y + 2); k++) {
    alive += aliveAt(k);
    born += births[k].count;
  }
  return alive / born;
};

const SEX = { all: 0, male: 1, female: 2 };
const cohorts = {};
for (let y = FIRST; y <= LAST; y++) {
  const age = CENSUS_YEAR - y;
  cohorts[y] = {
    age,
    births: births[y],
    alive2025: aliveAt(y), // 2025년 국내 거주 내국인
    aliveRatio: smoothRatio(y),
    aliveRatioRaw: aliveAt(y) / births[y].count,
    bySex: Object.fromEntries(Object.entries(SEX).map(([name, code]) => [name, {
      education: education(edu[code][age]),
      marital: marital(mar[code][age], age),
      place: place(code, age),
      work: work(code, age),
    }])),
    children: children(age), // 기혼여성 기준
    housing: housing(age), // 가구주 기준, 35세 미만은 null
  };
}

// 완료 기준: 51개 연도 × 5개 지표가 모두 숫자로 채워짐
const missing = [];
for (const [y, c] of Object.entries(cohorts)) {
  const vals = { births: c.births.count, aliveRatio: c.aliveRatio, ...Object.fromEntries(Object.entries(c.children.pct).map(([k, v]) => [`children.${k}`, v])) };
  for (const [sx, s] of Object.entries(c.bySex)) {
    for (const [k, e] of Object.entries(s.education)) vals[`${sx}.education.${k}`] = e.total;
    for (const k of ['never', 'married', 'widowed', 'divorced']) vals[`${sx}.marital.${k}`] = s.marital[k];
    vals[`${sx}.work.working`] = s.work.working;
    for (const [k, v] of Object.entries(s.work.occupations)) vals[`${sx}.work.${k}`] = v;
    for (const [code, cell] of Object.entries(s.place)) for (const [k, v] of Object.entries(cell)) vals[`${sx}.place.${code}.${k}`] = v;
  }
  for (const [k, v] of Object.entries(c.housing ?? {})) vals[`housing.${k}`] = v;
  const bad = Object.entries(vals).filter(([, v]) => !Number.isFinite(v)).map(([k]) => k);
  if (bad.length) missing.push(`${y}(${bad.slice(0, 3).join(', ')}${bad.length > 3 ? ' 외' : ''})`);
}
if (missing.length) throw new Error(`비어 있는 연도: ${missing.join(', ')}`);

await writeFile('data/cohorts.json', JSON.stringify(cohorts, null, 1));
console.log(`저장: data/cohorts.json (${Object.keys(cohorts).length}개 연도, 빈 값 없음)\n`);

const per1000 = (x) => `${Math.round(x * 1000)}명`;
console.log('출생연도 | 생존(5년 평균) | 생존(원래) | 대학교 졸업 이상 | 미혼');
for (const y of [1950, 1951, 1952, 1955, 1958, 1960, 1961, 1962, 1965, 1970, 1980, 1990, 2000]) {
  const c = cohorts[y];
  const e = c.bySex.all.education;
  const uniGrad = e.university.graduated + e.master.total + e.doctor.total;
  const m = c.bySex.all.marital;
  console.log(`${y} | ${per1000(c.aliveRatio)} | ${per1000(c.aliveRatioRaw)} | ${per1000(uniGrad)} | ${per1000(m.never)} (${m.final ? '평생' : '지금'})`);
}
