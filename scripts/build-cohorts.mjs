// data/raw 의 원본을 출생연도(1950~2000)별 지표로 묶어 data/cohorts.json 으로 저장한다.
// 인구총조사 기준일은 2025-11-01 이므로, 만 a세 ≈ (2025 - a)년생으로 본다 (약 10/12가 일치).
import { readFile, writeFile } from 'node:fs/promises';
import { REGION_NAME } from '../src/regions.mjs';
import { ipf } from './ipf.mjs';

const CENSUS_YEAR = 2025;
const FIRST = 1950;
const LAST = 2000;
const load = async (f) => JSON.parse(await readFile(`data/raw/${f}`, 'utf8'));
// KOSIS는 해당 없는 칸을 '-'로, 인원이 적어 비밀 보호한 칸을 'X'로 준다. 둘 다 0으로 읽는다.
const num = (dt) => (dt === '-' || dt === 'X' ? 0 : +dt);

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


// ======================================================================
// 학력별 조건부 비율 (연쇄 효과)
// 결혼·고향은 나이×학력을 직접 교차한 표를 쓰고,
// 일·자녀·내 집은 나이별 표와 학력별 표를 IPF로 합성해 '같은 나이 안에서의 학력 차이'를 추정한다.
// ======================================================================
const LEVELS = ['none', 'elementary', 'middle', 'high', 'college', 'university', 'master', 'doctor'];
const PM_ITEM = { none: 'T90', elementary: 'T20', middle: 'T30', high: 'T40', college: 'T50', university: 'T60', master: 'T70', doctor: 'T80' };
const PB_X = { none: '7', elementary: '1', middle: '2', high: '3', college: '4', university: '5', master: '6', doctor: '6' }; // 출생지·자녀 표
const PC_X = { none: '8', elementary: '1', middle: '2', high: '3', college: '4', university: '5', master: '6', doctor: '7' }; // 경제활동 표
const HH_EDU = { none: '초등학교 졸업', elementary: '초등학교 졸업', middle: '중학교 졸업', high: '고등학교 졸업',
  college: '대학졸업 이상', university: '대학졸업 이상', master: '대학졸업 이상', doctor: '대학졸업 이상' }; // 가계금융 4구간
const SURVEY_EDU = { none: 'T30', elementary: 'T30', middle: 'T30', high: 'T31', college: 'T32', university: 'T32', master: 'T32', doctor: 'T32' }; // 고용조사 3구간
const MIN_N = 30; // 이보다 인원이 적은 칸은 학력 구분 없이 전체 비율을 쓴다

const total = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const normalize = (o) => { const t = total(o); return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v / t])); };
const sharesOr = (counts, fallback) => (total(counts) >= MIN_N ? normalize(counts) : fallback);
const lowerAge = (label) => +/(\d+)/.exec(label)[1];
const bandsOf = (rows, field) => [...new Set(rows.map((r) => r[field]))].filter((l) => /\d/.test(l) && !/미만/.test(l));

// 각세 인구 (85세 이상 포함): popAge[성별][나이][학력항목]
const popAge = { 0: {}, 1: {}, 2: {} };
for (const r of (await load('kosis_education.json')).rows) {
  const m = /^(\d+)세/.exec(r.C3_NM);
  if (m) (popAge[r.C2][+m[1]] ??= {})[r.ITM_ID] = num(r.DT);
}
const popBand = (sexCode, label, items) => Object.entries(popAge[sexCode])
  .filter(([a]) => inBand(label, +a)).reduce((acc, [, v]) => acc + items.reduce((x, id) => x + (v[id] ?? 0), 0), 0);


// 학력별 비율을 그 출생연도의 전체 비율에 맞춘다 (2차원 IPF).
// 학력별 표는 5세 구간이라 1세 단위 전체 통계와 조금 어긋나기 때문이다. 학력 간 차이(비율의 비)는 유지된다.
// byEdu[학력] = { 결과: 비율 }, weights[학력] = 그 학력의 인구 비율, marginal = { 결과: 전체 비율 }
const calibrate = (byEdu, weights, marginal) => {
  const out = Object.fromEntries(Object.entries(byEdu).map(([l, p]) => [l, { ...p }]));
  for (let it = 0; it < 50; it++) {
    for (const k of Object.keys(marginal)) {
      const cur = Object.entries(out).reduce((a, [l, p]) => a + (weights[l] ?? 0) * p[k], 0);
      if (cur > 0) for (const p of Object.values(out)) p[k] *= marginal[k] / cur;
    }
    for (const p of Object.values(out)) { const t = total(p); if (t > 0) for (const k of Object.keys(p)) p[k] /= t; }
  }
  return out;
};

// 1) 결혼·이혼·미혼 × 학력 (직접 교차)
const emRows = (await load('kosis_edu_marital.json')).rows;
const emIndex = new Map(emRows.map((r) => [`${r.C2}|${r.C3_NM}|${r.C4}|${r.ITM_ID}`, num(r.DT)]));
const emBands = bandsOf(emRows, 'C3_NM');
const maritalByEdu = (sexCode, age, fallback) => {
  const band = emBands.find((l) => inBand(l, age));
  const v = (level, c) => emIndex.get(`${sexCode}|${band}|${c}|${PM_ITEM[level]}`) ?? 0;
  return Object.fromEntries(LEVELS.map((l) => [l, sharesOr({ never: v(l, '1'), married: v(l, '2'), widowed: v(l, '3'), divorced: v(l, '4') }, fallback)]));
};

// 2) 사는 시도 × 출생지 유형 × 학력 (직접 교차, 남녀 합이 '계')
const epIndex = new Map();
for (const r of (await load('kosis_edu_place.json')).rows) {
  const key = `${r.C1}|${r.C2}|${r.C3_NM}|${r.C4}|${r.ITM_ID}`;
  epIndex.set(key, num(r.DT));
}
const epBands = [...new Set([...epIndex.keys()].map((k) => k.split('|')[2]))].filter((l) => /\d/.test(l));
const placeByEdu = (sexCode, age, fallback) => {
  const band = epBands.find((l) => inBand(l, age));
  const sexes = sexCode === 0 ? ['1', '2'] : [String(sexCode)];
  const v = (region, x, id) => sexes.reduce((a, sx) => a + (epIndex.get(`${region}|${sx}|${band}|${x}|${id}`) ?? 0), 0);
  return Object.fromEntries(LEVELS.map((l) => {
    const counts = {};
    for (const code of Object.keys(REGION_NAME)) {
      const x = PB_X[l];
      counts[`${code}|home`] = v(code, x, 'T10') + v(code, x, 'T20');
      counts[`${code}|province`] = v(code, x, 'T31');
      counts[`${code}|away`] = v(code, x, 'T32');
      counts[`${code}|abroad`] = v(code, x, 'T40');
    }
    // 용량을 줄이려고 학력별로는 출생지 유형 비율만 남긴다. 어느 시도에 사는지는 출생연도 전체의 '유형별 시도 비율'로 정한다.
    const types = { home: 0, province: 0, away: 0, abroad: 0 };
    for (const [k, v] of Object.entries(counts)) types[k.split('|')[1]] += v;
    return [l, total(types) >= MIN_N ? normalize(types) : fallback];
  }));
};

// 3) 일하는 비율 × 학력 (IPF: 나이×학력 인구, 나이별 경제활동, 학력별 경제활동)
const ewRows = (await load('kosis_edu_work.json')).rows;
const workBands = bandsOf(workRows, 'C3_NM');
const workCond = {};
for (const sexCode of [0, 1, 2]) {
  const pop = workBands.map((band) => LEVELS.map((l) => popBand(sexCode, band, [PM_ITEM[l]])));
  const wv = (band, id) => num(workRows.find((r) => r.C2 === String(sexCode) && r.C3_NM === band && r.ITM_ID === id).DT);
  const byAgeW = workBands.map((band) => [wv(band, 'T10'), wv(band, 'T20')]);
  const ev = (x, id) => num(ewRows.find((r) => r.C2 === String(sexCode) && r.C3 === x && r.ITM_ID === id).DT);
  const byEduW = LEVELS.map((l) => [ev(PC_X[l], 'T10'), ev(PC_X[l], 'T20')]);
  workCond[sexCode] = ipf(pop, byAgeW, byEduW);
}
const workRateByEdu = (sexCode, age) => {
  const a = workBands.findIndex((l) => inBand(l, age));
  return Object.fromEntries(LEVELS.map((l, e) => [l, workCond[sexCode][a][e][0]]));
};

// 4) 직업 × 학력: 나이별 직업 비율 × (학력 3구간별 직업 비율 / 전체 직업 비율). 고용조사는 성별 구분이 없다.
const oeRows = (await load('kosis_occ_edu.json')).rows;
const OCC_SURVEY = { manager: '1', professional: '2', clerk: '3', service: '4', sales: '5', farming: '6', craft: '7', machine: '8', labor: '9' };
const oe = (code, id) => num(oeRows.find((r) => r.C1 === code && r.ITM_ID === id)?.DT ?? '-');
const occRatio = (occ, eduItem) => {
  const code = OCC_SURVEY[occ];
  if (!code) return 1; // '기타'는 고용조사에 없어 보정하지 않음
  return (oe(code, eduItem) / oe('0', eduItem)) / (oe(code, 'T00') / oe('0', 'T00'));
};
const occupationsByEdu = (base) => Object.fromEntries(LEVELS.map((l) => [l,
  normalize(Object.fromEntries(Object.entries(base).map(([occ, p]) => [occ, p * occRatio(occ, SURVEY_EDU[l])])))]));

// 5) 자녀 수 × 학력 (IPF: 나이×학력 기혼여성, 나이별 자녀 수, 학력별 자녀 수)
const ecRows = (await load('kosis_edu_children.json')).rows;
const childBands = bandsOf(childRows, 'C2_NM');
const childX = ['7', '1', '2', '3', '4', '5', '6']; // 받지 않음, 초, 중, 고, 전문대, 대학교, 대학원 이상
const KIDS = ['T02', 'T03', 'T04', 'T05', 'T06'];
const childCond = (() => {
  const pop = childBands.map((band) => childX.map((x) => {
    const levels = LEVELS.filter((l) => PB_X[l] === x);
    return emBands.filter((pb) => inBand(band, lowerAge(pb)))
      .reduce((acc, pb) => acc + levels.reduce((s2, l) => s2 + ['2', '3', '4'].reduce((s3, c) => s3 + (emIndex.get(`2|${pb}|${c}|${PM_ITEM[l]}`) ?? 0), 0), 0), 0);
  }));
  const byAgeC = childBands.map((band) => KIDS.map((id) => num(childRows.find((r) => r.C2_NM === band && r.ITM_ID === id).DT)));
  const byEduC = childX.map((x) => KIDS.map((id) => num(ecRows.find((r) => r.C2 === x && r.ITM_ID === id).DT)));
  return ipf(pop, byAgeC, byEduC);
})();
const childrenByEdu = (age) => {
  const a = childBands.findIndex((l) => inBand(l, age));
  return Object.fromEntries(LEVELS.map((l) => {
    const p = childCond[a][childX.indexOf(PB_X[l])];
    return [l, { 0: p[0], 1: p[1], 2: p[2], 3: p[3], '4+': p[4] }];
  }));
};

// 6) 내 집 × 학력 (IPF: 나이×학력 인구를 가구주 분포의 근사로, 나이별 자가, 학력별 자가[가계금융])
const hhEduRows = (await load('kosis_hh_edu.json')).rows;
const hhv = (rows, bField, b, c, item) => num(rows.find((r) => r[bField] === b && r.C3 === c && r.ITM_ID === item)?.DT ?? '-');
const HH_GROUPS = ['초등학교 졸업', '중학교 졸업', '고등학교 졸업', '대학졸업 이상'];
const houseBands = bandsOf(houseRows, 'C2_NM');
const houseCond = (() => {
  const pop = houseBands.map((band) => HH_GROUPS.map((g) => popBand(0, band, LEVELS.filter((l) => HH_EDU[l] === g).map((l) => PM_ITEM[l]))));
  const byAgeH = houseBands.map((band) => {
    const v = (id) => num(houseRows.find((r) => r.C2_NM === band && r.ITM_ID === id).DT);
    return [v('T20'), v('T10') - v('T20')];
  });
  const byEduH = HH_GROUPS.map((g) => {
    const share = hhv(hhEduRows, 'C2_NM', g, 'C01', 'T01');
    const own = hhv(hhEduRows, 'C2_NM', g, 'C05020101', 'T04') / 100;
    return [share * own, share * (1 - own)];
  });
  return ipf(pop, byAgeH, byEduH);
})();
const housingByEdu = (age) => {
  const base = housing(age);
  if (!base) return null;
  const a = houseBands.findIndex((l) => inBand(l, age));
  const rest = base.jeonse + base.monthly + base.free;
  return Object.fromEntries(LEVELS.map((l) => {
    const own = houseCond[a][HH_GROUPS.indexOf(HH_EDU[l])][0];
    return [l, { own, jeonse: (1 - own) * base.jeonse / rest, monthly: (1 - own) * base.monthly / rest, free: (1 - own) * base.free / rest }];
  }));
};

// 7) 살림(소득·자산·부채): 가구 단위 평균, 출생연도와 무관하므로 따로 저장한다
const hhAgeRows = (await load('kosis_hh_age.json')).rows;
const money = (rows, field, b) => ({
  income: hhv(rows, field, b, 'C04', 'T01'), assets: hhv(rows, field, b, 'C05', 'T01'),
  debt: hhv(rows, field, b, 'C06', 'T01'), netWorth: hhv(rows, field, b, 'C08', 'T01'), ownRate: hhv(rows, field, b, 'C05020101', 'T04') / 100,
});
const finance = {
  unit: '만원', source: '가계금융복지조사 2026, 가구 평균, 소득은 2025년 기준',
  byEdu: Object.fromEntries(HH_GROUPS.map((g) => [g, money(hhEduRows, 'C2_NM', g)])),
  byAge: Object.fromEntries(['29세 이하', '30~39세', '40~49세', '50~59세', '60세 이상'].map((g) => [g, money(hhAgeRows, 'C2_NM', g)])),
  eduGroup: HH_EDU,
};
await writeFile('data/finance.json', JSON.stringify(finance, null, 1));

// ---------- 태어남·결혼·남은 시간 (인구동향조사, 생명표) ----------
const sexRatio = Object.fromEntries((await load('kosis_sexratio.json')).rows.map((r) => [r.PRD_DE, +r.DT]));
const marriageRows = (await load('kosis_marriage_age.json')).rows;
const marriageAge = { male: {}, female: {} }; // 연도 → 평균초혼연령
for (const r of marriageRows) marriageAge[r.ITM_ID === 'T1' ? 'male' : 'female'][r.PRD_DE] = +r.DT;
const lifeRows = (await load('kosis_life_table.json')).rows;
const LIFE_SEX = { T6: 'all', T16: 'male', T26: 'female' };
const lifeExp = { all: {}, male: {}, female: {} }; // 성별 → 연도 → 나이 → 기대여명
for (const r of lifeRows) {
  const a = parseInt(r.C1_NM, 10);
  if (Number.isNaN(a)) continue; // '계' 등
  ((lifeExp[LIFE_SEX[r.ITM_ID]][r.PRD_DE] ??= {}))[a] = num(r.DT);
}
const LIFE_LAST = Math.max(...Object.keys(lifeExp.all).map(Number));
const MARRIAGE_YEARS = Object.keys(marriageAge.male).map(Number);
const MARRIAGE_LAST = Math.max(...MARRIAGE_YEARS);

// 또래가 첫 결혼을 하던 해: 그해 평균초혼연령과 그해 내 나이가 가장 가까운 해 (1년 넘게 어긋나면 없음)
const marriageFor = (birthYear) => Object.fromEntries(['male', 'female'].map((sx) => {
  let best = null;
  for (const t of MARRIAGE_YEARS) {
    const gap = Math.abs(t - birthYear - marriageAge[sx][t]);
    if (gap <= 1 && (!best || gap < best.gap)) best = { gap, year: t, age: marriageAge[sx][t] };
  }
  return [sx, best && { year: best.year, age: best.age }];
}));
const lifeFor = (birthYear) => {
  const age = Math.min(100, CENSUS_YEAR - birthYear);
  return {
    atBirth: lifeExp.all[birthYear]?.[0] ?? null, // 1970년부터
    atBirthNow: lifeExp.all[LIFE_LAST][0],
    remaining: Object.fromEntries(['all', 'male', 'female'].map((sx) => [sx, lifeExp[sx][LIFE_LAST][age]])),
    year: LIFE_LAST,
  };
};

// 그때 vs 지금 카드용: 연도별 1인당 국민소득(만 원), 소비자물가지수, 출생아 수
const era = {
  now: CENSUS_YEAR,
  gni: Object.fromEntries((await load('kosis_gni.json')).rows.map((r) => [r.PRD_DE, +r.DT])),
  cpi: Object.fromEntries((await load('kosis_cpi.json')).rows.map((r) => [r.PRD_DE, +r.DT])),
  births: Object.fromEntries(Object.entries(births).map(([y, b]) => [y, b.count])),
  lifeExp: Object.fromEntries(Object.entries(lifeExp.all).map(([y, ages]) => [y, ages[0]])),
  lifeExpYear: LIFE_LAST,
  source: '한국은행 국민계정(1인당 국민총소득), 통계청 소비자물가지수·인구동향조사, 생명표(기대수명), UN WPP(1970년 이전 출생아 수)',
};
await writeFile('data/era.json', JSON.stringify(era));


// ---------- 형제자매 ----------
// 그해 합계출산율: 1970년부터 통계청, 그 이전은 UN 추정치
const tfr = {};
for (const line of (await readFile('data/raw/un_wpp_tfr_kor.csv', 'utf8')).trim().split('\n').slice(1)) {
  const [y, v] = line.split(',');
  tfr[y] = { value: +v, source: 'UN WPP 2024' };
}
const kosisTfr = (await load('kosis_tfr.json')).rows;
for (const r of kosisTfr) tfr[r.PRD_DE] = { value: +r.DT, source: 'KOSIS 인구동향조사' };
const TFR_NOW = +kosisTfr.find((r) => r.PRD_DE === String(CENSUS_YEAR)).DT;

// 형제 수: 어머니 세대가 실제로 낳은 자녀 수(2020 인구총조사, 0~10명 이상)를 쓴다.
// 어머니는 나를 28살에 낳았다고 본다 → 2020년 어머니 나이 = 2020 - (출생연도 - 28).
// 아이 입장에서는 형제가 많은 집에 태어날 확률이 자녀 수에 비례하므로(자녀 k명인 집에 아이 k명), k로 가중한다.
const MOTHER_AGE_AT_BIRTH = 28;
const child2020 = (await load('kosis_children_2020.json')).rows;
const KIDS_2020 = { T03: 1, T04: 2, T05: 3, T06: 4, T07: 5, T08: 6, T09: 7, T10: 8, T11: 9, T12: 10 };
// '75세 이상'은 1945년 이전 출생 어머니가 모두 묶인 구간이라 1950~1977년생이 같은 분포가 된다.
// 이 구간만, 분포 모양은 두고 평균이 그해 합계출산율이 되도록 지수 기울이기(p_k·e^{θk})로 맞춘다.
const tilt = (p, targetMean) => {
  const mean = (th) => { let z = 0; let m = 0; for (const [k, v] of Object.entries(p)) { const w = v * Math.exp(th * k); z += w; m += w * k; } return m / z; };
  let lo = -5; let hi = 5;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (mean(mid) < targetMean) lo = mid; else hi = mid; }
  const th = (lo + hi) / 2;
  return Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v * Math.exp(th * k)]));
};
const siblings = (birthYear) => {
  const motherAge = 2020 - (birthYear - MOTHER_AGE_AT_BIRTH);
  const band = [...new Set(child2020.map((r) => r.C2_NM))].find((l) => inBand(l, motherAge));
  let kids = { 0: num(child2020.find((r) => r.C2_NM === band && r.ITM_ID === 'T02').DT) };
  for (const [id, k] of Object.entries(KIDS_2020)) kids[k] = num(child2020.find((r) => r.C2_NM === band && r.ITM_ID === id).DT);
  const lumped = /이상/.test(band);
  if (lumped) kids = tilt(kids, tfr[birthYear].value);
  const out = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, '5+': 0 };
  for (const [k, n] of Object.entries(kids)) {
    if (+k === 0) continue;
    const sib = k - 1;
    out[sib >= 5 ? '5+' : sib] += n * k;
  }
  return { motherBand: band.replace(/\s/g, ''), adjusted: lumped, pct: normalize(out) };
};


// ---------- 첫 월급 (25살) ----------
// 2009년부터는 실제 25~29세 학력·성별 월임금총액(고용형태별근로실태조사)을 쓴다.
// 그 이전은 2009년의 학력·성별 임금에 '그해 1인당 국민소득 ÷ 2009년 1인당 국민소득'을 곱해 추정한다.
// (학력 간 임금 비율은 2009년 그대로라고 가정한다.) 지금 돈 환산은 소비자물가지수로 한다.
const wageRows = (await load('kosis_wage.json')).rows;
const gni = Object.fromEntries((await load('kosis_gni.json')).rows.map((r) => [r.PRD_DE, +r.DT]));
const cpi = Object.fromEntries((await load('kosis_cpi.json')).rows.map((r) => [r.PRD_DE, +r.DT]));
const WAGE_BASE = 2009;
const WAGE_EDU = { none: '중졸이하', elementary: '중졸이하', middle: '중졸이하', high: '고졸', college: '전문대졸', university: '대졸이상', master: '대졸이상', doctor: '대졸이상' };
const WAGE_SEX = { all: '전체', male: '남', female: '여' };
const wageAt = (year, grade, sex) => +wageRows.find((r) => r.PRD_DE === String(year) && r.C2_NM === grade && r.C3_NM === sex).DT * 1000; // 원
const firstPay = (birthYear) => {
  const year = birthYear + 25;
  const estimated = year < WAGE_BASE;
  const scale = estimated ? gni[year] / gni[WAGE_BASE] : 1;
  const bySex = {};
  for (const [sx, sexName] of Object.entries(WAGE_SEX)) {
    bySex[sx] = {};
    for (const grade of new Set(Object.values(WAGE_EDU))) {
      const nominal = wageAt(estimated ? WAGE_BASE : year, grade, sexName) * scale;
      bySex[sx][grade] = { nominal, today: nominal * cpi[CENSUS_YEAR] / cpi[year] };
    }
  }
  return { year, estimated, eduGroup: WAGE_EDU, bySex };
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
    bySex: Object.fromEntries(Object.entries(SEX).map(([name, code]) => {
      const m = marital(mar[code][age], age);
      const pl = place(code, age);
      const w = work(code, age);
      const rates = workRateByEdu(code, age);
      const occs = occupationsByEdu(w.occupations);
      const mBy = maritalByEdu(code, age, { never: m.never, married: m.married, widowed: m.widowed, divorced: m.divorced });
      const plTypes = { home: 0, province: 0, away: 0, abroad: 0 };
      for (const cell of Object.values(pl)) for (const [k, v] of Object.entries(cell)) plTypes[k] += v;
      const pBy = placeByEdu(code, age, plTypes);
      const eduShares = education(edu[code][age]);
      const weights = Object.fromEntries(LEVELS.map((l) => [l, eduShares[l].total]));
      // 학력별 비율을 이 나이의 전체 비율에 맞춘다
      const mCal = calibrate(mBy, weights, { never: m.never, married: m.married, widowed: m.widowed, divorced: m.divorced });
      const pCal = calibrate(pBy, weights, plTypes);
      const wCal = calibrate(Object.fromEntries(LEVELS.map((l) => [l, { yes: rates[l], no: 1 - rates[l] }])), weights,
        { yes: w.working, no: 1 - w.working });
      return [name, {
        education: eduShares,
        marital: m, place: pl, work: w,
        // 학력별 조건부 비율: byEdu[학력] = { marital, birthplace(출생지 유형 비율), work: { working, occupations } }
        byEdu: Object.fromEntries(LEVELS.map((l) => [l, {
          marital: mCal[l], birthplace: pCal[l], work: { working: wCal[l].yes, occupations: occs[l] },
        }])),
      }];
    })),
    children: children(age), // 기혼여성 기준
    housing: housing(age), // 가구주 기준, 35세 미만은 null
    family: { tfr: tfr[y].value, tfrSource: tfr[y].source, tfrNow: TFR_NOW, siblings: siblings(y),
      sexRatio: sexRatio[y] ?? null, sexRatioNow: sexRatio[CENSUS_YEAR] }, // 출생성비는 1970년부터
    marriageAge: { ...marriageFor(y), now: { year: MARRIAGE_LAST, male: marriageAge.male[MARRIAGE_LAST], female: marriageAge.female[MARRIAGE_LAST] } },
    life: lifeFor(y),
    firstPay: firstPay(y),
  };
  // 자녀·집도 전체 비율에 맞춘다 (가중치: 남녀 합 학력 분포)
  const allEdu = cohorts[y].bySex.all.education;
  const weights = Object.fromEntries(LEVELS.map((l) => [l, allEdu[l].total]));
  cohorts[y].childrenByEdu = calibrate(childrenByEdu(age), weights, cohorts[y].children.pct);
  const hBy = housingByEdu(age);
  cohorts[y].housingByEdu = hBy && calibrate(hBy, weights, cohorts[y].housing);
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
  vals['family.tfr'] = c.family.tfr;
  for (const [sx, v] of Object.entries(c.life.remaining)) vals[`life.remaining.${sx}`] = v;
  vals['life.atBirthNow'] = c.life.atBirthNow;
  for (const [sx, g] of Object.entries(c.firstPay.bySex)) for (const [k, v] of Object.entries(g)) { vals[`firstPay.${sx}.${k}`] = v.nominal; vals[`firstPay.${sx}.${k}.today`] = v.today; }
  for (const [k, v] of Object.entries(c.family.siblings.pct)) vals[`family.siblings.${k}`] = v;
  for (const [sx, s] of Object.entries(c.bySex)) for (const [l, b] of Object.entries(s.byEdu)) {
    for (const [k, v] of Object.entries(b.marital)) vals[`${sx}.byEdu.${l}.marital.${k}`] = v;
    vals[`${sx}.byEdu.${l}.working`] = b.work.working;
    for (const [k, v] of Object.entries(b.work.occupations)) vals[`${sx}.byEdu.${l}.occ.${k}`] = v;
    for (const [k, v] of Object.entries(b.birthplace)) vals[`${sx}.byEdu.${l}.birthplace.${k}`] = v;
  }
  for (const [l, pct] of Object.entries(c.childrenByEdu)) for (const [k, v] of Object.entries(pct)) vals[`childrenByEdu.${l}.${k}`] = v;
  for (const [l, h] of Object.entries(c.housingByEdu ?? {})) for (const [k, v] of Object.entries(h)) vals[`housingByEdu.${l}.${k}`] = v;
  const bad = Object.entries(vals).filter(([, v]) => !Number.isFinite(v)).map(([k]) => k);
  if (bad.length) missing.push(`${y}(${bad.slice(0, 3).join(', ')}${bad.length > 3 ? ' 외' : ''})`);
}
if (missing.length) throw new Error(`비어 있는 연도: ${missing.join(', ')}`);

const round = (_, v) => (typeof v === 'number' && !Number.isInteger(v) ? +v.toPrecision(5) : v);
await writeFile('data/cohorts.json', JSON.stringify(cohorts, round));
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
