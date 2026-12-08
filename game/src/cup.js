// The cup: an 8-team knockout (quarter-final, semi-final, final) and the
// medal cabinet: 12 medals with real unlock rules, kept in localStorage.
import { MATCHES_KEY, MEDALS, MEDALS_KEY, TEAMS } from './config.js';

/** The bracket: seeded by strength, the player's team always in the first tie. */
export function createCup(random, playerTeam) {
  const order = TEAMS.map((t, i) => i).sort((a, b) => TEAMS[b].strength - TEAMS[a].strength);
  const seeded = [playerTeam, ...order.filter((i) => i !== playerTeam)];
  const pairs = [
    [seeded[0], seeded[7]],
    [seeded[1], seeded[6]],
    [seeded[2], seeded[5]],
    [seeded[3], seeded[4]],
  ];
  return {
    random, playerTeam, round: 'QF',
    rounds: { QF: pairs.map(([a, b]) => ({ a, b, score: null })), SF: [], F: [] },
    cupGoals: 0, over: false, won: false,
  };
}

function goalsFor(random, strength) {
  // A simple strength-weighted scoreline: 0-4 goals, better teams score more.
  let goals = 0;
  const chances = 2 + strength * 3;
  for (let i = 0; i < 5; i += 1) {
    if (random() < chances / 6) goals += 1;
  }
  return goals;
}

/** Simulate a match between two AI teams, weighted by their strength. */
export function simulateMatch(random, a, b) {
  const sa = goalsFor(random, TEAMS[a].strength);
  const sb = goalsFor(random, TEAMS[b].strength);
  if (sa === sb) return { a: sa + 1, b: sb };
  return { a: sa, b: sb };
}

/** Fill in the results of the round's ties the player is not in. */
export function simulateRound(cup, round, playerTie) {
  for (let i = 0; i < cup.rounds[round].length; i += 1) {
    if (i === playerTie) continue;
    const tie = cup.rounds[round][i];
    if (tie.score === null) tie.score = simulateMatch(cup.random, tie.a, tie.b);
  }
}

/** The winner of a tie, by its score (a draw never happens: simulateMatch breaks ties). */
export function tieWinner(tie) {
  return tie.score.a > tie.score.b ? tie.a : tie.b;
}

/** Find which tie of the round holds the player's team. */
export function playerTieIndex(cup, round) {
  return cup.rounds[round].findIndex((t) => t.a === cup.playerTeam || t.b === cup.playerTeam);
}


/**
 * Advance the cup after the player's tie is decided: record the player's
 * result, simulate the other ties, and build the next round (or end the cup).
 * Returns 'won' | 'lost' | 'next' for the player's own result.
 */
export function advanceCup(cup, playerScore, opponentScore) {
  const round = cup.round;
  const tieIndex = playerTieIndex(cup, round);
  const tie = cup.rounds[round][tieIndex];
  const mineFirst = tie.a === cup.playerTeam;
  tie.score = mineFirst ? { a: playerScore, b: opponentScore } : { a: opponentScore, b: playerScore };
  cup.cupGoals += playerScore;
  simulateRound(cup, round, tieIndex);
  const playerWon = tieWinner(tie) === cup.playerTeam;
  if (!playerWon) {
    cup.over = true;
    cup.won = false;
    return 'lost';
  }
  if (round === 'F') {
    cup.over = true;
    cup.won = true;
    return 'won';
  }
  const winners = cup.rounds[round].map((t) => tieWinner(t));
  const next = round === 'QF' ? 'SF' : 'F';
  if (next === 'F') {
    cup.rounds.F = [{ a: winners[0], b: winners[1], score: null }];
  } else {
    cup.rounds.SF = [
      { a: winners[0], b: winners[1], score: null },
      { a: winners[2], b: winners[3], score: null },
    ];
  }
  cup.round = next;
  return 'next';
}

/** The cup's next opponent for the player's team, or null when it is over. */
export function nextOpponent(cup) {
  if (cup.over) return null;
  const tie = cup.rounds[cup.round][playerTieIndex(cup, cup.round)];
  return tie.a === cup.playerTeam ? tie.b : tie.a;
}

// ---- medals ----

export function loadMedals() {
  try {
    const raw = window.localStorage.getItem(MEDALS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(list) ? list : []);
  } catch {
    return new Set();
  }
}

export function saveMedals(unlocked) {
  try {
    window.localStorage.setItem(MEDALS_KEY, JSON.stringify([...unlocked]));
  } catch {
    // Storage can be off: medals then last this visit only.
  }
}

export function loadMatchesPlayed() {
  try {
    return Number.parseInt(window.localStorage.getItem(MATCHES_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

export function saveMatchesPlayed(count) {
  try {
    window.localStorage.setItem(MATCHES_KEY, String(count));
  } catch {
    // Storage can be off.
  }
}

/**
 * Check the medals due at a moment (`goal`, `match-end`, `cup-end`,
 * `shootout-end`) against the match stats and results. Returns the ids of
 * medals unlocked by this check, so the game can announce them.
 */
export function checkMedals(unlocked, when, ctx) {
  const fresh = [];
  const grant = (id) => {
    if (!unlocked.has(id)) {
      unlocked.add(id);
      fresh.push(id);
    }
  };
  for (const medal of MEDALS) {
    if (medal.when !== when) continue;
    if (medal.id === 'first-goal' && ctx.stats.goals >= 1) grant(medal.id);
    if (medal.id === 'hat-trick' && ctx.stats.goals >= 3) grant(medal.id);
    if (medal.id === 'charged-finisher' && ctx.scored && ctx.goalFromShot && ctx.goalShotCharge >= 4) grant(medal.id);
    if (medal.id === 'long-ranger' && ctx.scored && ctx.goalFromShot && ctx.goalFromOwnHalf) grant(medal.id);
    if (medal.id === 'playmaker' && ctx.stats.chargedPasses >= 5) grant(medal.id);
    if (medal.id === 'clean-sheet' && ctx.won && ctx.score[1] === 0) grant(medal.id);
    if (medal.id === 'comeback' && ctx.won && ctx.stats.trailed) grant(medal.id);
    if (medal.id === 'iron-wall' && ctx.stats.saves >= 3) grant(medal.id);
    if (medal.id === 'golden-boot' && ctx.cupGoals >= 5) grant(medal.id);
    if (medal.id === 'cup-champion' && ctx.cupWon) grant(medal.id);
    if (medal.id === 'shootout-hero' && ctx.shootoutWon) grant(medal.id);
    if (medal.id === 'marathon' && ctx.matchesPlayed >= 3) grant(medal.id);
  }
  if (fresh.length > 0) saveMedals(unlocked);
  return fresh;
}
