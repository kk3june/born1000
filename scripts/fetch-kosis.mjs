// KOSIS 통계표 원본을 data/raw/kosis_*.json 으로 저장한다.
// 실행: node --env-file=.env scripts/fetch-kosis.mjs
import { writeFile } from 'node:fs/promises';

const apiKey = process.env.KOSIS_API_KEY;
if (!apiKey) throw new Error('.env 에 KOSIS_API_KEY 가 없습니다');

// 17개 시도 코드
const SIDO = ['11', '21', '22', '23', '24', '25', '26', '29', '31', '32', '33', '34', '35', '36', '37', '38', '39'].join('+');

// prdSe: 연간 표는 'Y', 인구총조사(5년 주기) 표는 'F'.
// objL1, objL2, ... 는 통계표의 분류 순서(행정구역 → 성별 → 연령 등)를 따른다.
const TABLES = [
  { name: 'births', tblId: 'DT_1B8000F', itmId: 'T1', objL: ['11'], start: '1970', end: '2025', prdSe: 'Y',
    note: '연도별 출생아 수 (인구동향조사)' },
  { name: 'tfr', tblId: 'DT_1B8000F', itmId: 'T1', objL: ['30'], start: '1970', end: '2025', prdSe: 'Y',
    note: '연도별 합계출산율 (인구동향조사)' },
  { name: 'education', tblId: 'DT_1PM2501', itmId: 'ALL', objL: ['00', '0+1+2', 'ALL'], start: '2025', end: '2025',
    note: '성별/연령(각세)별 교육정도 (2025 인구총조사, 내국인 6세 이상)' },
  { name: 'marital', tblId: 'DT_1PM2502', itmId: 'ALL', objL: ['00', '0+1+2', 'ALL'], start: '2025', end: '2025',
    note: '성별/연령(각세)별 혼인상태 (2025 인구총조사, 내국인 15세 이상)' },
  { name: 'children_2025', tblId: 'DT_1PF2501', itmId: 'ALL', objL: ['00', 'ALL'], start: '2025', end: '2025',
    note: '연령(5세)별 출생자녀수별 기혼여성 (2025 인구총조사)' },
  { name: 'children_2020', tblId: 'DT_1PF2001', itmId: 'ALL', objL: ['00', 'ALL'], start: '2020', end: '2020',
    note: '연령(5세)별 출생자녀수별 기혼여성 (2020 인구총조사, 자녀 수 10명 이상까지 세분)' },
  { name: 'birthplace', tblId: 'DT_1PB2502', itmId: 'ALL', objL: [SIDO, '0+1+2', 'ALL'], start: '2025', end: '2025',
    note: '현 거주 시도/성별/연령(5세)별 출생지 유형 (2025 인구총조사)' },
  { name: 'work', tblId: 'DT_1PC2502', itmId: 'ALL', objL: ['00', '0+1+2', 'ALL'], start: '2025', end: '2025',
    note: '성별/연령(5세)별 경제활동상태 (2025 인구총조사, 15세 이상)' },
  { name: 'occupation', tblId: 'DT_1PC2510', itmId: 'ALL', objL: ['00', '0+1+2', 'ALL'], start: '2025', end: '2025',
    note: '성별/연령(5세)별 직업(대분류) 취업인구 (2025 인구총조사)' },
  { name: 'housing', tblId: 'DT_1PE2510', itmId: 'ALL', objL: ['00', 'ALL'], start: '2025', end: '2025',
    note: '가구주 연령(5세)별 점유형태 (2025 인구총조사, 일반가구)' },

  // ----- 학력과 다른 지표의 교차표 (연쇄 효과용) -----
  { name: 'edu_marital', tblId: 'DT_1PM2503', itmId: 'T10+T20+T30+T40+T50+T60+T70+T80+T90', objL: ['00', '0+1+2', 'ALL', 'ALL'],
    start: '2025', end: '2025', note: '성별/연령(5세)별/혼인상태별 교육정도 (2025 인구총조사, 15세 이상)' },
  { name: 'edu_place', tblId: 'DT_1PB2503', itmId: 'ALL', objL: [SIDO, '1+2', 'ALL', 'ALL'], start: '2025', end: '2025',
    note: '현 거주 시도/성별/연령(5세)/교육정도별 출생지 유형 (2025 인구총조사, 6세 이상)' },
  { name: 'edu_children', tblId: 'DT_1PF2502', itmId: 'ALL', objL: ['00', 'ALL'], start: '2025', end: '2025',
    note: '교육정도별 출생자녀수별 기혼여성 (2025 인구총조사, 나이 구분 없음)' },
  { name: 'edu_work', tblId: 'DT_1PC2504', itmId: 'ALL', objL: ['00', '0+1+2', 'ALL'], start: '2025', end: '2025',
    note: '성별/교육정도별 경제활동상태 (2025 인구총조사, 나이 구분 없음)' },
  { name: 'occ_edu', tblId: 'DT_1ES3B28J', itmId: 'T00+T30+T31+T32', objL: ['0+1+2+3+4+5+6+7+8+9'], start: '202601', end: '202601', prdSe: 'H',
    note: '직업(대분류)별 교육정도별 취업자 (지역별고용조사 2026년 상반기, 천 명, 성별 구분 없음)' },
  { name: 'hh_edu', tblId: 'DT_1HDAAA08', itmId: 'ALL', objL: ['A0100', 'ALL', 'ALL'], start: '2026', end: '2026', prdSe: 'Y',
    note: '가구주 교육정도별 자산·부채·소득 (가계금융복지조사 2026, 소득은 전년도)' },
  { name: 'hh_age', tblId: 'DT_1HDAAA06', itmId: 'ALL', objL: ['A0100', 'ALL', 'ALL'], start: '2026', end: '2026', prdSe: 'Y',
    note: '가구주 연령(10세)별 자산·부채·소득 (가계금융복지조사 2026, 소득은 전년도)' },

  // ----- 첫 월급 -----
  { name: 'wage', orgId: '118', tblId: 'DT_118N_PAY0004', itmId: '16118DD_10',
    objL: ['13102205067SIZES.00', 'ALL', 'ALL', '13102205067AGEGRADE.04'], start: '2009', end: '2025', prdSe: 'Y',
    note: '학력/성별 25~29세 월임금총액 (고용형태별근로실태조사, 5인 이상 사업체, 천 원)' },
  { name: 'gni', orgId: '301', tblId: 'DT_200Y101', itmId: '13103136288999', objL: ['13102136288ACC_ITEM.10106'],
    start: '1953', end: '2025', prdSe: 'Y', note: '1인당 국민총소득 명목 원화 (한국은행 국민계정)' },
  { name: 'cpi', tblId: 'DT_1J22003', itmId: 'T', objL: ['T10'], start: '1965', end: '2025', prdSe: 'Y',
    note: '소비자물가지수 전국 (2020=100)' },

  // ----- 태어남·결혼·남은 시간 -----
  { name: 'sexratio', tblId: 'DT_1B8000F', itmId: 'T1', objL: ['31'], start: '1970', end: '2025', prdSe: 'Y',
    note: '연도별 출생성비 (여아 100명당 남아, 인구동향조사)' },
  { name: 'marriage_age', tblId: 'DT_1B83A05', itmId: 'T1+T2', objL: ['00'], start: '1990', end: '2025', prdSe: 'Y',
    note: '연도별 평균초혼연령 (남편 T1, 아내 T2, 전국, 인구동향조사)' },
  { name: 'life_table', tblId: 'DT_1B42', itmId: 'T6+T16+T26', objL: ['ALL'], start: '1970', end: '2025', prdSe: 'Y',
    note: '완전생명표 1세별 기대여명 (전체 T6, 남자 T16, 여자 T26)' },
];

// 인자로 이름을 주면 그 표만 받는다. 예: node --env-file=.env scripts/fetch-kosis.mjs sexratio life_table
const only = process.argv.slice(2);

for (const t of TABLES.filter((x) => !only.length || only.includes(x.name))) {
  const params = new URLSearchParams({
    method: 'getList', apiKey, orgId: t.orgId ?? '101', tblId: t.tblId, itmId: t.itmId,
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
