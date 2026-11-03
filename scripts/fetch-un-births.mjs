// UN WPP 2024 연도별 출생아 수(한국, 1950~2000)를 OWID 경유로 받아 저장한다.
// 1970년 이전은 통계청 공식 자료가 없어 이 값을 분모로 쓴다.
import { writeFile } from 'node:fs/promises';

const URL = 'https://ourworldindata.org/grapher/number-of-births-per-year.csv?useColumnShortNames=true';
const res = await fetch(URL, { headers: { 'User-Agent': 'born1000-data-script' } });
if (!res.ok) throw new Error(`OWID 응답 ${res.status}`);

const rows = (await res.text()).trim().split('\n').slice(1)
  .map((line) => line.split(','))
  .filter(([, code, year]) => code === 'KOR' && +year >= 1950 && +year <= 2000)
  .map(([, , year, births]) => `${year},${births}`);

if (rows.length !== 51) throw new Error(`1950~2000년 51개 연도가 필요한데 ${rows.length}개`);
await writeFile('data/raw/un_wpp_births_kor.csv', ['year,births', ...rows].join('\n') + '\n');
console.log(`저장: data/raw/un_wpp_births_kor.csv (${rows.length}개 연도)`);
