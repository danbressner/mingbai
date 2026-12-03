// FSRS-4.5 spaced-repetition scheduler (default weights from the open-source
// FSRS project). Simplified short-term handling: "Again" re-queues the card
// after 10 minutes instead of running full same-day learning steps.
//
// A card is { stability, difficulty, reps, lapses, state, last, due } with
// times in epoch ms. A missing/empty card means the word is new.

export const Rating = { Again: 1, Hard: 2, Good: 3, Easy: 4 };

const W = [
  0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474,
  0.1367, 1.0461, 2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755,
];
const DECAY = -0.5;
const FACTOR = 19 / 81; // retrievability is 0.9 when elapsed == stability
const DAY = 86400000;
const RELEARN_MS = 10 * 60 * 1000;
const MAX_INTERVAL_DAYS = 36500;
const RETENTION = 0.9; // desired retention

export function retrievability(elapsedDays, stability) {
  return Math.pow(1 + (FACTOR * elapsedDays) / stability, DECAY);
}

const clampD = (d) => Math.min(10, Math.max(1, d));
const initDifficulty = (g) => clampD(W[4] - (g - 3) * W[5]);

function nextDifficulty(d, g) {
  const next = d - W[6] * (g - 3);
  return clampD(W[7] * initDifficulty(3) + (1 - W[7]) * next);
}

export function intervalDays(stability) {
  const days = (stability / FACTOR) * (Math.pow(RETENTION, 1 / DECAY) - 1);
  return Math.min(MAX_INTERVAL_DAYS, Math.max(1, Math.round(days)));
}

export function review(card, rating, now = Date.now()) {
  const g = rating;
  let {
    stability: s,
    difficulty: d,
    reps = 0,
    lapses = 0,
    state = "new",
    last = null,
  } = card ?? {};

  if (state === "new" || s == null) {
    s = W[g - 1];
    d = initDifficulty(g);
  } else {
    const elapsed = Math.max(0, (now - last) / DAY);
    const r = retrievability(elapsed, s);
    d = nextDifficulty(d, g);
    if (g === Rating.Again) {
      const ns =
        W[11] *
        Math.pow(d, -W[12]) *
        (Math.pow(s + 1, W[13]) - 1) *
        Math.exp(W[14] * (1 - r));
      s = Math.min(s, ns); // a lapse never increases stability
    } else {
      const hardPenalty = g === Rating.Hard ? W[15] : 1;
      const easyBonus = g === Rating.Easy ? W[16] : 1;
      s =
        s *
        (1 +
          Math.exp(W[8]) *
            (11 - d) *
            Math.pow(s, -W[9]) *
            (Math.exp(W[10] * (1 - r)) - 1) *
            hardPenalty *
            easyBonus);
    }
  }

  reps += 1;
  if (g === Rating.Again) lapses += 1;
  const due =
    g === Rating.Again ? now + RELEARN_MS : now + intervalDays(s) * DAY;
  return {
    stability: s,
    difficulty: d,
    reps,
    lapses,
    state: g === Rating.Again ? "learning" : "review",
    last: now,
    due,
  };
}

export function isDue(card, now = Date.now()) {
  if (card?.suspended) return false;
  return !card || card.due == null || card.due <= now;
}

// Human label for the interval a rating would produce ("10m", "3d", "2mo").
export function previewInterval(card, rating, now = Date.now()) {
  if (rating === Rating.Again) return "10m";
  const days = Math.round((review(card, rating, now).due - now) / DAY);
  if (days < 30) return `${days}d`;
  if (days < 365) return `${Math.round(days / 30)}mo`;
  return `${(days / 365).toFixed(1)}y`;
}
