/** XP awards. Whole rubles and whole minutes. See README for the same rules in Russian. */
export const XP = {
  incomePer100: 1,
  workoutBase: 20,
  per10min: 1,
  per10minCap: 30,
  bookAdded: 5,
  bookFinished: 100,
  goalAdded: 10,
  goalCompleted: 80,
  journalValuable: 8,
  journalPositive: 4,
  journalInsight: 6,
};

/** XP required to advance from `level` to the next one: 100, 150, 200, … */
export function xpToAdvance(level) {
  return 100 + (level - 1) * 50;
}

/** 1 XP per 100 ₽, same for active and passive. 50 000 ₽ → 500 XP. */
export function xpForIncome(amount) {
  const rubles = Math.max(0, Math.round(Number(amount) || 0));
  return Math.floor(rubles / 100) * XP.incomePer100;
}

export function xpForWorkout(durationMin) {
  const minutes = Math.max(0, Math.round(Number(durationMin) || 0));
  if (!minutes) return 0;
  const bonus = Math.min(XP.per10minCap, Math.floor(minutes / 10) * XP.per10min);
  return XP.workoutBase + bonus;
}

export function levelFromXp(total) {
  const xp = Math.max(0, Math.round(Number(total) || 0));
  let level = 1;
  let spent = 0;
  while (level < 500) {
    const need = xpToAdvance(level);
    if (spent + need > xp) {
      const intoLevel = xp - spent;
      return {
        level,
        total: xp,
        intoLevel,
        nextLevelAt: need,
        progress: need === 0 ? 0 : intoLevel / need,
      };
    }
    spent += need;
    level += 1;
  }
  return { level, total: xp, intoLevel: 0, nextLevelAt: xpToAdvance(level), progress: 0 };
}
