// 반복 비례 조정(IPF): 세 가지 2차원 합계를 동시에 만족하는 3차원 표(나이 a × 학력 e × 결과 o)를 추정한다.
//   pop[a][e]  나이×학력별 인구
//   byAge[a][o] 나이별 결과 (예: 나이별 일하는 사람 수)
//   byEdu[e][o] 학력별 결과 (예: 학력별 일하는 사람 수)
// 나이와 학력이 얽혀 있어 생기는 착시(예: 초졸은 대부분 고령이라 일을 덜 함)를 걷어 내고
// '같은 나이 안에서 학력에 따른 차이'를 추정하는 표준 기법이다.
// byAge, byEdu 는 비율만 쓰고, 인원은 pop 에 맞춰 다시 잡는다(출처가 달라 총합이 다를 수 있어서).
// 반환: cond[a][e][o] = P(결과 o | 나이 a, 학력 e)
export function ipf(pop, byAge, byEdu, { iterations = 100 } = {}) {
  const A = pop.length;
  const E = pop[0].length;
  const O = byAge[0].length;
  const sum = (arr) => arr.reduce((x, y) => x + y, 0);

  // 목표 합계: 나이별·학력별 결과 비율 × 그 나이·학력의 인구
  const popA = pop.map(sum);
  const popE = Array.from({ length: E }, (_, e) => sum(pop.map((row) => row[e])));
  const targetA = byAge.map((row, a) => row.map((v) => (sum(row) ? (v / sum(row)) * popA[a] : 0)));
  const targetE = byEdu.map((row, e) => row.map((v) => (sum(row) ? (v / sum(row)) * popE[e] : 0)));

  // 시작값: 학력과 무관하게 나이별 비율을 따른다고 가정
  const t = pop.map((row, a) => row.map((n) => targetA[a].map((v) => (popA[a] ? (n * v) / popA[a] : 0))));

  for (let it = 0; it < iterations; it++) {
    for (let a = 0; a < A; a++) for (let o = 0; o < O; o++) {
      const s = sum(t[a].map((cell) => cell[o]));
      if (s > 0) for (let e = 0; e < E; e++) t[a][e][o] *= targetA[a][o] / s;
    }
    for (let e = 0; e < E; e++) for (let o = 0; o < O; o++) {
      const s = sum(t.map((row) => row[e][o]));
      if (s > 0) for (let a = 0; a < A; a++) t[a][e][o] *= targetE[e][o] / s;
    }
    for (let a = 0; a < A; a++) for (let e = 0; e < E; e++) {
      const s = sum(t[a][e]);
      if (s > 0) for (let o = 0; o < O; o++) t[a][e][o] *= pop[a][e] / s;
    }
  }

  return t.map((row, a) => row.map((cell) => {
    const s = sum(cell);
    // 인구가 없는 칸은 그 나이의 비율로 대신한다
    return s > 0 ? cell.map((v) => v / s) : targetA[a].map((v) => (popA[a] ? v / popA[a] : 1 / O));
  }));
}
