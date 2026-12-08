// Penalty shootout: 5 kicks each, alternating, user kicks first. The user aims
// with the mouse and clicks (or presses Space) to shoot; when the other side
// kicks, the user picks the keeper's dive with the arrow keys and locks it
// with Space. Sudden death follows a tie after five rounds each.
import { GOAL, PITCH } from './config.js';

const SPOT = { x: PITCH.right - 170, y: (PITCH.top + PITCH.bottom) / 2 };
const GOAL_CX = PITCH.right;
const GOAL_CY = (PITCH.top + PITCH.bottom) / 2;
const FLIGHT = 0.45;

function zoneOf(x, y) {
  if (x < GOAL_CX - 10) return 'left';
  if (x > GOAL_CX + 10) return 'right';
  return 'center';
}

export function createShootout(random, homeIndex, awayIndex) {
  const state = {
    random, homeIndex, awayIndex,
    kicks: [], round: 1, turn: 0, phase: 'aim', phaseTimer: 0,
    aim: { x: GOAL_CX, y: GOAL_CY - 30 },
    dive: 'center', diveLocked: false,
    ball: { x: SPOT.x, y: SPOT.y, z: 0, moving: false },
    keeper: { x: GOAL_CX - 14, y: GOAL_CY },
    kicker: { x: SPOT.x - 46, y: SPOT.y + 30 },
    message: '', winner: -1, over: false,
    userScore: 0, aiScore: 0,
  };
  return { state };
}

/** The user locks a dive (left/center/right) while the AI is about to kick. */
export function setDive(state, dive) {
  if (state.phase === 'aim' && state.turn === 1) {
    state.dive = dive;
  }
}

/** Aim the user's kick at a point inside the goal mouth. */
export function setAim(state, x, y) {
  if (state.phase === 'aim' && state.turn === 0) {
    state.aim.x = Math.min(GOAL_CX + 6, Math.max(GOAL_CX - 6, x));
    state.aim.y = Math.min(GOAL_CY + GOAL.halfHeight - 6, Math.max(GOAL_CY - GOAL.halfHeight + 6, y));
  }
}


/** Resolve one kick: the keeper dives, the ball flies, the net ripples or not. */
function resolveKick(state) {
  const random = state.random;
  let target;
  let dive;
  if (state.turn === 0) {
    target = { x: state.aim.x, y: state.aim.y };
    dive = ['left', 'center', 'right'][Math.floor(random() * 3)];
  } else {
    target = {
      x: GOAL_CX + (random() - 0.5) * 10,
      y: GOAL_CY + (random() - 0.5) * 2 * (GOAL.halfHeight - 8),
    };
    dive = state.diveLocked ? state.dive : ['left', 'center', 'right'][Math.floor(random() * 3)];
  }
  const topBins = Math.abs(target.y - GOAL_CY) > GOAL.halfHeight - 22 && random() < 0.5;
  const scored = topBins || zoneOf(target.x, target.y) !== dive;
  state.kicks.push({ team: state.turn, scored });
  if (state.turn === 0 && scored) state.userScore += 1;
  if (state.turn === 1 && scored) state.aiScore += 1;
  state.flight = { from: { x: SPOT.x, y: SPOT.y }, to: target, t: 0, scored };
  state.keeperTarget = {
    x: GOAL_CX - 14,
    y: GOAL_CY + (dive === 'left' ? -44 : dive === 'right' ? 44 : 0),
  };
  state.message = scored ? 'GOAL!' : 'SAVED!';
  state.phase = 'flight';
  state.phaseTimer = FLIGHT + 0.7;
}

/** Step the shootout. `act` is true when the user shoots or locks a dive. */
export function stepShootout(match, dt, act) {
  const state = match.state;
  if (state.over) return;
  if (state.phase === 'aim') {
    if (state.turn === 1) {
      state.phaseTimer += dt;
      if (act && !state.diveLocked) {
        state.diveLocked = true;
        return;
      }
      if (!state.diveLocked && state.phaseTimer > 2.5) state.diveLocked = true;
      if (state.diveLocked && state.phaseTimer > 3.5) resolveKick(state);
      return;
    }
    if (act) resolveKick(state);
    return;
  }
  if (state.phase === 'flight') {
    state.phaseTimer -= dt;
    const f = state.flight;
    if (f) {
      f.t = Math.min(1, f.t + dt / FLIGHT);
      state.ball.x = f.from.x + (f.to.x - f.from.x) * f.t;
      state.ball.y = f.from.y + (f.to.y - f.from.y) * f.t;
      state.ball.z = Math.sin(f.t * Math.PI) * 26;
      const kt = Math.min(1, f.t * 1.4);
      state.keeper.x = GOAL_CX - 14;
      state.keeper.y = GOAL_CY + (state.keeperTarget.y - GOAL_CY) * kt;
    }
    if (state.phaseTimer <= 0) {
      // Next kick, or the shootout is decided.
      state.turn = 1 - state.turn;
      if (state.turn === 0) state.round += 1;
      state.ball = { x: SPOT.x, y: SPOT.y, z: 0, moving: false };
      state.keeper = { x: GOAL_CX - 14, y: GOAL_CY };
      state.kicker = { x: SPOT.x - 46, y: SPOT.y + 30 };
      state.flight = null;
      state.dive = 'center';
      state.diveLocked = false;
      state.phaseTimer = 0;
      state.message = '';
      const u = state.userScore;
      const a = state.aiScore;
      const userKicks = state.kicks.filter((k) => k.team === 0).length;
      const aiKicks = state.kicks.filter((k) => k.team === 1).length;
      const userLeft = 5 - userKicks;
      const aiLeft = 5 - aiKicks;
      let winner = -1;
      if (userKicks >= 5 && aiKicks >= 5 && userKicks === aiKicks) {
        // Sudden death: decided only once a pair of kicks is complete.
        if (u !== a) winner = u > a ? 0 : 1;
      } else if (userKicks <= 5 && aiKicks <= 5) {
        if (u > a + aiLeft) winner = 0;
        else if (a > u + userLeft) winner = 1;
      }
      if (winner >= 0) {
        state.winner = winner;
        state.over = true;
        state.phase = 'done';
        state.message = winner === 0 ? 'YOU WIN THE SHOOTOUT!' : 'YOU LOSE THE SHOOTOUT';
      } else {
        state.phase = 'aim';
      }
    }
  }
}
