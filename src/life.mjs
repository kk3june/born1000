// 한 출생연도에 태어나 지금 한국에 사는 한 사람의 인생을 장면 단위로 펼친다.
// 갈림길에서 사용자가 고르면, 결과는 그해 동갑들의 실제 비율로 정해진다.
// 늘 '간다'를 고르면 결과 분포가 통계(2025 인구총조사)와 같아진다.
// 결혼 나이, 출생지처럼 데이터에 없는 사실은 지어내지 않는다.
import { simulate, TOTAL, regionWeights } from './simulate.mjs';
import { REGION_NAME } from './regions.mjs';

export const NOW_YEAR = 2025;

const RANK = { none: 0, elementary: 1, middle: 2, high: 3, college: 4, university: 5, master: 6, doctor: 7 };
const KID_WORD = { 1: '하나', 2: '둘', 3: '셋', '4+': '넷 이상' };
const JOB = {
  manager: { short: '관리자로 일한다', name: '관리자', line: '관리자로 일합니다' },
  professional: { short: '전문직으로 일한다', name: '전문직', line: '전문직으로 일합니다' },
  clerk: { short: '사무직으로 일한다', name: '사무직', line: '사무직으로 일합니다' },
  service: { short: '서비스직으로 일한다', name: '서비스직', line: '서비스직으로 일합니다' },
  sales: { short: '판매 일을 한다', name: '판매직', line: '판매 일을 합니다' },
  farming: { short: '농림어업에서 일한다', name: '농림어업', line: '농사를 짓거나 바다, 숲에서 일합니다' },
  craft: { short: '기능직으로 일한다', name: '기능직', line: '기술을 가진 기능직으로 일합니다' },
  machine: { short: '기계를 다루는 일을 한다', name: '기계 조작·조립', line: '기계를 다루거나 조립하는 일을 합니다' },
  labor: { short: '단순 노무 일을 한다', name: '단순 노무', line: '몸을 쓰는 단순 노무 일을 합니다' },
  other: { short: '그 밖의 일을 한다', name: '그 밖의 일', line: '그 밖의 일을 합니다' },
};
const HOUSE_LINE = {
  own: '당신은 자기 집에 삽니다.',
  jeonse: '당신은 전세로 삽니다.',
  monthly: '당신은 월세로 삽니다.',
  free: '당신은 관사나 사택처럼 집세를 내지 않는 집에 삽니다.',
};
const HOUSE_NAME = { own: '자기 집', jeonse: '전세', monthly: '월세', free: '무상' };
const HOUSE_WISH = { own: '내 집', jeonse: '전세', monthly: '월세' };
const HOUSE_NOW = { own: '자기 집에 삽니다', jeonse: '전세로 삽니다', monthly: '월세로 삽니다', free: '관사나 사택처럼 집세를 내지 않는 집에 삽니다' };
// 35살에 바란 집과 2025년 실제 집을 비교한 문장
function houseLine(wish, actual) {
  if (!HOUSE_WISH[wish]) return HOUSE_LINE[actual]; // 고르지 않았거나 모르는 값
  if (wish === actual) return `당신은 바라던 대로 ${HOUSE_NOW[actual]}.`;
  return `당신은 ${josa(HOUSE_WISH[wish], '을', '를')} 생각했지만, 지금은 ${HOUSE_NOW[actual]}.`;
}

// 받침 유무로 조사 고르기 (괄호 등은 건너뛴다)
export const josa = (word, withBatchim, without) => {
  const last = [...word].reverse().find((ch) => ch >= '가' && ch <= '힣');
  return word + ((last.charCodeAt(0) - 0xac00) % 28 ? withBatchim : without);
};

// 1996년 3월부터 국민학교가 초등학교로 바뀌었다 (입학 연도 기준)
const schoolName = (level, birthYear) => ({
  elementary: birthYear + 7 < 1996 ? '국민학교' : '초등학교',
  middle: '중학교', high: '고등학교', college: '전문대', university: '대학교', master: '대학원', doctor: '박사과정',
}[level]);

// 갈림길: 나이, 지금 단계, 고를 수 있는 다음 단계
const SCHOOL_FORKS = [
  { age: 13, from: 'elementary', to: ['middle'] },
  { age: 16, from: 'middle', to: ['high'] },
  { age: 19, from: 'high', to: ['university', 'college'] },
  { age: 23, from: 'university', to: ['master'] },
  { age: 25, from: 'master', to: ['doctor'] },
];

// 순위가 '그 단계 이상'을 뜻하므로, 전문대에 '간' 사람에는 대학교 이상도 포함된다.
// 갈림길에서 '더 나아간' 것으로 치는 최소 순위 (고졸 갈림길은 전문대 이상)
const nextRank = (fork) => Math.min(...fork.to.map((lv) => RANK[lv]));

function pickWeighted(weights, rand) {
  const entries = Object.entries(weights);
  const total = entries.reduce((a, [, w]) => a + w, 0);
  let r = rand() * total;
  for (const [k, w] of entries) if ((r -= w) < 0) return k;
  return entries.at(-1)[0];
}

// 1,000개 점의 무리 나누기. of(사람) → 무리 키. 지금 한국에 없는 사람은 늘 'gone'.
// 결말(몇 명이 지금 한국에 없는지)은 마지막 장면에서 밝히므로, 그 전에는 범례 이름을 달리 쓴다.
const makeVis = (goneLabel) => (groups, mine, of) => ({
  groups: [...groups, { key: 'gone', label: goneLabel }], mine, of: (p) => (p.alive ? of(p) : 'gone'),
});

export function startLife({ cohort, birthYear, sex, events, finance, military, rand, people: given }) {
  const people = given ?? simulate(cohort, birthYear, sex);
  const alive = people.filter((p) => p.alive);
  const meIndex = people.indexOf(alive[Math.floor(rand() * alive.length)]);
  return { people, meIndex, steps: lifeSteps({ cohort, birthYear, sex, people, alive, events, finance, military, rand }) };
}

// 만 원 단위 금액을 읽기 쉬운 말로: 6756 → '6,800만 원', 38877 → '3억 9천만 원'
export function money(manwon) {
  if (manwon < 10000) return `${(Math.round(manwon / 100) * 100).toLocaleString('ko-KR')}만 원`;
  const eok = Math.floor(manwon / 10000);
  const cheon = Math.round((manwon % 10000) / 1000);
  if (cheon === 10) return `${eok + 1}억 원`;
  return cheon ? `${eok}억 ${cheon}천만 원` : `${eok}억 원`;
}

// 원 단위 금액: 29000 → '2만 9천 원', 481000 → '48만 원', 2449000 → '245만 원'
export function won(amount) {
  if (amount >= 1e8) return money(amount / 1e4);
  if (amount >= 1e5) return `${Math.round(amount / 1e4).toLocaleString('ko-KR')}만 원`;
  if (amount >= 1e4) {
    let man = Math.floor(amount / 1e4);
    let cheon = Math.round((amount % 1e4) / 1e3);
    if (cheon === 10) { man += 1; cheon = 0; }
    return cheon ? `${man}만 ${cheon}천 원` : `${man}만 원`;
  }
  return `${Math.round(amount / 1e3)}천 원`;
}

const PAY_WHO = { 중졸이하: '중학교 이하를 졸업한', 고졸: '고등학교를 졸업한', 전문대졸: '전문대를 졸업한', 대졸이상: '대학을 졸업한' };
const PAY_SHORT = { 중졸이하: '중졸 이하', 고졸: '고졸', 전문대졸: '전문대졸', 대졸이상: '대졸 이상' };

const FINANCE_AGE = (age) => (age <= 29 ? '29세 이하' : age <= 39 ? '30~39세' : age <= 49 ? '40~49세' : age <= 59 ? '50~59세' : '60세 이상');
const FINANCE_EDU_LINE = {
  '초등학교 졸업': '가구주가 초등학교 이하를 졸업한 집',
  '중학교 졸업': '가구주가 중학교를 졸업한 집',
  '고등학교 졸업': '가구주가 고등학교를 졸업한 집',
  '대학졸업 이상': '가구주가 대학(전문대 포함)을 졸업한 집',
};

function* lifeSteps({ cohort, birthYear: Y, sex, alive, events, finance, military, rand }) {
  const age = cohort.age;
  const A = alive.length;
  const final = cohort.bySex[sex].marital.final;
  const count = (pred) => alive.filter(pred).length;
  const vis = makeVis(`통계에 남지 않은 사람 ${TOTAL - A}명`); // 인생 중간 장면
  const visNow = makeVis(`2025년 한국에 없음 ${TOTAL - A}명`); // '지금' 장면에서 결말을 밝힌다
  const reached = (rank) => count((p) => RANK[p.education] >= rank);
  // 장면마다 나이 구간이 겹칠 수 있으므로, 이미 보여 준 사건은 다시 넣지 않는다
  const shown = new Set();
  const eventsIn = (from, to) => events
    .filter((e) => !shown.has(e) && e.year >= Y && e.year <= NOW_YEAR && e.year - Y >= from && e.year - Y <= Math.min(to, age))
    .map((e) => { shown.add(e); return { id: e.id, kind: e.kind, major: !!e.major, image: e.image ?? null, year: e.year, age: e.year - Y, title: e.title, detail: e.detail }; });
  // eraYear: '그때와 지금' 카드가 비교할 연도
  const at = (a) => ({ heading: `${a}살`, years: `${Y + a}년`, progress: a / age, eraYear: Y + a });

  // ---------- 10년 장면: 서른·마흔·쉰·예순·일흔에 그 10년의 사건을 모아 보여 준다 ----------
  const DECADE = { 30: '서른', 40: '마흔', 50: '쉰', 60: '예순', 70: '일흔' };
  function decade(a) {
    if (age < a) return null;
    const list = eventsIn(a, a === 70 ? 200 : a + 9);
    if (!list.length) return null;
    const until = a === 70 || a + 9 >= age ? '지금까지' : `${a + 9}살까지`;
    return {
      key: `decade-${a}`, ...at(a),
      lines: [`${DECADE[a]} 살이 되었습니다.`, `${until} 당신이 지나온 세상의 일들입니다.`],
      events: list,
    };
  }

  const my = { siblings: '0', education: 'none', status: 'graduated', marital: 'never', children: '0', region: null, birthplace: 'home', work: 'none', housing: null };
  const { place } = cohort.bySex[sex];
  // 학교를 마친 뒤의 확률은 모두 '내 학력의 동갑' 비율을 쓴다 (연쇄 효과)
  const mine = () => cohort.bySex[sex].byEdu[my.education];
  const sameEdu = () => alive.filter((p) => p.education === my.education || (RANK[my.education] >= RANK.master && RANK[p.education] >= RANK.master));
  const eduWho = () => (my.education === 'none' ? '학교에 다니지 못한' : `${schoolName(my.education, Y)}까지 다닌`);
  // 같은 학력 동갑이 너무 적으면 비교 문장을 붙이지 않는다
  const compare = (pred, text, { within = () => true, who = '동갑' } = {}) => {
    const group = sameEdu().filter(within);
    if (group.length < 20) return '';
    return `${eduWho()} ${who} 중에서는 ${group.length}명 중 ${group.filter(pred).length}명이 ${text}`;
  };

  // ---------- 군 복무 (남자, 20살) ----------
  function militaryScene() {
    const year = Y + 20;
    const rule = military.army.filter((r) => r.from <= year).at(-1);
    const months = rule.months ? `${rule.months}개월` : `${rule.min}~${rule.max}개월`;
    const longest = Math.max(...military.army.map((r) => r.months ?? r.max));
    return {
      key: 'military', ...at(20),
      lines: ['스무 살, 입대할 나이가 되었습니다.', `그 무렵 육군 복무기간은 ${months}이었습니다.`],
      events: [],
      visual: { kind: 'badge', title: '그해 육군 복무기간', value: months },
      stat: `${rule.why}. 지금은 ${military.now}개월입니다.`
        + (rule.months === longest ? ` 1953년 이후 가장 긴 복무기간이었습니다.` : ''),
      note: `스무 살에 입대했다고 보고 육군 기준으로 계산했습니다. 방위병·면제 등은 반영하지 않았습니다. 출처: ${military.sourceShort}`,
    };
  }

  // ---------- 고향 (20살) ----------
  // 고향 = 태어난 시군구. 국외 출생은 고를 수 없으므로 국내 출생 안에서 비율을 잡는다.
  let homeDone = false;
  function* homeFork() {
    homeDone = true;
    // 남자는 고향 갈림길 앞에 군 복무 장면 (스무 살 입대로 본다)
    if (sex === 'male' && military) yield militaryScene();
    // 20살의 대학생은 나중에 대학원에 갈 수도 있으므로, 대학교·대학원 동갑의 비율을 인원수대로 섞는다
    const later = my.education === 'university' ? ['university', 'master', 'doctor'] : [my.education];
    const edu = cohort.bySex[sex].education;
    const wsum = later.reduce((a, l) => a + edu[l].total, 0);
    const bp = { home: 0, province: 0, away: 0 };
    for (const l of later) for (const k of Object.keys(bp)) bp[k] += (edu[l].total / wsum) * cohort.bySex[sex].byEdu[l].birthplace[k];
    const pLeave = (bp.province + bp.away) / (bp.home + bp.province + bp.away);
    const pick = yield {
      key: 'fork-home', ...at(20),
      lines: ['스무 살이 되었습니다.', '어디에서 살아갈까요?'],
      events: eventsIn(17, 20),
      choice: { options: [{ key: 'seoul', label: '서울로 간다' }, { key: 'near', label: '가까운 도시로 간다' }, { key: 'stay', label: '고향에 남는다' }] },
    };
    // 떠날지는 그 학력 동갑의 실제 비율로, 어디에 자리 잡을지는 실제 이동 통계로 정한다 (바람과 어긋날 수 있다)
    const wantLeave = pick === 'seoul' || pick === 'near';
    const leave = rand() < (wantLeave ? pLeave : 1 - pLeave) ? wantLeave : !wantLeave;
    my.birthplace = leave ? pickWeighted({ province: bp.province, away: bp.away }, rand) : 'home';
    my.region = pickWeighted(regionWeights(place, my.birthplace), rand);
    const region = REGION_NAME[my.region];
    const where = my.birthplace === 'away' ? `지금은 태어난 곳과 다른 시도인 ${region}에 삽니다.` : `지금은 같은 ${region} 안의 다른 도시에 삽니다.`;
    let lines;
    if (!leave) lines = [wantLeave ? '당신은 고향을 떠나고 싶었지만, 결국 남았습니다.' : '당신은 고향에 남았습니다.', `지금도 태어난 고장(${region})에서 삽니다.`];
    else if (!wantLeave) lines = ['당신은 고향에 남고 싶었지만, 떠나야 했습니다.', where];
    else if (pick === 'seoul') lines = my.region === '11'
      ? ['당신은 꿈꾸던 서울로 갔습니다.', '지금도 서울에 삽니다.']
      : ['당신은 서울을 꿈꾸며 고향을 떠났습니다.', `하지만 자리 잡은 곳은 ${region}입니다.`];
    else lines = my.birthplace === 'province'
      ? ['당신은 멀지 않은 도시로 떠났습니다.', where]
      : ['당신은 가까운 도시를 생각했지만, 더 멀리 가게 되었습니다.', where];
    const cnt = (type) => count((p) => p.birthplace === type);
    yield {
      key: 'result-home', ...at(20), lines, events: [],
      stat: `동갑 ${A}명 중 ${cnt('province') + cnt('away')}명이 태어난 고장을 떠나 살고 있습니다. 그중 ${cnt('away')}명은 다른 시도로 갔습니다.`,
      edu: compare((p) => p.birthplace === 'province' || p.birthplace === 'away', '고향을 떠났습니다.'),
      vis: vis([{ key: 'home', label: `고향에 삶 ${cnt('home')}명` }, { key: 'province', label: `같은 시도 안으로 ${cnt('province')}명` },
        { key: 'away', label: `다른 시도로 ${cnt('away')}명` }, { key: 'abroad', label: `국외 출생 ${cnt('abroad')}명` }],
      my.birthplace, (p) => p.birthplace),
    };
    }

  // ---------- 태어남 ----------
  const born = cohort.births.source.startsWith('UN')
    ? `약 ${Math.round(cohort.births.count / 10000)}만 명`
    : `${cohort.births.count.toLocaleString('ko-KR')}명`;
  yield {
    key: 'birth', heading: `${Y}년`, years: '태어남', progress: 0, eraYear: Y,
    lines: ['당신이 태어났습니다.', `그해 이 땅에서 ${born}이 함께 태어났습니다.`, ...sexRatioLine(cohort.family)],
    events: eventsIn(0, 6),
    stat: '그중 1,000명을 따라가 봅니다. 빨간 점이 당신입니다.',
    // 첫 장면에서는 1,000명 모두 같은 색으로 (결말은 마지막에)
    vis: { groups: [{ key: 'all', label: `그해 함께 태어난 사람 ${TOTAL}명` }], mine: 'all', of: () => 'all' },
  };

  // ---------- 형제자매 ----------
  my.siblings = pickWeighted(cohort.family.siblings.pct, rand);
  {
    const f = cohort.family;
    const sibCount = (k) => count((p) => p.siblings === k);
    const SIB_WORD = { 1: '한', 2: '두', 3: '세', 4: '네' };
    const sibLabel = (k) => (k === '0' ? '외동' : k === '5+' ? '다섯 명 이상' : `${SIB_WORD[k]} 명`);
    const line = my.siblings === '0' ? '당신은 외동으로 자랐습니다.'
      : my.siblings === '5+' ? '당신에게는 형제자매가 다섯 명도 넘게 있었습니다.'
        : `당신에게는 형제자매가 ${SIB_WORD[my.siblings]} 명 있었습니다.`;
    const tfrText = (v) => v.toFixed(1);
    yield {
      key: 'family', heading: `${Y}년`, years: '형제자매', progress: 0,
      lines: [line], events: [],
      stat: `그해 엄마들은 평균 ${tfrText(f.tfr)}명의 아이를 낳았습니다. ${NOW_YEAR}년에는 ${tfrText(f.tfrNow)}명입니다.`,
      note: f.siblings.adjusted ? '어머니 세대 통계가 한 구간으로 묶여 있어, 형제 수는 그해 출산율에 맞춰 추정한 값입니다.' : '',
      vis: vis(['0', '1', '2', '3', '4', '5+'].map((k) => ({ key: k, label: `${k === '0' ? '외동' : `형제 ${sibLabel(k)}`} ${sibCount(k)}명` })),
        my.siblings, (p) => p.siblings),
    };
  }

  // ---------- 학교 ----------
  if (age >= 7) {
    const entered = reached(RANK.elementary);
    const elem = schoolName('elementary', Y);
    const go = rand() < entered / A;
    if (go) my.education = 'elementary';
    yield {
      key: 'school-entry', ...at(7),
      lines: [go ? `${elem}에 들어갔습니다.` : '당신은 학교에 다니지 못했습니다.'],
      events: eventsIn(7, 12),
      stat: go ? `동갑 ${A}명 중 ${entered}명이 학교에 다녔습니다.` : `동갑 ${A}명 중 ${A - entered}명도 학교에 다니지 못했습니다.`,
      vis: vis([{ key: 'in', label: `학교에 다님 ${entered}명` }, { key: 'out', label: `다니지 못함 ${A - entered}명` }],
        go ? 'in' : 'out', (p) => (RANK[p.education] >= 1 ? 'in' : 'out')),
    };

    for (const fork of SCHOOL_FORKS) {
      if (my.education !== fork.from || age < fork.age) continue;
      if (fork.age > 20 && !homeDone) yield* homeFork(); // 장면이 나이 순서대로 나오도록
      const fromName = schoolName(fork.from, Y);
      const base = reached(RANK[fork.from]);
      const options = [
        ...fork.to.map((lv) => ({ key: lv, label: `${schoolName(lv, Y)}에 간다` })),
        { key: 'stop', label: '여기까지 다닌다' },
      ];
      const pick = yield {
        key: `fork-${fork.from}`, ...at(fork.age),
        lines: [`${josa(fromName, '을', '를')} 마쳤습니다.`, '이제 어떻게 할까요?'],
        events: eventsIn(fork.age - 3, fork.age),
        choice: { options },
      };

      const target = fork.to.includes(pick) ? pick : null;
      if (!target) {
        yield {
          key: `stop-${fork.from}`, ...at(fork.age),
          lines: [`당신은 ${fromName}까지 다니기로 했습니다.`],
          events: [],
          stat: `${josa(fromName, '을', '를')} 마친 동갑 ${base}명 중 ${base - reached(nextRank(fork))}명이 거기서 멈췄습니다.`,
          vis: forkVis(fork, fromName, 'stopped'),
        };
        break;
      }
      const went = reached(RANK[target]);
      const ok = rand() < went / base;
      const targetName = schoolName(target, Y);
      if (ok) my.education = target;
      yield {
        key: `result-${target}`, ...at(fork.age),
        lines: [ok ? `당신은 ${targetName}에 갔습니다.` : `당신은 ${targetName}에 가고 싶었지만, 뜻대로 되지 않았습니다.`],
        events: [],
        stat: `${josa(fromName, '을', '를')} 마친 동갑 ${base}명 중 ${went}명이 ${targetName}${target === 'college' ? ' 이상' : ''}에 갔습니다.`,
        vis: vis([{ key: 'went', label: `${targetName}${target === 'college' ? ' 이상' : ''}에 감 ${went}명` },
          { key: 'stopped', label: `${fromName}에서 멈춤 ${base - went}명` },
          { key: 'earlier', label: `그 전에 멈춤 ${A - base}명` }],
        ok ? 'went' : 'stopped',
        (p) => (RANK[p.education] >= RANK[target] ? 'went' : RANK[p.education] >= RANK[fork.from] ? 'stopped' : 'earlier')),
      };
      if (!ok) break;
    }

    // 마지막 단계의 졸업/중퇴/재학
    if (my.education !== 'none') {
      const e = cohort.bySex[sex].education[my.education];
      if (e.graduated && rand() >= e.graduated / e.total) {
        const higher = RANK[my.education] >= RANK.college;
        my.status = higher && age < 30 ? 'enrolled' : 'dropped';
      }
    }
  }

  function forkVis(fork, fromName, mine) {
    const base = reached(RANK[fork.from]);
    const next = reached(nextRank(fork));
    return vis([{ key: 'went', label: `더 나아감 ${next}명` }, { key: 'stopped', label: `${fromName}에서 멈춤 ${base - next}명` },
      { key: 'earlier', label: `그 전에 멈춤 ${A - base}명` }], mine,
    (p) => (RANK[p.education] >= nextRank(fork) ? 'went' : RANK[p.education] >= RANK[fork.from] ? 'stopped' : 'earlier'));
  }

  if (!homeDone && age >= 20) yield* homeFork();

  // ---------- 첫 월급 (25살) ----------
  if (age >= 25) {
    const fp = cohort.firstPay;
    const pay = fp.bySex[sex];
    const grade = fp.eduGroup[my.education];
    yield {
      key: 'first-pay', ...at(25),
      lines: ['스물다섯 살이 되었습니다.', `그해 ${PAY_WHO[grade]} 20대 후반 근로자는 한 달에 평균 ${won(pay[grade].nominal)}을 받았습니다.`],
      events: eventsIn(21, 25),
      stat: `2025년 돈으로 바꾸면 약 ${won(pay[grade].today)}입니다.`,
      visual: { kind: 'bars', title: '그해 20대 후반 근로자 평균 월급',
        items: Object.keys(PAY_SHORT).map((g) => ({ label: PAY_SHORT[g], value: pay[g].nominal, text: won(pay[g].nominal), selected: g === grade })) },
      note: fp.estimated
        ? '2009년 이전은 2009년의 학력별 임금에 그해 1인당 국민소득 비율을 곱해 추정한 값입니다. 학력 간 격차는 2009년 수준으로 가정했습니다.'
        : '출처: 고용노동부 고용형태별근로실태조사 (5인 이상 사업체, 월임금총액)',
    };
  }

  // ---------- 결혼 ----------
  const everMarried = count((p) => p.marital !== 'never');
  if (age >= 20) {
    const pick = yield {
      key: 'fork-marriage', heading: '20살 이후', years: `${Y + 20}년부터`, progress: 20 / age, eraYear: Y + 20,
      lines: ['어른이 되었습니다.', '결혼하고 싶나요?'],
      events: eventsIn(20, 29),
      choice: { options: [{ key: 'yes', label: '결혼하고 싶다' }, { key: 'no', label: '혼자 살겠다' }] },
    };
    const m = mine().marital;
    const ok = pick === 'yes' && rand() < 1 - m.never;
    if (ok) my.marital = pickWeighted({ married: m.married, widowed: m.widowed, divorced: m.divorced }, rand);
    const ma = cohort.marriageAge?.[sex];
    const maNow = cohort.marriageAge?.now;
    const peerLine = ma ? [`당신 또래 ${sex === 'male' ? '남자' : '여자'}들이 한창 결혼하던 ${ma.year}년, 첫 결혼의 평균 나이는 ${ma.age.toFixed(1)}살이었습니다. ${maNow.year}년에는 ${maNow[sex].toFixed(1)}살입니다.`] : [];
    const line = ok ? '당신은 결혼했습니다.'
      : pick === 'yes' ? (final ? '당신은 결혼을 바랐지만, 인연이 닿지 않았습니다.' : '당신은 결혼을 바라지만, 아직 인연이 닿지 않았습니다.')
        : (final ? '당신은 결혼하지 않고 살기로 했습니다.' : '당신은 아직 결혼하지 않았습니다.');
    yield {
      key: 'result-marriage', heading: '20살 이후', years: `${Y + 20}년부터`, progress: 25 / age,
      lines: [line, ...peerLine], events: [],
      stat: `동갑 ${A}명 중 ${everMarried}명이 ${final ? '결혼을 했습니다' : '지금까지 결혼을 했습니다'}.`,
      edu: compare((p) => p.marital !== 'never', '결혼했습니다.'),
      vis: vis([{ key: 'married', label: `결혼함 ${everMarried}명` }, { key: 'never', label: `결혼하지 않음 ${A - everMarried}명` }],
        my.marital === 'never' ? 'never' : 'married', (p) => (p.marital === 'never' ? 'never' : 'married')),
    };
  }

  // ---------- 아이 갈림길 (결혼한 사람만) ----------
  // '낳는다'를 고르면 같은 학력 기혼 동갑의 자녀 수 비율대로, '없이 산다'를 고르면 아이 없이 산다.
  let wantKids = null;
  if (my.marital !== 'never') {
    wantKids = (yield {
      key: 'fork-children', heading: '결혼한 뒤', years: `${Y + 20}년부터`, progress: 27 / age, eraYear: null,
      lines: ['가정을 꾸렸습니다.', '아이를 낳을까요?'],
      events: [],
      choice: { options: [{ key: 'yes', label: '아이를 낳고 싶다' }, { key: 'no', label: '아이 없이 산다' }] },
    }) === 'yes';
    my.children = wantKids ? pickWeighted(cohort.childrenByEdu[my.education], rand) : '0';
  }

  { const d = decade(30); if (d) yield d; }

  // ---------- 아이 ----------
  if (my.marital !== 'never') {
    const k = my.children;
    const kidLine = !wantKids ? '당신은 아이 없이 둘이서 살기로 했습니다.'
      : k !== '0' ? `아이 ${josa(KID_WORD[k], '을', '를')} 낳아 길렀습니다.`
        : cohort.children.incomplete ? '아이를 기다리고 있지만, 아직 아이가 없습니다.' : '아이를 바랐지만, 아이는 생기지 않았습니다.';
    const marriedPeople = alive.filter((p) => p.marital !== 'never');
    const kidCount = (key) => marriedPeople.filter((p) => p.children === key).length;
    const label = (key) => (key === '0' ? '아이 없음' : `아이 ${KID_WORD[key]}`);
    const a = Math.min(35, age);
    yield {
      key: 'children', heading: age >= 35 ? '35살 이후' : `${age}살까지`, years: age >= 35 ? `${Y + 35}년부터` : `${NOW_YEAR}년까지`, progress: a / age,
      lines: [kidLine],
      events: [],
      stat: `결혼한 동갑 ${marriedPeople.length}명 중 ${kidCount(k)}명이 ${k === '0' ? '아이가 없습니다' : `아이 ${josa(KID_WORD[k], '을', '를')} 두었습니다`}.`
        + (cohort.children.incomplete ? ' 아직 아이를 낳을 수 있는 나이라 이 숫자는 앞으로 바뀝니다.' : ''),
      edu: compare((p) => p.children === k, k === '0' ? '아이가 없습니다.' : `아이 ${josa(KID_WORD[k], '을', '를')} 두었습니다.`,
        { within: (p) => p.marital !== 'never', who: '결혼한 동갑' }),
      vis: vis([...['0', '1', '2', '3', '4+'].map((key) => ({ key, label: `${label(key)} ${kidCount(key)}명` })),
        { key: 'single', label: `결혼하지 않음 ${A - marriedPeople.length}명` }],
      k, (p) => (p.marital === 'never' ? 'single' : p.children)),
    };
  }

  // ---------- 집 갈림길 (35살 무렵, 가구주 통계라 35세 이상만) ----------
  let houseWish = null;
  if (cohort.housingByEdu) {
    houseWish = yield {
      key: 'fork-house', heading: '35살 무렵', years: `${Y + 35}년`, progress: 35 / age, eraYear: Y + 35,
      lines: ['서른다섯, 살 집을 정할 때가 되었습니다.', '어떻게 살고 싶나요?'],
      events: [],
      choice: { options: [{ key: 'own', label: '내 집을 산다' }, { key: 'jeonse', label: '전세로 산다' }, { key: 'monthly', label: '월세로 산다' }] },
    };
  }

  for (const a of [40, 50]) { const d = decade(a); if (d) yield d; }

  // ---------- 60살 갈림길: 계속 일할까 (60세 이상만) ----------
  let keepWorking = null;
  if (age >= 60) {
    keepWorking = (yield {
      key: 'fork-work', heading: '60살 이후', years: `${Y + 60}년부터`, progress: 60 / age, eraYear: Y + 60,
      lines: ['환갑이 지났습니다.', '계속 일할까요?'],
      events: [],
      choice: { options: [{ key: 'work', label: '계속 일한다' }, { key: 'rest', label: '일을 내려놓는다' }] },
    }) === 'work';
  }

  for (const a of [60, 70]) { const d = decade(a); if (d) yield d; }

  // ---------- 지금: 일 ----------
  const nowAt = { heading: `${age}살`, years: `${NOW_YEAR}년 기준`, progress: 1 };
  const w = mine().work;
  let workLine = null;
  const workCompare = () => {
    const group = sameEdu();
    if (group.length < 20) return '';
    const working = group.filter((p) => p.work !== 'none').length;
    const same = my.work !== 'none' ? `, 그중 ${group.filter((p) => p.work === my.work).length}명이 ${JOB[my.work].name}입니다.` : '입니다.';
    return `${eduWho()} 동갑 중에서는 ${group.length}명 중 일하는 사람이 ${working}명${same}`;
  };
  if (keepWorking === false) workLine = '당신은 일을 내려놓고 쉬기로 했습니다.';
  else if (rand() < w.working) my.work = pickWeighted(w.occupations, rand);
  else if (keepWorking) workLine = '당신은 일을 계속하고 싶었지만, 일자리를 찾지 못했습니다.';
  {
    const working = count((p) => p.work !== 'none');
    const jobCount = (k) => count((p) => p.work === k);
    const top = Object.keys(JOB).sort((a, b) => jobCount(b) - jobCount(a));
    const shown = [...new Set([...top.slice(0, 4), ...(my.work !== 'none' ? [my.work] : [])])];
    const restCount = working - shown.reduce((a, k) => a + jobCount(k), 0);
    yield {
      key: 'now-work', ...nowAt,
      lines: [workLine ?? (my.work === 'none' ? '지금 당신은 일을 하지 않습니다.' : `지금 당신은 ${JOB[my.work].line}.`)],
      events: eventsIn(0, 200), // 앞 장면에 들어가지 못한 사건 (예: 30살이 안 된 사람의 최근 사건)
      stat: `동갑 ${A}명 중 ${working}명이 지금 일하고 있습니다. 가장 많은 일은 ${JOB[top[0]].name}입니다.`
        + (age >= 70 ? ' (70세 이상은 한 구간으로 묶인 통계라 실제보다 낮게 나올 수 있습니다.)' : ''),
      edu: workCompare(),
      vis: visNow([...shown.map((k) => ({ key: k, label: `${JOB[k].name} ${jobCount(k)}명` })),
        ...(restCount > 0 ? [{ key: 'rest', label: `그 밖의 일 ${restCount}명` }] : []),
        { key: 'none', label: `일하지 않음 ${A - working}명` }],
      my.work, (p) => (p.work === 'none' || shown.includes(p.work) ? p.work : 'rest')),
    };
  }

  // ---------- 지금: 살림 (가구 단위 평균, 가계금융복지조사) ----------
  if (finance) {
    const group = finance.eduGroup[my.education];
    const byEdu = finance.byEdu[group];
    const byAge = finance.byAge[FINANCE_AGE(age)];
    yield {
      key: 'now-money', ...nowAt,
      lines: ['같은 학력과 나이대의 가구 평균으로 살림을 살펴봅니다.'],
      events: [],
      stat: '',
      visual: { kind: 'cards', title: '가구 평균으로 본 살림', items: [
        { label: FINANCE_EDU_LINE[group], income: money(byEdu.income), netWorth: money(byEdu.netWorth) },
        { label: `${FINANCE_AGE(age)} 가구`, income: money(byAge.income), netWorth: money(byAge.netWorth) },
      ] },
      note: `출처: ${finance.source}`,
    };
  }

  // ---------- 지금: 집 (가구주 기준 통계라 35세 이상만) ----------
  if (cohort.housingByEdu) {
    const h = cohort.housingByEdu[my.education];
    my.housing = pickWeighted(h, rand);
    const houseCount = (k) => count((p) => p.housing === k);
    yield {
      key: 'now-home', ...nowAt,
      lines: [houseLine(houseWish, my.housing)],
      events: [],
      stat: `당신 또래가 꾸린 가구 100곳 중 ${Math.round(cohort.housing.own * 100)}곳이 자기 집에 삽니다.`,
      edu: `${eduWho()} 사람의 가구는 100곳 중 ${Math.round(h.own * 100)}곳이 자기 집입니다.`,
      note: '같은 나이 안에서 학력에 따른 차이를 추정한 값입니다.',
      vis: visNow(Object.keys(HOUSE_NAME).map((k) => ({ key: k, label: `${HOUSE_NAME[k]} ${houseCount(k)}명` })), my.housing, (p) => p.housing),
    };
  }

  // ---------- 지금 ----------
  const m = (k) => count((p) => p.marital === k);
  const nowLine = {
    married: '지금 당신 곁에는 배우자가 있습니다.',
    widowed: '당신은 배우자를 먼저 떠나보냈습니다.',
    divorced: '당신은 이혼했고, 지금은 배우자가 없습니다.',
    never: final ? '당신은 결혼하지 않은 채 자신의 삶을 꾸려 왔습니다.' : '당신의 이야기는 아직 쓰이는 중입니다.',
  }[my.marital];
  yield {
    key: 'now', heading: `${age}살`, years: `${NOW_YEAR}년 기준`, progress: 1,
    lines: [nowLine, ...lifeLines(cohort, sex)], events: [],
    note: cohort.life ? `기대여명은 통계청 ${cohort.life.year}년 생명표의 같은 나이·성별 평균입니다.` : '',
    stat: `그해 태어난 1,000명 중 ${TOTAL - A}명은 2025년 한국에 없습니다. 세상을 떠났거나 멀리 떠났습니다. 당신은 남아 있는 ${A}명 가운데 한 명입니다.`
      + (m('divorced') ? ` 동갑 중 이혼한 사람은 ${m('divorced')}명입니다.` : ''),
    edu: m('divorced') ? compare((p) => p.marital === 'divorced', '이혼했습니다.') : '',
    vis: visNow([{ key: 'married', label: `배우자와 함께 ${m('married')}명` }, { key: 'widowed', label: `사별 ${m('widowed')}명` },
      { key: 'divorced', label: `이혼 ${m('divorced')}명` }, { key: 'never', label: `결혼하지 않음 ${m('never')}명` }],
    my.marital, (p) => p.marital),
  };

  return { summary: summarize(Y, my, final), my };
}

// 출생성비 (1970년부터): 자연스러운 출생성비는 여아 100명당 남아 105명 안팎이다
function sexRatioLine(f) {
  if (!f.sexRatio) return [];
  const r = f.sexRatio.toFixed(1);
  return [`여자 아기 100명이 태어날 때 남자 아기는 ${r}명 태어났습니다.${f.sexRatio >= 110 ? ' 자연스러운 비율(105명 안팎)보다 훨씬 많았습니다.' : ''}`];
}

// 남은 시간 (생명표)
function lifeLines(cohort, sex) {
  const l = cohort.life;
  if (!l) return [];
  const lines = [`${cohort.age}살인 당신 또래 ${sex === 'male' ? '남자' : '여자'}에게 남은 시간은 평균 ${Math.round(l.remaining[sex])}년입니다.`];
  if (l.atBirth) lines.push(`당신이 태어난 해의 기대수명은 ${Math.round(l.atBirth)}살이었습니다. 지금 태어나는 아기는 ${Math.round(l.atBirthNow)}살입니다.`);
  return lines;
}

function summarize(Y, my, final) {
  const parts = [`${Y}년에 태어난 나는`];
  if (my.education === 'none') parts.push('학교에 다니지 못했고,');
  else {
    const name = schoolName(my.education, Y);
    parts.push(my.status === 'enrolled' ? `${name}에 다니고 있고,` : my.status === 'dropped' ? `${josa(name, '을', '를')} 다니다 그만두었고,` : `${name}까지 다녔고,`);
  }
  if (my.region) {
    const region = REGION_NAME[my.region];
    parts.push(my.birthplace === 'home' ? `고향 ${josa(region, '을', '를')} 지키며 살고,` : `고향을 떠나 ${region}에 살고,`);
  }
  if (my.marital === 'never') parts.push(final ? '결혼하지 않았고,' : '아직 결혼하지 않았고,');
  else parts.push(my.children === '0' ? '결혼했고 아이는 없고,' : `결혼해 아이 ${josa(KID_WORD[my.children], '을', '를')} 길렀고,`);
  parts.push(my.work === 'none' ? '지금은 일하지 않는다.' : `지금은 ${JOB[my.work].short}.`);
  return parts.join(' ');
}

// ---------- 나와 같은 길 ----------
// 동갑 1,000명 중 나와 같은 조건을 하나씩 더해 가며 몇 명이 남는지 센다.
export function samePath(people, my) {
  const eduOf = (e) => (RANK[e] >= RANK.master ? 'master+' : e);
  const left = (p) => (p.birthplace === 'home' ? 'home' : p.birthplace === 'abroad' ? 'abroad' : 'left');
  const steps = [['동갑 1,000명', () => true]];
  steps.push([my.education === 'none' ? '학교에 다니지 못한 사람' : '학력이 같은 사람', (p) => eduOf(p.education) === eduOf(my.education)]);
  if (my.region) steps.push([my.birthplace === 'home' ? '그중 고향에 남은 사람' : '그중 고향을 떠난 사람', (p) => left(p) === left(my)]);
  steps.push([my.marital === 'never' ? '그중 결혼하지 않은 사람' : '그중 결혼한 사람', (p) => (p.marital === 'never') === (my.marital === 'never')]);
  if (my.marital !== 'never') steps.push([my.children === '0' ? '그중 아이가 없는 사람' : `그중 아이가 ${KID_WORD[my.children]}인 사람`, (p) => p.children === my.children]);
  steps.push([my.work === 'none' ? '그중 지금 일하지 않는 사람' : `그중 ${JOB[my.work].name}인 사람`, (p) => p.work === my.work]);
  if (my.housing) steps.push([`그중 ${HOUSE_NAME[my.housing]}에 사는 사람`, (p) => p.housing === my.housing]);
  let group = people.filter((p) => p.alive);
  return steps.map(([label, pred], i) => {
    if (i === 0) return { label, count: people.length };
    group = group.filter(pred);
    return { label, count: group.length };
  });
}

// ---------- 같은 선택으로 다시 산다면 ----------
// picks: 장면 키 → 고른 선택지. 같은 선택으로 n번 다시 살아 보고, 결과가 얼마나 갈리는지 센다.
export function sameChoices(args, picks, my, n = 100, seeded) {
  const people = simulate(args.cohort, args.birthYear, args.sex);
  const runs = [];
  for (let i = 0; i < n; i++) {
    const life = playThrough({ ...args, people, rand: seeded(i + 1) },
      (s) => (s.choice.options.some((o) => o.key === picks[s.key]) ? picks[s.key] : s.choice.options[0].key));
    runs.push(life);
  }
  const same = (f) => runs.filter((r) => f(r.my) === f(my)).length;
  const rows = [
    ['학력', same((m) => m.education)],
    ['결혼', same((m) => m.marital === 'never')],
  ];
  if (my.marital !== 'never') rows.push(['아이 수', same((m) => m.children)]);
  if (my.region) rows.push(['고향을 떠났는지', same((m) => m.birthplace === 'home')]);
  rows.push(['하는 일', same((m) => m.work)]);
  return {
    n,
    rows: rows.map(([label, count]) => ({ label, count })),
    identical: runs.filter((r) => r.summary === summarize(args.birthYear, my, args.cohort.bySex[args.sex].marital.final)).length,
    distinct: new Set(runs.map((r) => r.summary)).size,
  };
}

// 정해진 전략으로 끝까지 살아 본다 (테스트용)
export function playThrough(args, choose) {
  const { steps } = startLife(args);
  const seen = [];
  let res = steps.next();
  while (!res.done) {
    seen.push(res.value);
    res = steps.next(res.value.choice ? choose(res.value) : undefined);
  }
  return { scenes: seen, ...res.value };
}

// ---------- 다른 선택을 했다면 ----------
// 내 학력과 다른 학력(대학교 이상이면 고등학교, 아니면 대학교)의 동갑을 같은 출생연도·성별 통계로 비교한다.
export function compareEducation(cohort, birthYear, sex, mine) {
  const other = RANK[mine] >= RANK.university ? 'high' : 'university';
  const who = (l) => (l === 'none' ? '학교에 못 간' : `${schoolName(l, birthYear)}까지 다닌`);
  const pct = (v) => `${Math.round(v * 100)}%`;
  const by = cohort.bySex[sex].byEdu;
  const rows = [
    ['지금 일하는 사람', (l) => pct(by[l].work.working)],
    ['일하는 사람 중 전문직', (l) => pct(by[l].work.occupations.professional)],
    ['결혼한 적 있는 사람', (l) => pct(1 - by[l].marital.never)],
    ['이혼한 사람', (l) => pct(by[l].marital.divorced)],
  ];
  if (cohort.housingByEdu) rows.push(['자기 집에 사는 가구', (l) => pct(cohort.housingByEdu[l].own)]);
  const pay = cohort.firstPay.bySex[sex];
  rows.push(['25살 무렵 월급 (지금 돈)', (l) => won(pay[cohort.firstPay.eduGroup[l]].today)]);
  const short = (l) => (l === 'none' ? '학교 못 감' : schoolName(l, birthYear));
  return {
    mine: who(mine), other: who(other), mineShort: short(mine), otherShort: short(other),
    rows: rows.map(([label, f]) => ({ label, mine: f(mine), other: f(other) })),
    note: '같은 출생연도·성별 동갑의 2025년 통계입니다. 학력이 원인이라는 뜻은 아니고, 함께 나타나는 경향입니다.',
  };
}
