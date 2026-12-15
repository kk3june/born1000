import { startLife } from './life.mjs';

export function seededRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function replayLife({ cohort, birthYear, sex, events, finance, military, seed, choices }) {
  const life = startLife({ cohort, birthYear, sex, events, finance, military, rand: seededRandom(seed) });
  let step = life.steps.next();
  let used = 0;
  let nowStat = '';
  const picks = {};
  while (!step.done) {
    if (step.value.key === 'now') nowStat = step.value.stat;
    if (step.value.choice) {
      const pick = choices[used++];
      if (!step.value.choice.options.some((option) => option.key === pick)) return null;
      picks[step.value.key] = pick;
      step = life.steps.next(pick);
    } else {
      step = life.steps.next();
    }
  }
  return used === choices.length ? { ...step.value, nowStat, picks, people: life.people } : null;
}
