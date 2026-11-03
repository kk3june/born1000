import { simulate, TOTAL } from './simulate.mjs';

const [cohorts, events] = await Promise.all([
  fetch('data/cohorts.json').then((r) => r.json()),
  fetch('data/events.json').then((r) => r.json()),
]);

const COLS = 25;
const ROWS = TOTAL / COLS;
const ROW_GAP = 0.2; // 원고지 줄 사이 여백 (칸 크기 대비)
const STEP_NAMES = ['태어남', '지금', '배움', '결혼', '자녀'];
const SEX_WORD = { all: '', female: '여자 ', male: '남자 ' };

const EDU = [
  ['none', '학교에 가지 못함', 0.08],
  ['elementary', '초등학교', 0.22],
  ['middle', '중학교', 0.38],
  ['high', '고등학교', 0.55],
  ['college', '전문대', 0.7],
  ['university', '대학교', 0.86],
  ['grad', '대학원', 1],
];
const MARITAL = [['married', '배우자와 함께'], ['widowed', '배우자를 먼저 보냄'], ['divorced', '이혼'], ['never', '결혼하지 않음']];
const KIDS = [['0', '아이 없음'], ['1', '하나'], ['2', '둘'], ['3', '셋'], ['4+', '넷 이상'], ['never', '결혼하지 않음']];
const KID_WORD = { 1: '하나', 2: '둘', 3: '셋', '4+': '넷 이상' };

const $ = (id) => document.getElementById(id);
const fmt = (n) => n.toLocaleString('ko-KR');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- 상태 ----------
const params = new URLSearchParams(location.search);
const state = {
  year: cohorts[params.get('y')] ? +params.get('y') : 1958,
  sex: ['all', 'female', 'male'].includes(params.get('s')) ? params.get('s') : 'all',
  step: 0,
  people: [],
  marks: [],
};

// ---------- 칸 표시 ----------
function drawMark(ctx, mark, x, y, s, ink, faint) {
  const cx = x + s / 2;
  const cy = y + s / 2;
  const circle = (r) => { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); };
  ctx.fillStyle = ink;
  ctx.strokeStyle = ink;
  const [kind, value] = mark.split(':');

  if (kind === 'born' || kind === 'here') { circle(s * 0.26); ctx.fill(); return; }
  if (kind === 'gone') { ctx.globalAlpha = 0.18; circle(s * 0.12); ctx.fill(); ctx.globalAlpha = 1; return; }
  if (kind === 'edu') {
    ctx.globalAlpha = EDU.find(([k]) => k === value)[2];
    const p = s * 0.16;
    ctx.fillRect(x + p, y + p, s - 2 * p, s - 2 * p);
    ctx.globalAlpha = 1;
    return;
  }
  if (kind === 'mar') {
    ctx.lineWidth = Math.max(1, s * 0.09);
    if (value === 'married') { circle(s * 0.28); ctx.fill(); }
    if (value === 'widowed') { circle(s * 0.24); ctx.stroke(); }
    if (value === 'divorced') { ctx.beginPath(); ctx.arc(cx, cy, s * 0.28, Math.PI / 2, Math.PI * 1.5); ctx.fill(); }
    if (value === 'never') { circle(s * 0.1); ctx.fill(); }
    return;
  }
  if (kind === 'kid') {
    if (value === 'never') { ctx.fillStyle = faint; circle(s * 0.08); ctx.fill(); return; }
    if (value === '0') { ctx.fillRect(cx - s * 0.22, cy - s * 0.04, s * 0.44, Math.max(1, s * 0.08)); return; }
    const n = value === '4+' ? 4 : +value;
    const spots = [[-1, -1], [1, 1], [1, -1], [-1, 1]];
    for (let i = 0; i < n; i++) {
      ctx.beginPath();
      ctx.arc(cx + spots[i][0] * s * 0.2, cy + spots[i][1] * s * 0.2, s * 0.11, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function markFor(person, step) {
  if (step === 0) return 'born';
  if (!person.alive) return 'gone';
  if (step === 1) return 'here';
  if (step === 2) return `edu:${person.education === 'master' || person.education === 'doctor' ? 'grad' : person.education}`;
  if (step === 3) return `mar:${person.marital}`;
  return `kid:${person.marital === 'never' ? 'never' : person.children}`;
}

// ---------- 원고지 그리기 ----------
const canvas = $('grid');
const ctx = canvas.getContext('2d');
const colors = () => {
  const cs = getComputedStyle(document.documentElement);
  return { paper: cs.getPropertyValue('--paper').trim(), rule: cs.getPropertyValue('--rule').trim(),
    ink: cs.getPropertyValue('--ink').trim(), faint: cs.getPropertyValue('--ink-faint').trim() };
};

function layout() {
  const width = canvas.parentElement.clientWidth;
  const s = Math.floor(width / COLS);
  const rowH = s * (1 + ROW_GAP);
  const dpr = devicePixelRatio || 1;
  canvas.width = s * COLS * dpr;
  canvas.height = Math.ceil(rowH * ROWS + s * ROW_GAP) * dpr;
  canvas.style.width = `${s * COLS}px`;
  canvas.style.height = `${canvas.height / dpr}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { s, rowH };
}

let geo = layout();

function paint(marksFor) {
  const { s, rowH } = geo;
  const c = colors();
  ctx.fillStyle = c.paper;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = c.rule;
  ctx.lineWidth = 1;
  for (let r = 0; r < ROWS; r++) {
    const y = s * ROW_GAP + r * rowH;
    ctx.strokeRect(0.5, y + 0.5, s * COLS - 1, s);
    for (let col = 1; col < COLS; col++) {
      ctx.beginPath();
      ctx.moveTo(col * s + 0.5, y);
      ctx.lineTo(col * s + 0.5, y + s);
      ctx.stroke();
    }
  }
  for (let i = 0; i < TOTAL; i++) {
    const x = (i % COLS) * s;
    const y = s * ROW_GAP + Math.floor(i / COLS) * rowH;
    drawMark(ctx, marksFor(i), x, y, s, c.ink, c.faint);
  }
}

// 칸이 하나씩 바뀌는 순간 (이 화면의 유일한 자동 움직임)
const ORDER = Array.from({ length: TOTAL }, (_, i) => ((i * 7919) % TOTAL) / TOTAL);
let anim = 0;
function transition(next) {
  const prev = state.marks;
  state.marks = next;
  cancelAnimationFrame(anim);
  if (reduceMotion || prev.length === 0) { paint((i) => next[i]); return; }
  const start = performance.now();
  const DURATION = 900;
  const frame = (now) => {
    const t = (now - start) / DURATION;
    paint((i) => (t >= ORDER[i] ? next[i] : prev[i]));
    if (t < 1) anim = requestAnimationFrame(frame);
  };
  anim = requestAnimationFrame(frame);
}

// ---------- 이야기 ----------
function count(list, key) {
  return list.reduce((o, p) => ((o[p[key]] = (o[p[key]] ?? 0) + 1), o), {});
}

function story() {
  const { year: y, sex, step, people } = state;
  const c = cohorts[y];
  const alive = people.filter((p) => p.alive);
  const A = alive.length;
  const who = `${SEX_WORD[sex]}1,000명`;

  if (step === 0) {
    const born = c.births.source.startsWith('UN')
      ? `약 ${fmt(Math.round(c.births.count / 10000))}만 명` // 1970년 이전은 UN 추정치라 어림수로
      : `${fmt(c.births.count)}명`;
    return { line: `${y}년, 이 땅에서 ${born}이 태어났습니다.`,
      sub: `그중 ${who}을 이 원고지에 옮겨 적었습니다. 한 칸이 한 사람입니다.`, ages: [0, 5], legend: [] };
  }
  if (step === 1) {
    return { line: `그중 ${A}명이 지금 한국에 살고 있습니다.`,
      sub: `나머지 ${TOTAL - A}명은 세상을 떠났거나 해외로 떠났습니다. 이제부터는 남아 있는 ${A}명의 이야기입니다.`,
      ages: null, legend: [['here', `지금 한국에 있음 ${A}명`], ['gone', `지금 한국에 없음 ${TOTAL - A}명`]] };
  }
  if (step === 2) {
    const n = count(alive, 'education');
    n.grad = (n.master ?? 0) + (n.doctor ?? 0);
    const [topKey, topLabel] = EDU.reduce((best, e) => ((n[e[0]] ?? 0) > (n[best[0]] ?? 0) ? e : best));
    const uni = (n.university ?? 0) + n.grad;
    const low = (n.none ?? 0) + (n.elementary ?? 0);
    const studying = c.age < 30 ? ' 아직 학교에 다니는 사람도 포함돼 있습니다.' : '';
    return { line: `가장 많은 ${n[topKey]}명이 ${topLabel}까지 다녔습니다.`,
      sub: `대학교 이상을 다닌 사람은 ${uni}명, 초등학교까지만 다녔거나 학교에 가지 못한 사람은 ${low}명입니다.${studying}`,
      ages: [6, 19], legend: EDU.filter(([k]) => n[k]).map(([k, label]) => [`edu:${k}`, `${label} ${n[k]}명`]) };
  }
  if (step === 3) {
    const n = count(alive, 'marital');
    const g = (k) => n[k] ?? 0;
    const final = c.bySex[sex].marital.final;
    const line = final ? `${g('married')}명이 지금 배우자와 함께 삽니다.` : `${g('never')}명은 아직 결혼하지 않았습니다.`;
    const sub = final
      ? `${g('widowed')}명은 배우자를 먼저 보냈고, ${g('divorced')}명은 이혼했으며, ${g('never')}명은 결혼하지 않았습니다.`
      : `${g('married')}명은 배우자와 함께 살고, ${g('divorced')}명은 이혼했습니다.`;
    return { line, sub, ages: [20, 34],
      legend: MARITAL.filter(([k]) => n[k]).map(([k, label]) => [`mar:${k}`, `${label} ${n[k]}명`]) };
  }
  const married = alive.filter((p) => p.marital !== 'never');
  const n = count(married, 'children');
  const top = Object.entries(n).sort((a, b) => b[1] - a[1])[0];
  const line = top[0] === '0'
    ? `결혼한 ${married.length}명 중 ${top[1]}명이 아이를 낳지 않았습니다.`
    : `결혼한 ${married.length}명 중 ${top[1]}명이 아이 ${KID_WORD[top[0]]}을 낳았습니다.`;
  const many = (n['3'] ?? 0) + (n['4+'] ?? 0);
  const sub = c.children.incomplete
    ? '아직 아이를 낳을 수 있는 나이라, 이 숫자는 앞으로 바뀝니다.'
    : `셋 이상 낳은 사람은 ${many}명, 낳지 않은 사람은 ${n['0'] ?? 0}명입니다.`;
  const kids = { ...n, never: A - married.length };
  return { line, sub, ages: [25, 45],
    legend: KIDS.filter(([k]) => kids[k]).map(([k, label]) => [`kid:${k}`, `${label} ${kids[k]}명`]) };
}

function render() {
  const s = story();
  $('line').textContent = s.line;
  $('sub').textContent = s.sub;

  $('steps').replaceChildren(...STEP_NAMES.map((name, i) => {
    const li = document.createElement('li');
    li.textContent = name;
    if (i === state.step) li.setAttribute('aria-current', 'step');
    return li;
  }));

  const list = s.ages ? events.filter((e) => e.year >= state.year
    && e.year - state.year >= s.ages[0] && e.year - state.year <= s.ages[1]) : [];
  $('events').replaceChildren(...list.map((e) => {
    const li = document.createElement('li');
    const b = document.createElement('b');
    b.textContent = `${e.year - state.year}살`;
    li.append(b, e.title + (e.detail ? `. ${e.detail}` : ''));
    return li;
  }));
  $('events').hidden = list.length === 0;

  const c = colors();
  $('legend').replaceChildren(...s.legend.map(([mark, label]) => {
    const span = document.createElement('span');
    const sw = document.createElement('canvas');
    sw.width = sw.height = 28;
    drawMark(sw.getContext('2d'), mark, 0, 0, 28, c.ink, c.faint);
    span.append(sw, label);
    return span;
  }));

  $('prev').disabled = state.step === 0;
  $('next').hidden = state.step === STEP_NAMES.length - 1;
  $('share').hidden = state.step !== STEP_NAMES.length - 1;

  transition(state.people.map((p) => markFor(p, state.step)));
}

function reset() {
  state.people = simulate(cohorts[state.year], state.year, state.sex);
  state.step = 0;
  state.marks = [];
  history.replaceState(null, '', `?y=${state.year}&s=${state.sex}`);
  $('year').value = state.year;
  document.querySelectorAll('.sex button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.sex === state.sex));
  render();
}

// ---------- 공유 ----------
const summary = () => {
  const A = state.people.filter((p) => p.alive).length;
  return `${state.year}년에 태어난 ${SEX_WORD[state.sex]}1,000명 중 ${A}명이 지금 한국에 살고 있습니다.`;
};
const toast = (msg) => { $('toast').textContent = msg; };

$('send').addEventListener('click', async () => {
  const url = `${location.origin}${location.pathname}?y=${state.year}&s=${state.sex}`;
  const text = `${summary()} 엄마 아빠가 태어난 해에는 어땠는지 확인해 보세요.`;
  if (navigator.share) {
    try { await navigator.share({ title: '그해 태어난 1,000명', text, url }); } catch { /* 사용자가 취소 */ }
    return;
  }
  await navigator.clipboard.writeText(`${text}\n${url}`);
  toast('링크를 복사했습니다. 카카오톡 대화창에 붙여 넣어 보내세요.');
});

$('card').addEventListener('click', async () => {
  await document.fonts.ready;
  const W = 1080;
  const H = 1350;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d');
  const c = colors();
  g.fillStyle = c.paper;
  g.fillRect(0, 0, W, H);

  g.fillStyle = c.ink;
  g.font = '800 64px Hahmlet';
  g.fillText(`${state.year}년에 태어난`, 80, 150);
  g.fillText(`${SEX_WORD[state.sex]}1,000명`, 80, 235);

  // 카드에서는 원고지를 40칸 × 25줄로 눕혀 배치한다
  const CARD_COLS = 40;
  const s = 23;
  const rowH = s * (1 + ROW_GAP);
  const ox = (W - s * CARD_COLS) / 2;
  const oy = 300;
  g.strokeStyle = c.rule;
  g.lineWidth = 1.5;
  for (let r = 0; r < TOTAL / CARD_COLS; r++) {
    for (let col = 0; col < CARD_COLS; col++) g.strokeRect(ox + col * s, oy + r * rowH, s, s);
  }
  state.people.forEach((p, i) => {
    const x = ox + (i % CARD_COLS) * s;
    const y = oy + Math.floor(i / CARD_COLS) * rowH;
    drawMark(g, p.alive ? 'here' : 'gone', x, y, s, c.ink, c.faint);
  });

  const A = state.people.filter((p) => p.alive).length;
  g.fillStyle = c.ink;
  g.font = '600 46px Hahmlet';
  g.fillText(`${A}명이 지금 한국에 살고 있습니다.`, 80, 1180);
  g.font = '400 30px "IBM Plex Sans KR"';
  g.fillStyle = c.faint;
  g.fillText('통계청·UN 자료로 옮겨 적은 그해 태어난 1,000명', 80, 1260);

  const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
  const file = new File([blob], `born1000-${state.year}.png`, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], text: summary() }); } catch { /* 사용자가 취소 */ }
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = file.name;
  a.click();
  URL.revokeObjectURL(a.href);
  toast('결과 이미지를 저장했습니다.');
});

// ---------- 조작 ----------
const sel = $('year');
for (let y = 1950; y <= 2000; y++) sel.append(new Option(String(y), String(y)));
sel.addEventListener('change', () => { state.year = +sel.value; reset(); });
document.querySelectorAll('.sex button').forEach((b) => b.addEventListener('click', () => { state.sex = b.dataset.sex; reset(); }));
$('next').addEventListener('click', () => { state.step = Math.min(state.step + 1, STEP_NAMES.length - 1); toast(''); render(); });
$('prev').addEventListener('click', () => { state.step = Math.max(state.step - 1, 0); toast(''); render(); });
addEventListener('resize', () => { geo = layout(); paint((i) => state.marks[i]); });

reset();
