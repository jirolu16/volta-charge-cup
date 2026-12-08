// The match itself: players, ball, the charge rule, goals, the clock and the
// crowd. No drawing and no browser in here: step() advances one fixed step and
// returns what happened as bit flags, so the caller can react (sound, banner)
// without the world knowing about screens. The user team always attacks right.
import {
  BALL, CHARGE_MAX, CUP_MATCH_SECONDS, GOAL, MATCH_SECONDS, MID_X, PITCH,
  PLAYER, TACKLE_COOLDOWN, TACKLE_RANGE, TEAMS,
} from './config.js';

export const EVENT_GOAL = 1;
export const EVENT_SAVE = 2;
export const EVENT_OVER = 4;
export const EVENT_CHARGED_PASS = 8;
export const EVENT_TACKLE = 16;
export const EVENT_KICKOFF = 32;

const FORMATION = [
  { x: 0.045, y: 0.5, role: 'GK' },
  { x: 0.28, y: 0.3, role: 'DF' },
  { x: 0.45, y: 0.62, role: 'MF' },
  { x: 0.62, y: 0.35, role: 'FW' },
  { x: 0.66, y: 0.68, role: 'FW' },
];

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** Where a player stands when the team has no pressing job: formation spot, pulled toward the ball. */
function anchorFor(player, ball, team) {
  const base = FORMATION[player.slot];
  const fx = team === 0 ? base.x : 1 - base.x;
  const x = PITCH.left + fx * (PITCH.right - PITCH.left);
  const y = PITCH.top + base.y * (PITCH.bottom - PITCH.top);
  if (player.role === 'GK') return { x, y: clamp(ball.y, PITCH.top + 140, PITCH.bottom - 140) };
  const pull = 0.22;
  return {
    x: clamp(x + (ball.x - (PITCH.left + PITCH.right) / 2) * pull, PITCH.left + 20, PITCH.right - 20),
    y: clamp(y + (ball.y - (PITCH.top + PITCH.bottom) / 2) * pull, PITCH.top + 20, PITCH.bottom - 20),
  };
}

export function createMatch(random, homeIndex, awayIndex, seconds, practice) {
  const players = [];
  for (let team = 0; team < 2; team += 1) {
    const def = TEAMS[team === 0 ? homeIndex : awayIndex];
    for (let slot = 0; slot < 5; slot += 1) {
      const info = def.players[slot];
      players.push({
        team, slot, role: info.role, name: info.name, num: info.num,
        speed: info.speed, shot: info.shot,
        x: 0, y: 0, vx: 0, vy: 0, stamina: 100,
        tackleCd: 0, slide: 0, slideX: 0, slideY: 0, shootCd: 0, pokeCd: 0, faceX: team === 0 ? 1 : -1,
      });
    }
  }
  const ball = { x: 0, y: 0, vx: 0, vy: 0, z: 0, vz: 0, owner: null, shotCharge: 0, pass: false, shot: false, lastTouch: null };
  const state = {
    random, homeIndex, awayIndex, practice: !!practice,
    players, ball, score: [0, 0], clock: seconds, phase: 'play', phaseTimer: 0,
    charge: 0, crowd: 0, banner: '', bannerTimer: 0,
    confetti: [], controlled: 2,
    stats: {
      goals: 0, chargedPasses: 0, saves: 0, trailed: false, cupGoals: 0,
      tackles: 0, shots: 0, chargedShots: 0, conceded: 0,
    },
    lastGoalTeam: -1, lastShotFromOwnHalf: false, lastShotCharge: 0,
  };

  function placePlayers(kickoffTeam) {
    for (const p of players) {
      const anchor = anchorFor(p, { x: (PITCH.left + PITCH.right) / 2, y: (PITCH.top + PITCH.bottom) / 2 }, p.team);
      p.x = anchor.x;
      p.y = anchor.y;
      p.vx = 0;
      p.vy = 0;
      p.slide = 0;
      p.tackleCd = 0;
    }
    // The kickoff team's striker starts on the ball.
    const striker = players.find((p) => p.team === kickoffTeam && p.role === 'FW');
    striker.x = (PITCH.left + PITCH.right) / 2 - (kickoffTeam === 0 ? 24 : -24);
    striker.y = (PITCH.top + PITCH.bottom) / 2;
    ball.x = (PITCH.left + PITCH.right) / 2;
    ball.y = (PITCH.top + PITCH.bottom) / 2;
    ball.vx = 0;
    ball.vy = 0;
    ball.z = 0;
    ball.vz = 0;
    ball.owner = striker;
    ball.lastTouch = striker;
    ball.shotCharge = 0;
    ball.shot = false;
    ball.pass = false;
  }

  function kickoff(team) {
    placePlayers(team);
    state.phase = 'play';
    state.phaseTimer = 0;
    state.banner = '';
    return EVENT_KICKOFF;
  }

  placePlayers(1);
  return { state, kickoff, placePlayers };
}


/** Move a player toward a point at up to `speed`, with stamina shaping sprint. */
function moveToward(p, tx, ty, speed, dt) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 2) {
    p.vx = 0;
    p.vy = 0;
    return;
  }
  const s = Math.min(speed, d / dt);
  p.vx = (dx / d) * s;
  p.vy = (dy / d) * s;
  p.x = clamp(p.x + p.vx * dt, PITCH.left + 12, PITCH.right - 12);
  p.y = clamp(p.y + p.vy * dt, PITCH.top + 12, PITCH.bottom - 12);
  if (Math.abs(p.vx) > 4) p.faceX = p.vx > 0 ? 1 : -1;
}

/** The nearest player of a team to a point. */
function nearestOf(players, team, x, y) {
  let best = null;
  let bestD = Infinity;
  for (const p of players) {
    if (p.team !== team) continue;
    const d = dist(p.x, p.y, x, y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

/** Pick the controlled player: nearest to the ball on the user team. */
function pickControlled(state) {
  const ball = state.ball;
  state.controlled = playersIndex(state, nearestOf(state.players, 0, ball.x, ball.y));
}

function playersIndex(state, player) {
  return state.players.indexOf(player);
}

/**
 * One fixed step of a live match. `input` carries the user's steering and
 * one-shot actions for this frame: { dir, sprint, actions, mouse }.
 * Returns EVENT_* flags.
 */
export function stepMatch(match, dt, input) {
  const state = match.state;
  const { players, ball } = state;
  let events = 0;
  if (state.phase === 'fulltime') return events;

  // The crowd's excitement and the confetti decay; the goal banner times out.
  state.crowd = Math.max(0, state.crowd - dt * 0.25);
  if (state.bannerTimer > 0) {
    state.bannerTimer -= dt;
    if (state.bannerTimer <= 0) state.banner = '';
  }
  for (let i = state.confetti.length - 1; i >= 0; i -= 1) {
    const c = state.confetti[i];
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.vy += 320 * dt;
    c.life -= dt;
    if (c.life <= 0 || c.y > 720) state.confetti.splice(i, 1);
  }

  if (state.phase === 'goal') {
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) events |= match.kickoff(state.lastGoalTeam === 0 ? 1 : 0);
    return events;
  }
  if (state.phase === 'dead') {
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) {
      const gk = players.find((p) => p.team === state.deadTeam && p.role === 'GK');
      ball.x = gk.x + (state.deadTeam === 0 ? 30 : -30);
      ball.y = gk.y;
      ball.vx = 0;
      ball.vy = 0;
      ball.z = 0;
      ball.vz = 0;
      ball.shot = false;
      ball.pass = false;
      ball.owner = gk;
      ball.lastTouch = gk;
      state.phase = 'play';
    }
    return events;
  }

  // The clock runs only while the ball is live.
  if (!state.practice) {
    state.clock -= dt;
    if (state.clock <= 0) {
      state.clock = 0;
      state.phase = 'fulltime';
      return EVENT_OVER;
    }
  }

  pickControlled(state);
  const controlled = players[state.controlled];
  const carrier = ball.owner;

  // --- Move every player: the controlled one by the user, the rest by AI. ---
  for (const p of players) {
    if (p.tackleCd > 0) p.tackleCd -= dt;
    if (p.shootCd > 0) p.shootCd -= dt;
    if (p.pokeCd > 0) p.pokeCd -= dt;
    if (p.slide > 0) {
      p.slide -= dt;
      p.x = clamp(p.x + p.slideX * dt, PITCH.left + 12, PITCH.right - 12);
      p.y = clamp(p.y + p.slideY * dt, PITCH.top + 12, PITCH.bottom - 12);
      continue;
    }
    if (p === controlled) {
      const wantSprint = input.sprint && p.stamina > 5;
      const speed = (wantSprint ? PLAYER.sprintSpeed : PLAYER.walkSpeed) * (0.85 + 0.15 * (p.stamina / 100));
      p.stamina = clamp(p.stamina + (wantSprint ? -PLAYER.staminaDrain : PLAYER.staminaRegen) * dt, 0, 100);
      p.vx = input.dir.x * speed;
      p.vy = input.dir.y * speed;
      p.x = clamp(p.x + p.vx * dt, PITCH.left + 12, PITCH.right - 12);
      p.y = clamp(p.y + p.vy * dt, PITCH.top + 12, PITCH.bottom - 12);
      if (Math.abs(p.vx) > 4) p.faceX = p.vx > 0 ? 1 : -1;
      continue;
    }
    aiMove(state, p, dt);
  }

  // --- The ball: carried, or loose with friction, bounce and height. ---
  if (carrier) {
    ball.x = carrier.x + carrier.faceX * 16;
    ball.y = carrier.y + 8;
    ball.z = 0;
    ball.vx = 0;
    ball.vy = 0;
  } else {
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.z += ball.vz * dt;
    if (ball.z > 0) ball.vz -= 900 * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      ball.vz = 0;
    }
    const drag = Math.max(0, 1 - BALL.friction * dt);
    ball.vx *= drag;
    ball.vy *= drag;
    if (Math.hypot(ball.vx, ball.vy) < 8) {
      ball.vx = 0;
      ball.vy = 0;
    }
    if (ball.y < PITCH.top + BALL.radius) {
      ball.y = PITCH.top + BALL.radius;
      ball.vy = Math.abs(ball.vy) * 0.6;
    }
    if (ball.y > PITCH.bottom - BALL.radius) {
      ball.y = PITCH.bottom - BALL.radius;
      ball.vy = -Math.abs(ball.vy) * 0.6;
    }
    // A loose ball past a goal line: goal inside the mouth, goal kick outside it.
    if (ball.x < PITCH.left - 4 || ball.x > PITCH.right + 4) {
      const inMouth = Math.abs(ball.y - (PITCH.top + PITCH.bottom) / 2) < GOAL.halfHeight && ball.z < 70;
      if (inMouth) {
        const scorer = ball.x < PITCH.left ? 1 : 0;
        events |= onGoal(match, scorer);
      } else {
        state.phase = 'dead';
        state.phaseTimer = 0.9;
        state.deadTeam = ball.x < PITCH.left ? 0 : 1;
        ball.vx = 0;
        ball.vy = 0;
      }
    } else {
      // A keeper who gets a hand to a shot smothers it before anyone can trap it.
      events |= gkShotSave(state);
      // Trap: the first player close to a slow, low ball takes it. A pass is
      // always receivable; a shot is only trappable once it has slowed down,
      // so a clean strike cannot be smothered by an outfielder.
      const trapSpeed = ball.pass ? 600 : 420;
      if (ball.z < 40 && Math.hypot(ball.vx, ball.vy) < trapSpeed) {
        for (const p of players) {
          if (dist(p.x, p.y, ball.x, ball.y) < 22) {
            ball.owner = p;
            ball.lastTouch = p;
            ball.shotCharge = 0;
            break;
          }
        }
      }
    }
  }

  // A slide tackle that reaches the carrier wins the ball.
  for (const p of players) {
    if (p.slide > 0 && ball.owner && ball.owner.team !== p.team && dist(p.x, p.y, ball.x, ball.y) < TACKLE_RANGE) {
      ball.owner = p;
      ball.lastTouch = p;
      ball.shotCharge = 0;
      p.slide = 0;
      events |= EVENT_TACKLE;
      if (p.team === 0) state.stats.tackles += 1;
      break;
    }
  }

  return events;
}


/** A goal: score, banner, crowd roar, confetti, and the match pauses for the celebration. */
function onGoal(match, scorer) {
  const state = match.state;
  state.score[scorer] += 1;
  state.stats.goals += scorer === 0 ? 1 : 0;
  state.stats.conceded += scorer === 1 ? 1 : 0;
  if (scorer === 0) {
    state.stats.cupGoals += 1;
  }
  if (state.score[1] > state.score[0]) state.stats.trailed = true;
  state.lastGoalTeam = scorer;
  state.goalShotCharge = state.ball.shotCharge;
  state.goalFromShot = state.lastShooterTeam === scorer;
  state.goalFromOwnHalf = state.lastShooterTeam === scorer && state.lastShotFromOwnHalf;
  state.phase = 'goal';
  state.phaseTimer = 1.8;
  state.banner = 'GOAL!';
  state.bannerTimer = 1.8;
  state.crowd = 1;
  state.ball.owner = null;
  state.ball.shotCharge = 0;
  spawnConfetti(state);
  return EVENT_GOAL;
}

function spawnConfetti(state) {
  const cx = state.ball.x;
  const cy = state.ball.y;
  const colors = ['#ffd23e', '#e11d48', '#38bdf8', '#f8fafc', '#f59e0b'];
  for (let i = 0; i < 90; i += 1) {
    state.confetti.push({
      x: cx + (state.random() - 0.5) * 120,
      y: cy + (state.random() - 0.5) * 60,
      vx: (state.random() - 0.5) * 260,
      vy: -80 - state.random() * 220,
      life: 1.2 + state.random() * 0.8,
      color: colors[Math.floor(state.random() * colors.length)],
      size: 4 + state.random() * 5,
    });
  }
}

/** The AI brain for one non-controlled player. */
function aiMove(state, p, dt) {
  const { ball, players } = state;
  const goalX = p.team === 0 ? PITCH.right : PITCH.left;
  const ownGoalX = p.team === 0 ? PITCH.left : PITCH.right;
  const speed = p.speed * (0.85 + 0.15 * (p.stamina / 100));
  p.stamina = clamp(p.stamina + PLAYER.staminaRegen * dt, 0, 100);
  const carrier = ball.owner;

  if (p.role === 'GK') {
    // A keeper with the ball distributes it upfield instead of standing on it.
    if (carrier === p) {
      p.holdT = (p.holdT || 0) + dt;
      if (p.holdT > 0.5) {
        p.holdT = 0;
        doPass(state, p, { x: (PITCH.left + PITCH.right) / 2, y: (PITCH.top + PITCH.bottom) / 2 });
      }
      return;
    }
    p.holdT = 0;
    // The keeper guards the line, steps out for a slow ball nearby, and rushes a shot.
    const shotComing = !carrier && ball.shot && Math.sign(ball.vx) === Math.sign(ownGoalX - ball.x);
    if (shotComing && Math.abs(ball.x - ownGoalX) < 260) {
      moveToward(p, ball.x, ball.y, speed * 1.3, dt);
    } else if (!carrier && Math.hypot(ball.vx, ball.vy) < 200 && dist(p.x, p.y, ball.x, ball.y) < 150) {
      moveToward(p, ball.x, ball.y, speed, dt);
    } else {
      const anchor = anchorFor(p, ball, p.team);
      moveToward(p, anchor.x, anchor.y, speed * 0.8, dt);
    }
    return;
  }

  if (carrier && carrier.team === p.team) {
    if (carrier === p) {
      // Dribble at the goal, veering away from the nearest defender; shoot in range.
      const goalY = (PITCH.top + PITCH.bottom) / 2;
      const nearestFoe = nearestOf(players, 1 - p.team, p.x, p.y);
      let ty = goalY;
      if (nearestFoe && dist(nearestFoe.x, nearestFoe.y, p.x, p.y) < 90) {
        ty = goalY + (p.y < goalY ? -70 : 70);
      }
      moveToward(p, goalX, ty, speed, dt);
      const goalDist = dist(p.x, p.y, goalX, goalY);
      if (goalDist < 280 && state.random() < 0.06) doShoot(state, p, 0);
      else if (nearestFoe && dist(nearestFoe.x, nearestFoe.y, p.x, p.y) < 46 && state.random() < 0.12) {
        doPass(state, p, { x: goalX, y: goalY });
      }
    } else {
      // Support: run to a spot ahead of the carrier, toward the goal.
      const spot = anchorFor(p, ball, p.team);
      moveToward(p, clamp(spot.x + (goalX > MID_X ? 60 : -60), PITCH.left + 20, PITCH.right - 20), spot.y, speed * 0.9, dt);
    }
    return;
  }

  // Defending: the two nearest press the carrier (or the loose ball), the rest hold shape.
  const targetX = carrier ? carrier.x : ball.x;
  const targetY = carrier ? carrier.y : ball.y;
  const chasers = players
    .filter((q) => q.team === p.team && q.role !== 'GK')
    .sort((a, b) => dist(a.x, a.y, targetX, targetY) - dist(b.x, b.y, targetX, targetY));
  if (chasers[0] === p || chasers[1] === p) {
    moveToward(p, targetX, targetY, speed * 1.02, dt);
    // A defender who reaches the carrier pokes the ball loose, then needs a
    // moment before the next poke, so the carrier can actually play.
    if (carrier && carrier.team !== p.team && dist(p.x, p.y, carrier.x, carrier.y) < 24 && p.pokeCd <= 0 && state.random() < 0.5) {
      p.pokeCd = 1.2;
      ball.owner = null;
      ball.vx = (state.random() - 0.5) * 300;
      ball.vy = (state.random() - 0.5) * 300;
      ball.lastTouch = p;
    }
  } else {
    const anchor = anchorFor(p, ball, p.team);
    moveToward(p, anchor.x, anchor.y, speed * 0.85, dt);
  }
}


/**
 * Pass: the ball travels to the teammate best aligned with the aim point
 * (the mouse, or the goal when the AI passes). A pass made from the passer's
 * own half is an EARLY pass: it charges the shot meter by one.
 * Returns EVENT_CHARGED_PASS when it charged, else 0.
 */
export function doPass(state, passer, aim) {
  const ball = state.ball;
  if (ball.owner !== passer) return 0;
  const dirX = aim.x - passer.x;
  const dirY = aim.y - passer.y;
  const dirLen = Math.hypot(dirX, dirY) || 1;
  let best = null;
  let bestScore = -Infinity;
  for (const mate of state.players) {
    if (mate.team !== passer.team || mate === passer) continue;
    const mx = mate.x - passer.x;
    const my = mate.y - passer.y;
    const d = Math.hypot(mx, my) || 1;
    const align = (mx * dirX + my * dirY) / (d * dirLen);
    const score = align * 2 - d / 500;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  if (best === null) return 0;
  const leadX = best.x + best.vx * 0.25;
  const leadY = best.y + best.vy * 0.25;
  const dx = leadX - ball.x;
  const dy = leadY - ball.y;
  const d = Math.hypot(dx, dy) || 1;
  ball.owner = null;
  ball.vx = (dx / d) * 540;
  ball.vy = (dy / d) * 540;
  ball.z = 0;
  ball.vz = 0;
  ball.shotCharge = 0;
  ball.pass = true;
  ball.shot = false;
  ball.lastTouch = passer;
  const ownHalf = passer.team === 0 ? passer.x < MID_X : passer.x > MID_X;
  if (ownHalf && passer.team === 0 && state.charge < CHARGE_MAX) {
    state.charge += 1;
    state.stats.chargedPasses += 1;
    return EVENT_CHARGED_PASS;
  }
  return 0;
}

/**
 * Shoot: toward the opponent goal, the vertical aim following the mouse.
 * Every Charge pip adds speed and tightens the aim; 3+ pips lift the ball
 * into a rising CHARGED shot. The meter empties on every shot.
 * Returns the charge spent.
 */
export function doShoot(state, shooter, aimY) {
  const ball = state.ball;
  if (ball.owner !== shooter) return -1;
  if (shooter.shootCd > 0) return -1;
  shooter.shootCd = 1.0;
  const goalX = shooter.team === 0 ? PITCH.right : PITCH.left;
  const goalY = (PITCH.top + PITCH.bottom) / 2;
  // Only the user's shots spend the Charge meter; the AI shoots with a small
  // random load of its own so its goals stay possible but never touch the meter.
  const spent = shooter.team === 0 ? state.charge : Math.floor(state.random() * 3);
  const spread = 46 - spent * 7;
  const targetY = clamp(aimY || goalY, goalY - GOAL.halfHeight + 8, goalY + GOAL.halfHeight - 8)
    + (state.random() - 0.5) * spread * 2;
  const dx = goalX - ball.x;
  const dy = targetY - ball.y;
  const d = Math.hypot(dx, dy) || 1;
  const speed = 520 + spent * 90;
  ball.owner = null;
  ball.vx = (dx / d) * speed;
  ball.vy = (dy / d) * speed;
  ball.shotCharge = spent;
  ball.pass = false;
  ball.shot = true;
  ball.lastTouch = shooter;
  state.lastShooterTeam = shooter.team;
  state.lastShotCharge = spent;
  state.lastShotFromOwnHalf = shooter.team === 0 ? shooter.x < MID_X : shooter.x > MID_X;
  if (spent >= 3) {
    ball.vz = 260;
    ball.z = 2;
    if (shooter.team === 0) state.stats.chargedShots += 1;
  }
  if (shooter.team === 0) {
    state.stats.shots += 1;
    state.charge = 0;
  }
  return spent;
}

/** Slide tackle: a short lunge at the ball; reaching the carrier wins it. */
export function doTackle(state, player) {
  if (player.tackleCd > 0 || player.slide > 0) return false;
  const ball = state.ball;
  const tx = ball.x - player.x;
  const ty = ball.y - player.y;
  const d = Math.hypot(tx, ty) || 1;
  player.slide = 0.35;
  player.slideX = (tx / d) * 520;
  player.slideY = (ty / d) * 520;
  player.tackleCd = TACKLE_COOLDOWN;
  return true;
}

/** A goalkeeper smothering a shot: the ball is deflected, not trapped. */
export function gkShotSave(state) {
  const ball = state.ball;
  if (ball.owner || !ball.shot) return 0;
  for (const p of state.players) {
    if (p.role !== 'GK') continue;
    const ownGoalX = p.team === 0 ? PITCH.left : PITCH.right;
    const comingAtMe = Math.sign(ball.vx) === Math.sign(ownGoalX - ball.x);
    if (!comingAtMe) continue;
    // A charged shot is harder to reach; an ordinary shot is very saveable.
    const reach = ball.shotCharge >= 3 ? 26 : 38;
    if (dist(p.x, p.y, ball.x, ball.y) < reach && ball.z < 70) {
      // Parry it hard upfield, so the rebound is not an instant re-shot.
      ball.vx = -ball.vx * 0.8;
      ball.vy = (state.random() - 0.5) * 700;
      ball.vz = 160;
      ball.shotCharge = 0;
      ball.shot = false;
      ball.lastTouch = p;
      if (p.team === 0) state.stats.saves += 1;
      return EVENT_SAVE;
    }
  }
  return 0;
}
