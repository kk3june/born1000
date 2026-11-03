// KOSIS 통계표 원본을 data/raw/kosis_*.json 으로 저장한다.
// 실행: node --env-file=.env scripts/fetch-kosis.mjs
import { writeFile } from 'node:fs/promises';

const apiKey = process.env.KOSIS_API_KEY;
if (!apiKey) throw new Error('.env 에 KOSIS_API_KEY 가 없습니다');

// prdSe: 연간 표는 'Y', 인구총조사(5년 주기) 표는 'F'.
// objL1, objL2, ... 는 통계표의 분류 순서(행정구역 → 성별 → 연령 등)를 따른다.
const TABLES = [
  { name: 'births', tblId: 'DT_1B8000F', itmId: 'T1', objL: ['11'], start: '1970', end: '2000', prdSe: 'Y',
    note: '연도별 출생아 수 (인구동향조사)' },
  { name: 'education', tblId: 'DT_1PM2501', itmId: 'ALL', objL: ['00', '0+1+2', 'ALL'], start: '2025', end: '2025',
    note: '성별/연령(각세)별 교육정도 (2025 인구총조사, 내국인 6세 이상)' },
  { name: 'marital', tblId: 'DT_1PM2502', itmId: 'ALL', objL: ['00', '0+1+2', 'ALL'], start: '2025', end: '2025',
    note: '성별/연령(각세)별 혼인상태 (2025 인구총조사, 내국인 15세 이상)' },
  { name: 'children_2025', tblId: 'DT_1PF2501', itmId: 'ALL', objL: ['00', 'ALL'], start: '2025', end: '2025',
    note: '연령(5세)별 출생자녀수별 기혼여성 (2025 인구총조사)' },
  { name: 'children_2020', tblId: 'DT_1PF2001', itmId: 'ALL', objL: ['00', 'ALL'], start: '2020', end: '2020',
    note: '연령(5세)별 출생자녀수별 기혼여성 (2020 인구총조사, 자녀 수 10명 이상까지 세분)' },
];

for (const t of TABLES) {
  const params = new URLSearchParams({
    method: 'getList', apiKey, orgId: '101', tblId: t.tblId, itmId: t.itmId,
    prdSe: t.prdSe ?? 'F', startPrdDe: t.start, endPrdDe: t.end, format: 'json', jsonVD: 'Y',
  });
  t.objL.forEach((v, i) => params.set(`objL${i + 1}`, v));

  const res = await fetch(`https://kosis.kr/openapi/Param/statisticsParameterData.do?${params}`);
  const body = await res.json();
  if (!Array.isArray(body)) throw new Error(`${t.tblId}: ${body.errMsg ?? JSON.stringify(body)}`);

  const file = `data/raw/kosis_${t.name}.json`;
  await writeFile(file, JSON.stringify({ tblId: t.tblId, note: t.note, rows: body }, null, 1));
  console.log(`저장: ${file} (${body.length}행) - ${t.note}`);
}
