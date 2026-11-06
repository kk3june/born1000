import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';

const cohorts = JSON.parse(readFileSync(new URL('../data/cohorts.json', import.meta.url)));
const events = JSON.parse(readFileSync(new URL('../data/events.json', import.meta.url)));
const dir = new URL('../years/', import.meta.url);
mkdirSync(dir, { recursive: true });

const style = `body{margin:0;background:#f2f4ef;color:#1e2b4a;font-family:system-ui,sans-serif}main{max-width:620px;margin:auto;padding:48px 20px 80px}h1{font-size:clamp(2rem,7vw,3rem);line-height:1.3}h2{margin-top:36px}.number{font-size:clamp(3rem,11vw,5rem);font-weight:800;color:#b3302a;margin:36px 0 0}.label{margin:0 0 32px}p,li{line-height:1.8}.button{display:block;background:#1e2b4a;color:white;text-align:center;padding:18px;margin:32px 0;text-decoration:none;border-radius:6px;font-weight:700}.back{color:#55607a}`;
const fmt = (n) => n.toLocaleString('ko-KR');
const eduName = { none: '학교에 다니지 못함', elementary: '초등학교', middle: '중학교', high: '고등학교', college: '전문대', university: '대학교', master: '대학원', doctor: '박사과정' };
const money = (won) => `${fmt(Math.round(won / 10000))}만 원`;
const links = [];

for (const [year, cohort] of Object.entries(cohorts)) {
  const here = Math.round(cohort.aliveRatio * 1000);
  const born = cohort.births.source.startsWith('UN')
    ? `약 ${Math.round(cohort.births.count / 10000)}만 명`
    : `${fmt(cohort.births.count)}명`;
  const title = `${year}년생 1,000명 중 ${here}명은 2025년 한국에 삽니다`;
  const description = `${year}년에 태어난 사람은 ${born}. 그해 태어난 1,000명 중 ${here}명이 2025년 한국에 거주합니다. 한 사람의 인생을 체험해 보세요.`;
  const edu = cohort.bySex.all.education;
  const topEdu = Object.entries(edu).sort((a, b) => b[1].total - a[1].total)[0];
  const topEduCount = Math.round(here * topEdu[1].total);
  const partnerCount = Math.round(here * cohort.bySex.all.marital.married);
  const lifeEvents = events.filter((event) => event.year - Number(year) >= 10 && event.year - Number(year) <= 30).slice(0, 2);
  const firstPay = cohort.firstPay.bySex.all.고졸.nominal;
  const html = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | 그해 태어난 1,000명</title><meta name="description" content="${description}">
<meta property="og:title" content="${title}"><meta property="og:description" content="${description}">
<meta property="og:image" content="../og.png"><style>${style}</style></head>
<body><main><a class="back" href="./">← 연도별 숫자</a><h1>${year}년생 1,000명은 어떻게 살았을까?</h1>
<p class="number">${here}명</p><p class="label">2025년 한국에 사는 사람</p>
<p>${year}년, 이 땅에서 ${born}이 태어났습니다. 그해 태어난 1,000명을 통계에 따라 펼치면 ${here}명이 2025년 한국에 거주합니다.</p>
<p>나머지 사람에게는 세상을 떠난 경우와 해외로 떠난 경우가 함께 포함됩니다. 1970년 이전 출생아 수는 UN 추정치입니다.</p>
<h2>${year}년생의 배움과 생활</h2>
<p>2025년 한국에 사는 같은 해 출생자 ${here}명 중, 가장 많은 약 ${topEduCount}명이 ${eduName[topEdu[0]]} 단계까지 다녔습니다. 약 ${partnerCount}명은 배우자와 함께 삽니다. 학력과 혼인 숫자는 2025년 국내 거주자를 기준으로 각각 계산한 값입니다.</p>
<p>${Number(year) + 25}년, 고졸 20대 후반 근로자의 평균 월급은 ${money(firstPay)}이었습니다. ${cohort.firstPay.estimated ? '2009년 이전 금액은 2009년 임금과 당시 1인당 국민소득을 이용한 추정치입니다.' : '고용노동부의 월임금총액 자료를 사용했습니다.'} 개인이 실제 받은 월급을 뜻하지 않습니다.</p>
${lifeEvents.length ? `<h2>이들이 젊을 때 겪은 변화</h2><ul>${lifeEvents.map((event) => `<li>${event.year - Number(year)}살: ${event.title}</li>`).join('')}</ul>` : ''}
<a class="button" href="../?y=${year}">${year}년생으로 태어나 보기</a>
<p><a class="back" href="./">다른 출생연도 보기</a></p></main></body></html>
`;
  writeFileSync(new URL(`${year}.html`, dir), html);
  links.push(`<li><a href="${year}.html">${year}년생 · ${here}명</a></li>`);
}

writeFileSync(new URL('index.html', dir), `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>1950~2000년생 연도별 숫자 | 그해 태어난 1,000명</title><meta name="description" content="1950년부터 2000년까지, 그해 태어난 1,000명 중 몇 명이 2025년 한국에 살고 있을까요?"><style>${style}ul{columns:2;padding-left:24px;line-height:2}a{color:#1e2b4a}</style></head><body><main><a class="back" href="../">← 체험 시작</a><h1>연도별 숫자</h1><p>1950~2000년생, 그해 태어난 1,000명 중 2025년 한국에 사는 사람을 살펴보세요.</p><ul>${links.join('')}</ul></main></body></html>\n`);
