// 사건 카드용 일러스트 (직접 그린 SVG). 실제 사진이 아니라 사건을 상징하는 그림이다.
// 색은 style.css 의 클래스(.ik 잉크, .is 인주, .ir 회녹색, .im 흐린 잉크, .iw 흰색, .ip 종이)를 따른다.
// 상표가 있는 표식(올림픽 오륜, 제조사 로고 등)은 그리지 않는다.

const W = 320;
const H = 160;
const svg = (body) => `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">${body}</svg>`;

// 자주 쓰는 모양
const ground = (y = 132) => `<rect class="ir" x="0" y="${y}" width="${W}" height="${H - y}"/>`;
const mountains = (cls = 'im') => `<path class="${cls}" d="M0 132 L60 70 L105 110 L165 52 L225 112 L270 80 L320 120 L320 132 Z"/>`;
const sun = (x, y, r = 16, cls = 'is') => `<circle class="${cls}" cx="${x}" cy="${y}" r="${r}"/>`;
const people = (n, x0, y, gap = 22, cls = 'ik') => Array.from({ length: n }, (_, i) => {
  const x = x0 + i * gap;
  return `<circle class="${cls}" cx="${x}" cy="${y}" r="7"/><path class="${cls}" d="M${x - 10} ${y + 30} Q${x} ${y + 6} ${x + 10} ${y + 30} Z"/>`;
}).join('');
const flame = (x, y, s = 1) => `<path class="is" d="M${x} ${y - 34 * s} C${x + 16 * s} ${y - 14 * s} ${x + 12 * s} ${y} ${x} ${y} C${x - 12 * s} ${y} ${x - 16 * s} ${y - 14 * s} ${x} ${y - 34 * s} Z"/>`;
const chartAxes = `<path class="ikl" d="M70 30 V128 H260"/>`;

const ART = {
  war: svg(`${mountains()}${ground()}<path class="ikl" d="M20 120 H300"/>${[40, 80, 120, 160, 200, 240, 280].map((x) => `<path class="ikl" d="M${x - 6} 114 L${x + 6} 126 M${x + 6} 114 L${x - 6} 126"/>`).join('')}<circle class="ir" cx="230" cy="48" r="16"/><circle class="ir" cx="250" cy="40" r="12"/><circle class="ir" cx="212" cy="40" r="10"/>`),
  armistice: svg(`${mountains()}${ground()}<path class="isl dash" d="M0 98 H320"/><rect class="iw" x="128" y="22" width="64" height="44" rx="4"/><path class="ikl" d="M140 36 H180 M140 46 H172 M140 56 H160"/>`),
  april19: svg(`${ground()}<rect class="iw" x="96" y="34" width="128" height="36" rx="3"/><path class="ikl" d="M112 52 H208"/><path class="ikl" d="M100 70 V120 M220 70 V120"/>${people(9, 72, 98, 22)}`),
  may16: svg(`${ground()}<rect class="ik" x="78" y="86" width="150" height="30" rx="10"/><rect class="ik" x="112" y="64" width="70" height="26" rx="8"/><rect class="ik" x="176" y="72" width="80" height="8" rx="4"/>${[96, 126, 156, 186, 212].map((x) => `<circle class="im" cx="${x}" cy="116" r="11"/>`).join('')}`),
  fiveyear: svg(`${ground()}<path class="ik" d="M40 132 V82 L90 100 V82 L140 100 V82 L190 100 V132 Z"/><rect class="ik" x="200" y="40" width="18" height="92"/><rect class="ik" x="234" y="56" width="18" height="76"/><circle class="ir" cx="214" cy="26" r="12"/><circle class="ir" cx="232" cy="16" r="9"/><circle class="ir" cx="248" cy="42" r="10"/>${sun(70, 40)}`),
  vietnam: svg(`<path class="ir" d="M0 118 Q40 108 80 118 T160 118 T240 118 T320 118 V160 H0 Z"/><path class="ik" d="M60 96 H260 L236 122 H84 Z"/><rect class="ik" x="120" y="66" width="70" height="30"/><rect class="ik" x="140" y="44" width="14" height="24"/><path class="ikl" d="M190 70 L230 40"/>`),
  idcard: svg(`<rect class="iw" x="70" y="28" width="180" height="108" rx="10"/><rect class="ir" x="88" y="48" width="52" height="66" rx="4"/><circle class="im" cx="114" cy="72" r="12"/><path class="im" d="M96 112 Q114 88 132 112 Z"/><path class="ikl" d="M156 56 H230 M156 74 H220 M156 92 H230 M156 110 H200"/><circle class="is" cx="226" cy="118" r="8"/>`),
  middleschool: svg(`${ground()}<path class="ik" d="M60 132 V70 L160 34 L260 70 V132 Z"/>${[84, 116, 196, 228].map((x) => `<rect class="iw" x="${x - 10}" y="84" width="20" height="18"/>`).join('')}<rect class="ir" x="146" y="96" width="28" height="36"/><circle class="iw" cx="160" cy="64" r="12"/><path class="ikl" d="M160 58 V64 H166"/>`),
  // 먼 산 → 들판 → 도로 → 차 순서로 그린다
  expressway: svg(`<path class="im op" d="M0 76 L50 40 L95 66 L150 30 L210 70 L260 44 L320 72 V80 H0 Z"/><rect class="ir" x="0" y="76" width="${W}" height="84"/><path class="im" d="M150 76 H170 L280 160 H40 Z"/><path class="iwl dash" d="M160 80 V160"/><rect class="is" x="178" y="118" width="34" height="18" rx="5"/><circle class="ik" cx="186" cy="138" r="5"/><circle class="ik" cx="204" cy="138" r="5"/>`),
  yushin: svg(`<rect class="iw" x="96" y="18" width="128" height="130" rx="4"/><path class="ikl" d="M114 40 H206 M114 56 H206 M114 72 H190 M114 88 H206 M114 104 H170"/><circle class="isl" cx="196" cy="118" r="18"/><circle class="isl" cx="196" cy="118" r="11"/>`),
  subway: svg(`<rect class="ir" x="0" y="122" width="${W}" height="38"/><path class="ikl" d="M0 132 H320"/><rect class="ik" x="40" y="62" width="240" height="56" rx="14"/>${[66, 110, 154, 198, 242].map((x) => `<rect class="iw" x="${x - 14}" y="74" width="28" height="18" rx="3"/>`).join('')}<rect class="is" x="40" y="100" width="240" height="6"/><circle class="im" cx="80" cy="122" r="7"/><circle class="im" cx="240" cy="122" r="7"/>`),
  export: svg(`<path class="ir" d="M0 120 Q40 110 80 120 T160 120 T240 120 T320 120 V160 H0 Z"/><path class="ik" d="M40 100 H280 L256 126 H64 Z"/>${[[70, 76, 'is'], [110, 76, 'im'], [150, 76, 'is'], [190, 76, 'im'], [90, 52, 'im'], [130, 52, 'is'], [170, 52, 'im']].map(([x, y, c]) => `<rect class="${c}" x="${x}" y="${y}" width="38" height="22" rx="2"/>`).join('')}<rect class="ik" x="232" y="58" width="22" height="42"/>`),
  oct26: svg(`<rect class="iw" x="70" y="22" width="180" height="120" rx="3"/><rect class="ik" x="86" y="36" width="148" height="18"/><rect class="ir" x="86" y="64" width="62" height="62"/><path class="ikl" d="M160 68 H234 M160 82 H234 M160 96 H234 M160 110 H220 M160 124 H234"/>`),
  // 5·18: 추모의 국화
  may18: svg(`${ground(130)}<rect class="iw" x="70" y="104" width="180" height="26" rx="3"/>${[110, 160, 210].map((x) => `<path class="ikl" d="M${x} 104 Q${x - 6} 80 ${x} 62"/>${Array.from({ length: 10 }, (_, k) => `<ellipse class="iw" cx="${x}" cy="${52}" rx="4" ry="14" transform="rotate(${k * 36} ${x} 52)"/>`).join('')}<circle class="ir" cx="${x}" cy="52" r="5"/>`).join('')}`),
  'color-tv': svg(`<rect class="ik" x="72" y="26" width="176" height="112" rx="16"/><rect class="iw" x="88" y="40" width="144" height="84" rx="6"/>${['#c94f3d', '#e2b33c', '#3f7d5a', '#3a5f9e', '#8a4f9e', '#55607a'].map((c, i) => `<rect style="fill:${c}" x="${92 + i * 23}" y="44" width="23" height="76"/>`).join('')}<path class="ikl" d="M130 26 L110 6 M190 26 L210 6"/>`),
  curfew: svg(`<rect class="ik" x="0" y="0" width="${W}" height="${H}"/><circle class="iw" cx="250" cy="40" r="18"/><circle class="ik" cx="258" cy="34" r="16"/>${[[40, 30], [90, 52], [150, 22], [200, 60], [60, 80]].map(([x, y]) => `<circle class="iw" cx="${x}" cy="${y}" r="2"/>`).join('')}<rect class="im" x="0" y="132" width="${W}" height="28"/><rect class="ir" x="118" y="60" width="6" height="72"/><path class="ir" d="M121 60 Q121 46 140 46"/><circle class="is" cx="142" cy="52" r="8"/><path class="is op" d="M120 132 L142 60 L164 132 Z"/>`),
  reunion: svg(`<rect class="ik" x="24" y="40" width="110" height="80" rx="10"/><rect class="iw" x="34" y="50" width="90" height="56" rx="4"/>${people(2, 66, 66, 26, 'im')}${[0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((c) => `<rect class="iw" x="${152 + c * 40}" y="${30 + r * 36}" width="34" height="28" rx="2"/><path class="ikl" d="M${158 + c * 40} ${40 + r * 36} H${180 + c * 40} M${158 + c * 40} ${48 + r * 36} H${174 + c * 40}"/>`)).join('')}`),
  asiangames: svg(`${ground()}<path class="ik" d="M150 132 L156 70 H164 L170 132 Z"/><rect class="im" x="146" y="64" width="28" height="10" rx="3"/>${flame(160, 64, 1.2)}<circle class="ir" cx="70" cy="60" r="20"/><circle class="ir" cx="250" cy="60" r="20"/>`),
  june: svg(`${ground()}<rect class="iw" x="100" y="70" width="120" height="62" rx="4"/><rect class="ik" x="140" y="70" width="40" height="6"/><rect class="iw" x="142" y="28" width="36" height="48" rx="2"/><circle class="isl" cx="160" cy="48" r="9"/><path class="ikl" d="M120 100 H200"/>`),
  olympics: svg(`${ground()}<ellipse class="im" cx="160" cy="112" rx="130" ry="30"/><ellipse class="ir" cx="160" cy="112" rx="100" ry="20"/><rect class="ik" x="150" y="44" width="20" height="58"/>${flame(160, 46, 1)}`),
  travel: svg(`<path class="ik" d="M40 110 L260 50 L280 60 L180 96 L200 130 L184 134 L148 104 L86 122 L76 112 Z"/><rect class="is" x="196" y="96" width="70" height="52" rx="6"/><circle class="iwl" cx="231" cy="118" r="11"/><path class="iwl" d="M211 140 H251"/>`),
  realname: svg(`<rect class="iw" x="70" y="30" width="150" height="104" rx="6"/><rect class="is" x="70" y="30" width="22" height="104" rx="4"/><path class="ikl" d="M108 54 H204 M108 72 H204 M108 90 H204 M108 108 H180"/><circle class="im" cx="240" cy="112" r="22"/><circle class="ir" cx="240" cy="112" r="14"/>`),
  imf: svg(`${chartAxes}<path class="isl thick" d="M76 50 L120 62 L150 56 L180 96 L212 104 L246 124"/><path class="is" d="M246 124 L232 108 L254 112 Z"/>`),
  worldcup: svg(`${ground(120)}<circle class="iw" cx="160" cy="84" r="36"/><path class="ik" d="M160 66 L176 78 L170 98 L150 98 L144 78 Z"/><path class="ikl" d="M160 66 V48 M176 78 L194 72 M170 98 L180 114 M150 98 L140 114 M144 78 L126 72"/>`),
  fiveday: svg(`<rect class="iw" x="30" y="26" width="150" height="112" rx="8"/><rect class="ik" x="30" y="26" width="150" height="22" rx="6"/>${Array.from({ length: 7 }, (_, i) => `<rect class="${i >= 5 ? 'is' : 'ir'}" x="${40 + i * 19}" y="${60 + (i % 2) * 0}" width="14" height="14" rx="2"/>`).join('')}${Array.from({ length: 7 }, (_, i) => `<rect class="${i >= 5 ? 'is' : 'ir'}" x="${40 + i * 19}" y="84" width="14" height="14" rx="2"/>`).join('')}<path class="ik" d="M196 110 Q230 66 300 70 V112 Z"/><path class="iwl" d="M232 84 H296"/><rect class="ir" x="186" y="114" width="124" height="6"/>`),
  crisis2008: svg(`${chartAxes}${[150, 120, 96, 70, 46].map((h, i) => `<rect class="${i > 2 ? 'is' : 'im'}" x="${86 + i * 34}" y="${128 - h * 0.6}" width="24" height="${h * 0.6}"/>`).join('')}`),
  smartphone: svg(`<rect class="ik" x="118" y="14" width="84" height="136" rx="14"/><rect class="iw" x="126" y="28" width="68" height="108" rx="4"/>${[0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => `<rect class="${(r + c) % 3 === 0 ? 'is' : 'ir'}" x="${134 + c * 20}" y="${38 + r * 22}" width="14" height="14" rx="4"/>`)).join('')}<circle class="im" cx="160" cy="143" r="3"/>`),
  covid: svg(`<path class="iw" d="M100 62 Q160 40 220 62 V104 Q160 132 100 104 Z"/><path class="ikl" d="M100 62 Q160 40 220 62 V104 Q160 132 100 104 Z M100 70 Q70 70 70 86 Q70 100 100 98 M220 70 Q250 70 250 86 Q250 100 220 98 M116 74 H204 M116 88 H204 M116 102 H204"/>`),
  age: svg(`${ground(138)}<rect class="iw" x="90" y="84" width="140" height="54" rx="6"/><rect class="is" x="90" y="98" width="140" height="10"/>${[120, 150, 180, 200].map((x) => `<rect class="ir" x="${x - 3}" y="58" width="6" height="26"/>${flame(x, 58, 0.45)}`).join('')}`),
};

export const KIND_NAME = { history: '역사', economy: '경제', life: '생활', education: '교육', culture: '문화' };

// 사건 ID → SVG 문자열. 그림이 없는 사건은 분야만 표시하는 빈 그림을 돌려준다.
export function illustration(id) {
  return ART[id] ?? svg(ground());
}

export const ILLUSTRATED = Object.keys(ART);
