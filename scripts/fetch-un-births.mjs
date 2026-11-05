// UN WPP 2024 연도별 출생아 수와 합계출산율(한국, 1950~2000)을 OWID 경유로 받아 저장한다.
// 1970년 이전은 통계청 공식 자료가 없어 이 값을 쓴다.
import { writeFile } from 'node:fs/promises';

async function save(chart, file, header) {
  const res = await fetch(`https://ourworldindata.org/grapher/${chart}.csv?useColumnShortNames=true`, { headers: { 'User-Agent': 'born1000-data-script' } });
  if (!res.ok) throw new Error(`OWID ${chart} 응답 ${res.status}`);
  const rows = (await res.text()).trim().split('\n').slice(1)
    .map((line) => line.split(','))
    .filter(([, code, year]) => code === 'KOR' && +year >= 1950 && +year <= 2000)
    .map(([, , year, value]) => `${year},${value}`);
  if (rows.length !== 51) throw new Error(`${chart}: 1950~2000년 51개 연도가 필요한데 ${rows.length}개`);
  await writeFile(file, [header, ...rows].join('\n') + '\n');
  console.log(`저장: ${file} (${rows.length}개 연도)`);
}

await save('number-of-births-per-year', 'data/raw/un_wpp_births_kor.csv', 'year,births');
await save('children-born-per-woman', 'data/raw/un_wpp_tfr_kor.csv', 'year,tfr');
