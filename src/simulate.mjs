// 한 출생연도의 통계(cohorts.json 의 한 항목)를 1,000명의 사람으로 펼친다.
// 브라우저와 Node 양쪽에서 쓰는 순수 함수다. 같은 연도·성별이면 항상 같은 결과가 나온다.
//
// 학력을 먼저 정하고, 결혼·고향·일·자녀·집은 '그 학력의 동갑' 비율로 정한다 (연쇄 효과).
// 단순화 (화면에 밝힐 것):
// - 학력 다음 단계끼리(예: 일과 결혼)는 서로 독립으로 배정한다.
// - 자녀 수는 기혼여성 통계를 결혼 경험이 있는 사람 모두(남성 포함)에게 쓴다. 미혼은 0명으로 둔다.
// - 사는 시도는 출생지 유형(고향/같은 시도/다른 시도/국외)별 시도 비율로 정한다 (학력별 시도 차이는 반영 안 함).
// - '지금 한국에 없는 사람'에는 사망과 해외 이주가 섞여 있다.

export const TOTAL = 1000;

// 비율을 합이 정확히 n 이 되는 정수로 나눈다 (최대 나머지 방식).
export function allocate(shares, n) {
  const keys = Object.keys(shares);
  const sum = keys.reduce((a, k) => a + shares[k], 0);
  const raw = keys.map((k) => (sum > 0 ? (shares[k] / sum) * n : 0));
  const counts = raw.map(Math.floor);
  let left = n - counts.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - counts[i], i]).sort((a, b) => b[0] - a[0]);
  for (let j = 0; left > 0; j++, left--) counts[order[j % order.length][1]]++;
  return Object.fromEntries(keys.map((k, i) => [k, counts[i]]));
}

// 시드 고정 난수 (mulberry32)
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rand) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// counts 만큼의 값을 만들어 섞은 배열
const shuffled = (counts, rand) => shuffle(Object.entries(counts).flatMap(([k, c]) => Array(c).fill(k)), rand);

// 출생지 유형별 시도 가중치 (예: 'away' → 다른 시도 출생자가 사는 시도 분포)
export const regionWeights = (place, type) => Object.fromEntries(Object.entries(place).map(([code, cell]) => [code, cell[type]]));

const SEX_SEED = { all: 0, male: 1, female: 2 };

export function simulate(cohort, birthYear, sex = 'all') {
  const rand = rng(birthYear * 10 + SEX_SEED[sex]);
  const { education, place, byEdu } = cohort.bySex[sex];

  const { alive } = allocate({ alive: cohort.aliveRatio, gone: 1 - cohort.aliveRatio }, TOTAL);
  const e = Object.fromEntries(Object.entries(education).map(([k, v]) => [k, v.total]));
  const people = shuffled(allocate(e, alive), rand).map((level) => ({ alive: true, education: level }));

  // 학력별로 묶어서, 그 학력의 비율대로 나머지를 정한다
  const groups = {};
  for (const p of people) (groups[p.education] ??= []).push(p);
  for (const [level, group] of Object.entries(groups)) {
    const b = byEdu[level];
    const n = group.length;
    const marital = shuffled(allocate(b.marital, n), rand);
    const birthplace = shuffled(allocate(b.birthplace, n), rand);
    const { working } = allocate({ working: b.work.working, idle: 1 - b.work.working }, n);
    const work = shuffled({ ...allocate(b.work.occupations, working), none: n - working }, rand);
    const house = cohort.housingByEdu ? shuffled(allocate(cohort.housingByEdu[level], n), rand) : [];
    group.forEach((p, i) => {
      p.marital = marital[i];
      p.birthplace = birthplace[i];
      p.work = work[i]; // 직업 키 또는 'none'(일하지 않음)
      p.housing = house[i] ?? null; // 35세 미만은 null (가구주 기준 통계라 쓰지 않음)
    });

    const married = group.filter((p) => p.marital !== 'never');
    const kids = shuffled(allocate(cohort.childrenByEdu[level], married.length), rand);
    married.forEach((p, i) => { p.children = kids[i]; });
    group.filter((p) => p.marital === 'never').forEach((p) => { p.children = '0'; });

    // 사는 시도: 출생지 유형별로 그 유형의 시도 비율을 따른다
    for (const type of ['home', 'province', 'away', 'abroad']) {
      const same = group.filter((p) => p.birthplace === type);
      const regions = shuffled(allocate(regionWeights(place, type), same.length), rand);
      same.forEach((p, i) => { p.region = regions[i]; });
    }
  }

  // 형제자매 수는 어머니 세대 통계에서 정하고, 학력과는 독립으로 둔다
  const sibs = shuffled(allocate(cohort.family.siblings.pct, alive), rand);
  people.forEach((p, i) => { p.siblings = sibs[i]; });

  for (let i = alive; i < TOTAL; i++) people.push({ alive: false });

  // 점 배치가 매번 같은 순서가 되도록 섞어서 돌려준다
  return shuffle(people, rand);
}
