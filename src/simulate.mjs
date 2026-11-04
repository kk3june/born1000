// 한 출생연도의 통계(cohorts.json 의 한 항목)를 1,000명의 사람으로 펼친다.
// 브라우저와 Node 양쪽에서 쓰는 순수 함수다. 같은 연도·성별이면 항상 같은 결과가 나온다.
//
// 단순화 (화면에 밝힐 것):
// - 학력·혼인·자녀는 서로 독립으로 배정한다. 실제로는 서로 상관이 있다.
// - 자녀 수 분포는 기혼여성 통계를 결혼 경험이 있는 사람 모두에게 쓴다. 미혼은 0명으로 둔다.
// - '지금 한국에 없는 사람'에는 사망과 해외 이주가 섞여 있다.
// - 사는 곳·일·집도 학력·혼인과 독립으로 배정한다. 일·집은 5세 구간 통계, 집은 가구주 기준이다.

export const TOTAL = 1000;

// 비율을 합이 정확히 n 이 되는 정수로 나눈다 (최대 나머지 방식).
export function allocate(shares, n) {
  const keys = Object.keys(shares);
  const sum = keys.reduce((a, k) => a + shares[k], 0);
  const raw = keys.map((k) => (shares[k] / sum) * n);
  const counts = raw.map(Math.floor);
  let left = n - counts.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - counts[i], i]).sort((a, b) => b[0] - a[0]);
  for (let j = 0; left > 0; j++, left--) counts[order[j][1]]++;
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

const SEX_SEED = { all: 0, male: 1, female: 2 };

export function simulate(cohort, birthYear, sex = 'all') {
  const rand = rng(birthYear * 10 + SEX_SEED[sex]);
  const { education, marital, place, work } = cohort.bySex[sex];

  const { alive } = allocate({ alive: cohort.aliveRatio, gone: 1 - cohort.aliveRatio }, TOTAL);

  const e = Object.fromEntries(Object.entries(education).map(([k, v]) => [k, v.total]));
  const eduList = shuffled(allocate(e, alive), rand);

  const m = { never: marital.never, married: marital.married, widowed: marital.widowed, divorced: marital.divorced };
  const marList = shuffled(allocate(m, alive), rand);

  const everMarried = marList.filter((s) => s !== 'never').length;
  const kidList = shuffled(allocate(cohort.children.pct, everMarried), rand);

  // 사는 시도와 출생지 유형은 결합 비율로 함께 정한다 ('11|away' = 서울에 살고 다른 시도 출생)
  const placeShares = {};
  for (const [code, cell] of Object.entries(place)) for (const [type, v] of Object.entries(cell)) placeShares[`${code}|${type}`] = v;
  const placeList = shuffled(allocate(placeShares, alive), rand);

  const { working } = allocate({ working: work.working, idle: 1 - work.working }, alive);
  const workList = shuffled({ ...allocate(work.occupations, working), none: alive - working }, rand);

  const houseList = cohort.housing ? shuffled(allocate(cohort.housing, alive), rand) : [];

  const people = [];
  let k = 0;
  for (let i = 0; i < alive; i++) {
    const status = marList[i];
    people.push({
      alive: true,
      education: eduList[i],
      marital: status,
      children: status === 'never' ? '0' : kidList[k++],
      region: placeList[i].split('|')[0],
      birthplace: placeList[i].split('|')[1],
      work: workList[i], // 직업 키 또는 'none'(일하지 않음)
      housing: houseList[i] ?? null, // 35세 미만은 null (가구주 기준 통계라 쓰지 않음)
    });
  }
  for (let i = alive; i < TOTAL; i++) people.push({ alive: false });

  // 점 배치가 매번 같은 순서가 되도록 섞어서 돌려준다
  return shuffle(people, rand);
}
