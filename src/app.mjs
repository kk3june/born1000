import { startLife, NOW_YEAR, compareEducation, samePath, sameChoices } from './life.mjs';
import { TOTAL } from './simulate.mjs';
import { seededRandom, replayLife } from './share.mjs';
import { illustration, KIND_NAME } from './illustrations.mjs';

const [cohorts, events, finance, military, era] = await Promise.all([
  fetch('data/cohorts.json').then((r) => r.json()),
  fetch('data/events.json').then((r) => r.json()),
  fetch('data/finance.json').then((r) => r.json()),
  fetch('data/military.json').then((r) => r.json()),
  fetch('data/era.json').then((r) => r.json()),
]);

const $ = (id) => document.getElementById(id);
const screens = { start: $('start'), life: $('life'), end: $('end') };
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const css = getComputedStyle(document.documentElement);
const color = (v) => css.getPropertyValue(v).trim();

// ---------- 상태 ----------
const params = new URLSearchParams(location.search);
const state = {
  year: cohorts[params.get('y')] ? +params.get('y') : 1960,
  sex: ['female', 'male'].includes(params.get('s')) ? params.get('s') : 'random',
  life: null, // { people, meIndex, steps }
  scene: null,
  result: null, // { summary, my }
  nowStat: '',
  seed: null,
  actualSex: null,
  choices: [],
  picks: {}, // 장면 키 → 고른 선택지 (같은 선택으로 다시 살아 보기용)
};

function show(name) {
  for (const [key, el] of Object.entries(screens)) el.hidden = key !== name;
  scrollTo(0, 0);
}

// ---------- 시작 ----------
const select = $('year');
for (let y = 1950; y <= 2000; y++) select.append(new Option(`${y}년`, String(y)));
select.value = String(state.year);
// 마지막 화면: 결말(2025년 한국에 사는 동갑 수)을 밝힌다
function paintPreview(box, count) {
  const here = Math.round(cohorts[state.year].aliveRatio * TOTAL);
  $(box).style.setProperty('--ratio', `${here / 10}%`);
  $(count).textContent = `${here}명`;
}
// 시작 화면: 결말 대신 그해 합계출산율을 보여 준다 (링은 가장 높았던 해 대비)
const MAX_TFR = Math.max(...Object.values(cohorts).map((c) => c.family.tfr));
const tfrText = (v) => `${v.toFixed(1)}명`;
function paintStart() {
  const { tfr, tfrNow } = cohorts[state.year].family;
  $('startPreview').style.setProperty('--ratio', `${(tfr / MAX_TFR) * 100}%`);
  $('previewCount').textContent = tfrText(tfr);
  $('previewNow').textContent = `의 아이를 낳았습니다. ${NOW_YEAR}년에는 ${tfrText(tfrNow)}입니다.`;
}
paintStart();
select.addEventListener('change', () => { state.year = +select.value; paintStart(); });

const segment = document.querySelectorAll('.segment button');
const paintSex = () => segment.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sex === state.sex)));
segment.forEach((b) => b.addEventListener('click', () => { state.sex = b.dataset.sex; paintSex(); }));
paintSex();

function live() {
  const sex = state.sex === 'random' ? (Math.random() < 0.5 ? 'female' : 'male') : state.sex;
  state.seed = crypto.getRandomValues(new Uint32Array(1))[0];
  state.actualSex = sex;
  state.choices = [];
  state.picks = {};
  state.life = startLife({ cohort: cohorts[state.year], birthYear: state.year, sex, events, finance, military, rand: seededRandom(state.seed) });
  history.replaceState(null, '', `?y=${state.year}&s=${state.sex}`);
  show('life'); // 화면이 보여야 무리 크기를 잴 수 있다
  crowd.reset(state.life.people.length);
  advance();
}
$('begin').addEventListener('click', live);

// 다음 장면으로. 갈림길이면 고른 값을 넘긴다.
function advance(pick) {
  if (state.scene?.choice) { state.choices.push(pick); state.picks[state.scene.key] = pick; }
  const res = state.life.steps.next(pick);
  if (res.done) { state.result = res.value; showEnd(); return; }
  state.scene = res.value;
  if (state.scene.key === 'now') state.nowStat = state.scene.stat;
  renderScene();
}

// ---------- 동갑 1,000명 무리 ----------
// 무리별로 점을 모아 배치하고, 장면이 바뀌면 점들이 새 자리로 움직인다.
const crowd = (() => {
  const canvas = $('crowd');
  const ctx = canvas.getContext('2d');
  const COLS = 40;
  let pos = []; // 지금 자리 [x칸, y칸]
  let from = [];
  let to = [];
  let style = []; // 'mine' | 'other' | 'gone'
  let me = -1;
  let anim = 0;
  let cell = 8;

  // 범례와 가장자리가 맞도록 화면 너비를 꽉 채운다 (칸 크기는 소수 허용)
  function size() {
    const width = canvas.parentElement.clientWidth;
    cell = width / COLS;
    const dpr = devicePixelRatio || 1;
    const height = cell * Math.ceil(TOTAL / COLS);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function draw() {
    ctx.fillStyle = color('--paper');
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const ink = color('--ink');
    const soft = color('--ink-soft');
    const rule = color('--rule');
    const r = cell * 0.32;
    pos.forEach(([x, y], i) => {
      if (i === me) return;
      const cx = (x + 0.5) * cell;
      const cy = (y + 0.5) * cell;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      if (style[i] === 'gone') { ctx.strokeStyle = rule; ctx.lineWidth = 1; ctx.stroke(); return; }
      ctx.fillStyle = style[i] === 'mine' ? ink : soft;
      ctx.globalAlpha = style[i] === 'mine' ? 1 : 0.35;
      ctx.fill();
      ctx.globalAlpha = 1;
    });
    // 당신은 맨 위에, 조금 크게
    const [x, y] = pos[me];
    ctx.beginPath();
    ctx.arc((x + 0.5) * cell, (y + 0.5) * cell, cell * 0.55, 0, Math.PI * 2);
    ctx.fillStyle = color('--seal');
    ctx.fill();
  }

  function layout(v, people, meIndex) {
    const order = v.groups.map((g) => g.key);
    const groupOf = people.map((p, i) => (i === meIndex ? v.mine : v.of(p)));
    const idx = people.map((_, i) => i).sort((a, b) => order.indexOf(groupOf[a]) - order.indexOf(groupOf[b]) || a - b);
    const next = [];
    idx.forEach((personIndex, k) => { next[personIndex] = [k % COLS, Math.floor(k / COLS)]; });
    style = groupOf.map((g) => (g === 'gone' ? 'gone' : g === v.mine ? 'mine' : 'other'));
    return next;
  }

  return {
    reset(n) {
      size();
      pos = Array.from({ length: n }, (_, i) => [i % COLS, Math.floor(i / COLS)]);
      style = Array(n).fill('mine');
      me = state.life.meIndex;
      draw();
    },
    update(v) {
      to = layout(v, state.life.people, state.life.meIndex);
      from = pos.map((p) => [...p]);
      cancelAnimationFrame(anim);
      if (reduceMotion) { pos = to; draw(); return; }
      const start = performance.now();
      const DURATION = 800;
      const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
      const frame = (now) => {
        const t = Math.min(1, (now - start) / DURATION);
        const e = ease(t);
        pos = from.map(([x0, y0], i) => [x0 + (to[i][0] - x0) * e, y0 + (to[i][1] - y0) * e]);
        draw();
        if (t < 1) anim = requestAnimationFrame(frame);
      };
      anim = requestAnimationFrame(frame);
    },
    redraw() { size(); draw(); },
  };
})();

addEventListener('resize', () => { if (!screens.life.hidden) crowd.redraw(); });

function renderLegend(v) {
  const counts = Object.fromEntries(v.groups.map((g) => [g.key, 0]));
  state.life.people.forEach((person) => { counts[v.of(person)]++; });
  $('distribution').replaceChildren(...v.groups.map((g) => {
    const bar = document.createElement('span');
    bar.style.width = `${counts[g.key] / 10}%`;
    bar.className = g.key === v.mine ? 'mine' : g.key === 'gone' ? 'gone' : '';
    return bar;
  }));
  const mine = v.groups.find((g) => g.key === v.mine);
  $('spotlight').textContent = `${mine.label.replace(/ \d+명$/, '')} · ${counts[v.mine]}명`;
  const swatch = (key) => {
    if (key === 'gone') return `border:1px solid ${color('--rule')}`;
    return key === v.mine ? `background:${color('--ink')}` : `background:${color('--ink-soft')};opacity:.35`;
  };
  $('legend').replaceChildren(...v.groups.map((g) => {
    const span = document.createElement('span');
    if (g.key === v.mine) span.className = 'mine';
    const i = document.createElement('i');
    i.style.cssText = swatch(g.key);
    span.append(i, g.key === v.mine ? `${g.label} (당신)` : g.label);
    return span;
  }));
}

function renderSceneVisual(visual) {
  const box = $('sceneVisual');
  box.hidden = !visual;
  if (!visual) { box.replaceChildren(); return; }
  const title = Object.assign(document.createElement('h3'), { textContent: visual.title });
  if (visual.kind === 'badge') {
    box.replaceChildren(title, Object.assign(document.createElement('strong'), { className: 'visualBadge', textContent: visual.value }));
    return;
  }
  if (visual.kind === 'bars') {
    const max = Math.max(...visual.items.map((item) => item.value));
    box.replaceChildren(title, ...visual.items.map((item) => {
      const row = document.createElement('div');
      row.className = `visualRow${item.selected ? ' selected' : ''}`;
      const label = document.createElement('div');
      label.className = 'visualLabel';
      label.append(Object.assign(document.createElement('span'), { textContent: item.label }),
        Object.assign(document.createElement('strong'), { textContent: item.text }));
      const track = document.createElement('div');
      track.className = 'visualTrack';
      const fill = document.createElement('span');
      fill.style.width = `${item.value / max * 100}%`;
      track.append(fill);
      row.append(label, track);
      return row;
    }));
    return;
  }
  const cards = document.createElement('div');
  cards.className = 'visualCards';
  cards.replaceChildren(...visual.items.map((item) => {
    const card = document.createElement('div');
    card.className = 'visualCard';
    card.append(Object.assign(document.createElement('b'), { textContent: item.label }),
      Object.assign(document.createElement('span'), { textContent: `연소득 ${item.income}` }),
      Object.assign(document.createElement('span'), { textContent: `순자산 ${item.netWorth}` }));
    return card;
  }));
  box.replaceChildren(title, cards);
}

// ---------- 시대: 나이 타임라인 + 그때와 지금 + 사건 카드 ----------
const el = (tag, cls, text) => Object.assign(document.createElement(tag), cls ? { className: cls } : {}, text != null ? { textContent: text } : {});

// 만 원 단위 → '8,900원', '5,257만 원'
const manwon = (v) => (v < 1 ? `${Math.round(v * 10000).toLocaleString('ko-KR')}원` : `${Math.round(v).toLocaleString('ko-KR')}만 원`);
// 그때 → 지금 변화: 늘었으면 '약 ○배로', 줄었으면 '○% 수준으로'
const times = (a, b) => {
  const x = b / a;
  if (x < 1) return `${Math.round(x * 100)}% 수준으로 줄었습니다`;
  return `약 ${x >= 10 ? Math.round(x).toLocaleString('ko-KR') : x.toFixed(1)}배로 늘었습니다`;
};

function eraCard(year) {
  const now = era.now;
  const rows = [];
  if (era.gni[year] && era.gni[now]) {
    rows.push(['1인당 국민소득', `${manwon(era.gni[year])}`, `${manwon(era.gni[now])}`, times(era.gni[year], era.gni[now])]);
  }
  if (era.cpi[year] && era.cpi[now]) {
    const won = 10000 * (era.cpi[now] / era.cpi[year]);
    rows.push(['물가', '1만 원', `${Math.round(won / 10000).toLocaleString('ko-KR')}만 원`, '그때 1만 원어치 물건을 지금 사려면']);
  }
  if (era.births[year] && era.births[now]) {
    rows.push(['태어난 아기', `${Math.round(era.births[year] / 10000)}만 명`, `${Math.round(era.births[now] / 10000)}만 명`, times(era.births[year], era.births[now])]);
  }
  if (era.lifeExp?.[year] && era.lifeExp[era.lifeExpYear]) {
    rows.push(['기대수명', `${Math.round(era.lifeExp[year])}살`, `${Math.round(era.lifeExp[era.lifeExpYear])}살`, `그해 태어난 아기가 살 것으로 내다본 나이`]);
  }
  if (!rows.length) return null;
  const card = el('article', 'eraCard thenNow');
  card.append(el('p', 'eraKind', '그때와 지금'), el('h3', null, `${year}년 → ${now}년`));
  const table = el('div', 'thenNowRows');
  for (const [label, then, nowText, note] of rows) {
    const row = el('div', 'thenNowRow');
    row.append(el('span', 'tnLabel', label), el('strong', 'tnThen', then), el('span', 'tnArrow', '→'), el('strong', 'tnNow', nowText), el('small', 'tnNote', note));
    table.append(row);
  }
  card.append(table, el('p', 'eraSource', `출처: ${era.source}`));
  return card;
}

function eventCard(e) {
  const card = el('article', `eraCard kind-${e.kind}`);
  const art = el('div', 'eraArt');
  if (e.image) {
    // AI로 만든 사진 이미지. 불러오지 못하면 직접 그린 일러스트로 바꾼다
    const img = Object.assign(document.createElement('img'), { src: e.image, alt: '', decoding: 'async' });
    img.addEventListener('error', () => { art.classList.remove('photo'); art.innerHTML = illustration(e.id); });
    art.classList.add('photo');
    art.append(img, el('span', 'aiMark', 'AI로 만든 이미지'));
  } else {
    art.innerHTML = illustration(e.id); // 우리 코드가 만든 SVG 문자열 (외부 입력 아님)
  }
  card.append(art, el('p', 'eraKind', `${KIND_NAME[e.kind] ?? ''}  ${e.year}년, ${e.age}살`), el('h3', null, e.title));
  if (e.detail) card.append(el('p', 'eraDetail', e.detail));
  return card;
}

// 카드로 다 보여 주지 못한 사건을 한 장에
function moreCard(list) {
  const card = el('article', 'eraCard moreCard');
  card.append(el('p', 'eraKind', '이 무렵의 다른 일들'), el('h3', null, `${list[0].year}~${list.at(-1).year}년`));
  const ul = el('ul', 'moreList');
  for (const e of list) {
    const li = el('li');
    li.append(el('span', 'moreWhen', `${e.year}년 · ${e.age}살`), el('strong', null, e.title), el('small', null, e.detail));
    ul.append(li);
  }
  card.append(ul);
  return card;
}

// 0살 → 지금 나이 막대: 평생의 사건(작은 점), 강조할 사건(인주색), 지금 위치(삼각형)
function eraTimeline(highlight, hereAge) {
  const Y = state.year;
  const age = cohorts[Y].age;
  const x = (a) => 12 + (a / age) * 296;
  const life = events.filter((e) => e.year >= Y && e.year - Y <= age);
  const ticks = [];
  for (let a = 0; a <= age; a += 10) ticks.push(`<path class="tlTick" d="M${x(a)} 26 V32"/><text class="tlText" x="${x(a)}" y="44" text-anchor="middle">${a}</text>`);
  return `<svg viewBox="0 0 320 48" aria-hidden="true"><path class="tlLine" d="M12 26 H308"/>${ticks.join('')}`
    + life.map((e) => `<circle class="${highlight.has(e.id) ? 'tlMine' : 'tlDot'}" cx="${x(e.year - Y)}" cy="26" r="${highlight.has(e.id) ? 5 : 3}"/>`).join('')
    + `<path class="tlHere" d="M${x(hereAge) - 6} 8 H${x(hereAge) + 6} L${x(hereAge)} 16 Z"/><text class="tlText" x="${Math.min(300, Math.max(20, x(hereAge)))}" y="6" text-anchor="middle">${Math.round(hereAge)}살</text></svg>`;
}

// 장면 하나를 여러 장으로: 본문 → 사건 한 장씩 → 그때와 지금.
// 갈림길 장면은 시대 배경을 먼저 보고 마지막 장(본문)에서 고르도록 순서를 뒤집는다.
// 사건이 많으면 분야가 겹치지 않게 몇 개만 카드로 보여 주고, 나머지는 한 장에 모은다.
const MAX_CARDS = 4;
function pickFeatured(list) {
  if (list.length <= MAX_CARDS) return new Set(list);
  const picked = list.filter((e) => e.major).slice(0, MAX_CARDS - 1); // 큰 사건은 늘 카드로
  for (const e of list) if (picked.length < MAX_CARDS - 1 && !picked.some((p) => p.kind === e.kind)) picked.push(e);
  for (const e of list) if (picked.length < MAX_CARDS - 1 && !picked.includes(e)) picked.push(e);
  return new Set(picked);
}

function buildPages(s) {
  const year = s.eraYear ?? (s.events[0] ? state.year + s.events[0].age : null);
  const featured = pickFeatured(s.events);
  const story = s.events.filter((e) => featured.has(e)).map((e) => ({ type: 'event', e }));
  const rest = s.events.filter((e) => !featured.has(e));
  if (rest.length) story.push({ type: 'more', list: rest });
  if (year && s.events.length && eraCard(year)) story.push({ type: 'era', year });
  return s.choice ? [...story, { type: 'main' }] : [{ type: 'main' }, ...story];
}

// ---------- 장면 ----------
function renderScene() {
  const s = state.scene;
  $('years').textContent = s.years;
  $('heading').textContent = s.heading;
  $('lines').replaceChildren(...s.lines.map((t) => Object.assign(document.createElement('p'), { textContent: t })));
  renderSceneVisual(s.visual);
  $('stat').textContent = s.stat ?? '';
  $('edu').textContent = s.edu ?? '';
  $('note').textContent = s.note ?? '';
  $('progress').style.width = `${Math.round(s.progress * 100)}%`;
  $('crowdBox').hidden = !s.vis; // 점 무리는 무리 나누기가 있는 장면에서만
  $('sceneToast').textContent = '';
  state.pages = buildPages(s);
  state.page = 0;
  renderPage();
}

function renderPage() {
  const s = state.scene;
  const p = state.pages[state.page];
  const last = state.page === state.pages.length - 1;
  const main = p.type === 'main';
  $('mainPage').hidden = !main;
  $('storyPage').hidden = main;

  // 상단 칸 막대: 이 장면이 몇 장이고 지금 몇 장째인지
  $('pageSteps').hidden = state.pages.length < 2;
  $('pageSteps').replaceChildren(...state.pages.map((_, i) => el('span', i < state.page ? 'done' : i === state.page ? 'on' : '')));
  // 여러 장이 처음 나올 때만 넘기는 방법을 알려 주고, 한 번 넘기면 다시 보이지 않는다
  if (state.page > 0) state.hinted = true;
  $('tapHint').hidden = !(state.pages.length > 1 && !state.hinted);

  if (main) {
    if (s.vis) { crowd.redraw(); crowd.update(s.vis); renderLegend(s.vis); }
  } else {
    const highlight = new Set(p.type === 'event' ? [p.e.id] : p.type === 'more' ? p.list.map((e) => e.id) : s.events.map((e) => e.id));
    const here = p.type === 'event' ? p.e.age : p.type === 'more' ? p.list[0].age : (p.year - state.year);
    $('eraTimeline').innerHTML = eraTimeline(highlight, here);
    $('storyCard').replaceChildren(p.type === 'event' ? eventCard(p.e) : p.type === 'more' ? moreCard(p.list) : eraCard(p.year));
  }

  // 갈림길은 마지막 장에서만 고른다. 그 전에는 '다음'
  const options = last ? (s.choice?.options ?? []) : [];
  $('options').replaceChildren(...options.map((o, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = i === 0 ? 'primary' : 'ghost';
    b.textContent = o.label;
    b.addEventListener('click', () => advance(o.key));
    return b;
  }));
  $('next').hidden = options.length > 0;
  $('next').textContent = last && s.key === 'now' ? '내 인생 정리하기' : '다음';
  $('sceneShare').hidden = !(main && ['family', 'first-pay', 'now-money'].includes(s.key));

  const box = $('scene');
  box.classList.remove('enter');
  void box.offsetWidth; // 애니메이션 다시 시작
  box.classList.add('enter');
  scrollTo(0, 0);
  (main ? $('heading') : $('storyCard').querySelector('h3'))?.focus?.({ preventScroll: true });
}

function nextPage() {
  if (state.page < state.pages.length - 1) { state.page += 1; renderPage(); return; }
  if (!state.scene.choice) advance();
}
function prevPage() {
  if (state.page > 0) { state.page -= 1; renderPage(); }
}

// 스토리처럼: 화면 왼쪽 1/3 을 누르면 이전 장, 나머지는 다음 장 (버튼·링크 등은 제외)
$('scene').addEventListener('click', (ev) => {
  if (ev.target.closest('button, a, select, input, summary, details, canvas')) return;
  const r = $('scene').getBoundingClientRect();
  if (ev.clientX - r.left < r.width / 3) prevPage(); else nextPage();
});
addEventListener('keydown', (ev) => {
  if (screens.life.hidden || ev.target.closest('input, select, textarea')) return;
  if (ev.key === 'ArrowRight') nextPage();
  if (ev.key === 'ArrowLeft') prevPage();
});

$('next').addEventListener('click', nextPage);

// ---------- 마지막 ----------
function showEnd() {
  $('summary').textContent = state.result.summary;
  paintPreview('endPreview', 'endCount');
  $('endStat').textContent = state.nowStat;
  // 다른 선택을 했다면: 내 학력과 다른 학력의 동갑 비교
  const cmp = state.result.my && compareEducation(cohorts[state.year], state.year, state.actualSex, state.result.my.education);
  $('compare').hidden = !cmp;
  if (cmp) {
    $('compareMine').textContent = `나처럼 ${cmp.mineShort}`;
    $('compareOther').textContent = cmp.otherShort;
    $('compareRows').replaceChildren(...cmp.rows.map((r) => {
      const tr = document.createElement('tr');
      tr.append(el('th', null, r.label), el('td', 'mine', r.mine), el('td', null, r.other));
      return tr;
    }));
    $('compareNote').textContent = cmp.note;
  }
  renderPath();
  renderReplay();
  $('toast').textContent = '';
  show('end');
  $('summary').focus({ preventScroll: true });
}

// 나와 같은 길: 조건을 하나씩 더할수록 줄어드는 동갑
function renderPath() {
  const people = state.result.people ?? state.life?.people;
  const steps = people && state.result.my ? samePath(people, state.result.my) : null;
  $('path').hidden = !steps;
  if (!steps) return;
  $('pathRows').replaceChildren(...steps.map((st) => {
    const row = el('div', 'visualRow');
    const label = el('div', 'visualLabel');
    label.append(el('span', null, st.label), el('strong', null, `${st.count.toLocaleString('ko-KR')}명`));
    const track = el('div', 'visualTrack');
    const fill = el('span');
    fill.style.width = `${Math.max(st.count / 10, st.count ? 0.6 : 0)}%`;
    track.append(fill);
    row.append(label, track);
    return row;
  }));
  const last = steps.at(-1).count;
  $('pathLead').textContent = last === 0
    ? '모든 조건이 당신과 같은 동갑은 1,000명 중 아무도 없습니다. 이 길은 당신만의 것입니다.'
    : last === 1 ? '모든 조건이 당신과 같은 동갑은 1,000명 중 단 한 명입니다.'
      : `모든 조건이 당신과 같은 동갑은 1,000명 중 ${last}명입니다.`;
}

// 같은 선택으로 100번 다시 살면: 선택과 운이 각각 얼마나 작용하는지
function renderReplay() {
  const my = state.result.my;
  if (!my) { $('replay').hidden = true; return; }
  const res = sameChoices({ cohort: cohorts[state.year], birthYear: state.year, sex: state.actualSex, events, finance, military },
    state.picks, my, 100, seededRandom);
  $('replay').hidden = false;
  $('replayLead').textContent = `같은 선택을 하고 100번 다시 살면 서로 다른 인생이 ${res.distinct}가지 나옵니다. `
    + (res.identical ? `지금과 똑같은 인생은 ${res.identical}번입니다.` : '지금과 똑같은 인생은 한 번도 나오지 않습니다.');
  $('replayRows').replaceChildren(...res.rows.map((r) => {
    const tr = document.createElement('tr');
    tr.append(el('th', null, r.label), el('td', 'mine', `${r.count}번`));
    return tr;
  }));
}

$('again').addEventListener('click', live);
$('other').addEventListener('click', () => {
  history.replaceState(null, '', `?y=${state.year}`);
  show('start');
});

const toast = (msg) => { $('toast').textContent = msg; };
const inviteUrl = () => `${location.origin}${location.pathname}?y=${state.year}`;
const resultUrl = () => {
  const url = new URL(inviteUrl());
  url.searchParams.set('s', state.actualSex);
  url.searchParams.set('seed', String(state.seed));
  url.searchParams.set('c', state.choices.join(','));
  return url.toString();
};

async function share(text, url, status) {
  if (navigator.share) {
    try { await navigator.share({ title: '그해 태어난 1,000명', text, url }); } catch { /* 사용자가 취소 */ }
    return;
  }
  try {
    await navigator.clipboard.writeText(`${text}\n${url}`);
    status('링크를 복사했습니다. 대화창에 붙여 넣어 보내세요.');
  } catch {
    status(`이 주소를 복사해 보내세요: ${url}`);
  }
}

$('sceneShare').addEventListener('click', () => {
  const s = state.scene;
  const text = `${state.year}년생으로 태어났다면? ${s.lines.at(-1)} 동갑 1,000명 속 내 인생도 살아 보세요.`;
  share(text, inviteUrl(), (msg) => { $('sceneToast').textContent = msg; });
});

$('send').addEventListener('click', async () => {
  const text = `${state.result.summary}\n내가 살아 본 ${state.year}년생의 인생이에요. 당신도 태어나 보세요.`;
  await share(text, resultUrl(), toast);
});

// 결과 이미지 (1080×1350, 인스타그램 세로 비율)
function wrap(ctx, text, maxWidth) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = word; } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

$('card').addEventListener('click', async () => {
  await document.fonts.ready;
  const W = 1080;
  const H = 1350;
  const PAD = 96;
  const cv = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const g = cv.getContext('2d');

  g.fillStyle = color('--paper');
  g.fillRect(0, 0, W, H);
  g.fillStyle = color('--ink');
  g.font = '800 52px Hahmlet';
  g.fillText('그해 태어난 1,000명', PAD, PAD + 52);

  const here = Math.round(cohorts[state.year].aliveRatio * TOTAL);
  g.lineWidth = 16;
  g.strokeStyle = color('--rule');
  g.beginPath();
  g.arc(866, 164, 78, 0, Math.PI * 2);
  g.stroke();
  g.strokeStyle = color('--seal');
  g.beginPath();
  g.arc(866, 164, 78, -Math.PI / 2, -Math.PI / 2 + here / TOTAL * Math.PI * 2);
  g.stroke();
  g.fillStyle = color('--seal');
  g.font = '800 38px Hahmlet';
  g.textAlign = 'center';
  g.fillText(String(here), 866, 178);
  g.textAlign = 'left';
  g.fillStyle = color('--ink');

  g.font = '800 72px Hahmlet';
  const lines = wrap(g, state.result.summary, W - PAD * 2);
  const lineH = 112;
  let y = (H - lines.length * lineH) / 2 + 40;
  for (const l of lines) { g.fillText(l, PAD, y); y += lineH; }

  g.font = '400 34px "IBM Plex Sans KR"';
  g.fillStyle = color('--ink-soft');
  for (const l of wrap(g, state.nowStat, W - PAD * 2)) { g.fillText(l, PAD, y + 20); y += 52; }

  g.font = '600 34px "IBM Plex Sans KR"';
  g.fillStyle = color('--seal');
  g.fillText(`${state.year}년생으로 살아 보기`, PAD, H - PAD);
  g.font = '400 25px "IBM Plex Sans KR"';
  g.fillText(inviteUrl(), PAD, H - PAD + 40, W - PAD * 2);

  const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
  const file = new File([blob], `born1000-${state.year}.png`, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch { /* 사용자가 취소 */ }
    return;
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: file.name });
  a.click();
  URL.revokeObjectURL(a.href);
  toast('결과 이미지를 저장했습니다.');
});

// 결과 링크는 같은 난수와 선택을 다시 실행해 같은 결말을 보여 준다.
const sharedSeed = params.get('seed');
const sharedChoices = params.get('c');
const seedNumber = Number(sharedSeed);
const sharedSex = params.get('s');
if (sharedSeed !== null && sharedChoices !== null && Number.isInteger(seedNumber)
  && seedNumber >= 0 && seedNumber <= 0xffffffff && ['female', 'male'].includes(sharedSex)) {
  const choices = sharedChoices ? sharedChoices.split(',') : [];
  const result = replayLife({ cohort: cohorts[state.year], birthYear: state.year, sex: sharedSex,
    events, finance, military, seed: seedNumber, choices });
  if (result) {
    state.seed = seedNumber;
    state.actualSex = sharedSex;
    state.choices = choices;
    state.picks = result.picks;
    state.result = result;
    state.nowStat = result.nowStat;
    showEnd();
  } else show('start');
} else show('start');
