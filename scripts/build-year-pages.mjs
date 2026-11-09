import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';

const cohorts = JSON.parse(readFileSync(new URL('../data/cohorts.json', import.meta.url)));
const events = JSON.parse(readFileSync(new URL('../data/events.json', import.meta.url)));
const dir = new URL('../years/', import.meta.url);
mkdirSync(dir, { recursive: true });

const style = `body{margin:0;background:#f2f4ef;color:#1e2b4a;font-family:system-ui,sans-serif}main{max-width:620px;margin:auto;padding:48px 20px 80px}h1{font-size:clamp(2rem,7vw,3rem);line-height:1.3}h2{margin-top:36px}.yearHero{display:flex;align-items:center;gap:24px;margin:36px 0;padding:24px;background:white;border:1px solid #c9d3c6;border-radius:10px}.yearRing{width:104px;height:104px;flex:none;border-radius:50%;background:conic-gradient(#b3302a var(--ratio),#c9d3c6 0);display:grid;place-items:center}.yearRing:after{content:'';width:74px;height:74px;background:white;border-radius:50%}.number{font-size:clamp(2.5rem,9vw,4rem);font-weight:800;color:#b3302a;margin:0}.label{margin:0;font-size:.9rem;color:#55607a}p,li{line-height:1.8}.button{display:block;background:#1e2b4a;color:white;text-align:center;padding:18px;margin:32px 0;text-decoration:none;border-radius:6px;font-weight:700}.back{color:#55607a}`;
// 공유 미리보기(카카오톡·페이스북)는 절대 주소가 필요하다
const SITE = 'https://born1000.vercel.app';
const fmt = (n) => n.toLocaleString('ko-KR');
const eduName = { none: '학교에 다니지 못함', elementary: '초등학교', middle: '중학교', high: '고등학교', college: '전문대', university: '대학교', master: '대학원', doctor: '박사과정' };
const money = (won) => `${fmt(Math.round(won / 10000))}만 원`;
const links = [];
const maxTfr = Math.max(...Object.values(cohorts).map((c) => c.family.tfr));

for (const [year, cohort] of Object.entries(cohorts)) {
  const born = cohort.births.source.startsWith('UN')
    ? `약 ${Math.round(cohort.births.count / 10000)}만 명`
    : `${fmt(cohort.births.count)}명`;
  // 결말(2025년 한국 거주 비율)은 체험 마지막에 밝히므로, 유입 페이지는 출산율·학력·월급으로 호기심을 끈다
  const tfr = cohort.family.tfr.toFixed(1);
  const tfrNow = cohort.family.tfrNow.toFixed(1);
  const title = `${year}년생 1,000명은 어떻게 살았을까`;
  const description = `${year}년, 이 땅에서 ${born}이 태어났습니다. 그해 엄마들은 평균 ${tfr}명의 아이를 낳았습니다. 그해 태어난 한 사람의 인생을 통계로 살아 보세요.`;
  const edu = cohort.bySex.all.education;
  const topEdu = Object.entries(edu).sort((a, b) => b[1].total - a[1].total)[0];
  const lifeEvents = events.filter((event) => event.year - Number(year) >= 10 && event.year - Number(year) <= 30).slice(0, 2);
  const firstPay = cohort.firstPay.bySex.all.고졸.nominal;
  const html = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | 그해 태어난 1,000명</title><meta name="description" content="${description}">
<meta property="og:title" content="${title}"><meta property="og:description" content="${description}">
<meta property="og:type" content="website"><meta property="og:url" content="${SITE}/years/${year}.html"><meta property="og:image" content="${SITE}/og.png"><meta name="twitter:card" content="summary_large_image"><style>${style}</style></head>
<body><main><a class="back" href="./">← 연도별 숫자</a><h1>${year}년생 1,000명은 어떻게 살았을까?</h1>
<div class="yearHero" style="--ratio:${(cohort.family.tfr / maxTfr) * 100}%"><div class="yearRing" aria-hidden="true"></div><div><p class="label">그해 엄마들은 평균</p><p class="number">${tfr}명</p><p class="label">의 아이를 낳았습니다. 2025년에는 ${tfrNow}명입니다.</p></div></div>
<p>${year}년, 이 땅에서 ${born}이 태어났습니다. ${Number(year) < 1970 ? '1970년 이전 출생아 수와 출산율은 UN 추정치입니다.' : ''}</p>
<h2>${year}년생의 배움과 생활</h2>
<p>2025년 한국에 사는 같은 해 출생자 100명 중 가장 많은 약 ${Math.round(topEdu[1].total * 100)}명이 ${eduName[topEdu[0]]} 단계까지 다녔습니다. 약 ${Math.round(cohort.bySex.all.marital.married * 100)}명은 배우자와 함께 삽니다. 학력과 혼인 숫자는 2025년 국내 거주자를 기준으로 각각 계산한 값입니다.</p>
<p>${Number(year) + 25}년, 고졸 20대 후반 근로자의 평균 월급은 ${money(firstPay)}이었습니다. ${cohort.firstPay.estimated ? '2009년 이전 금액은 2009년 임금과 당시 1인당 국민소득을 이용한 추정치입니다.' : '고용노동부의 월임금총액 자료를 사용했습니다.'} 개인이 실제 받은 월급을 뜻하지 않습니다.</p>
${lifeEvents.length ? `<h2>이들이 젊을 때 겪은 변화</h2><ul>${lifeEvents.map((event) => `<li>${event.year - Number(year)}살: ${event.title}</li>`).join('')}</ul>` : ''}
<a class="button" href="../?y=${year}">${year}년생으로 태어나 보기</a>
<p><a class="back" href="./">다른 출생연도 보기</a></p></main></body></html>
`;
  writeFileSync(new URL(`${year}.html`, dir), html);
  links.push(`<li><a href="${year}.html">${year}년생 · 엄마들 평균 ${tfr}명</a></li>`);
}

writeFileSync(new URL('index.html', dir), `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>1950~2000년생 연도별 숫자 | 그해 태어난 1,000명</title><meta name="description" content="1950년부터 2000년까지, 해마다 태어난 1,000명은 어떻게 살았을까요?"><style>${style}ul{columns:2;padding-left:24px;line-height:2}a{color:#1e2b4a}</style></head><body><main><a class="back" href="../">← 체험 시작</a><h1>연도별 숫자</h1><p>1950~2000년생, 해마다 엄마들이 낳은 아이 수부터 살펴보세요. 연도를 고르면 그해 태어난 한 사람의 인생을 살아 볼 수 있습니다.</p><ul>${links.join('')}</ul></main></body></html>\n`);
