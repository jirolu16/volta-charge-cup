// The screenshot scenes behind ?shot=start|play|goal|end. Each one plays the
// real rules forward from a fresh match for a fixed time, steered by a simple
// autopilot (chase the ball, pass early to charge, shoot in range), so the
// frame is what a real game looks like and the same seed always gives the
// same frame.
import { MATCH_SECONDS, STEP } from './config.js';
import { ACTION_PASS, ACTION_SHOOT, ACTION_TACKLE } from './input.js';
import { EVENT_GOAL, EVENT_OVER, doPass, doShoot, doTackle, stepMatch } from './world.js';
import { MID_X, PITCH } from './config.js';

const START_SECONDS = 6;
const PLAY_SECONDS = 30;
const GOAL_LIMIT_SECONDS = 600;

/** The autopilot's input for one step: chase, pass early, shoot in range. */
function autopilot(state) {
  const ball = state.ball;
  const controlled = state.players[state.controlled];
  const carrier = ball.owner;
  let dir = { x: 0, y: 0 };
  let actions = 0;
  const sprint = true;
  const goalX = PITCH.right;
  const goalY = (PITCH.top + PITCH.bottom) / 2;

  const steer = (tx, ty) => {
    const dx = tx - controlled.x;
    const dy = ty - controlled.y;
    const d = Math.hypot(dx, dy) || 1;
    return { x: dx / d, y: dy / d };
  };

  if (carrier === controlled) {
    const goalDist = Math.hypot(goalX - controlled.x, goalY - controlled.y);
    if (goalDist < 220) {
      actions |= ACTION_SHOOT;
      dir = steer(goalX, goalY);
    } else if (controlled.x < MID_X) {
      actions |= ACTION_PASS;
      dir = steer(goalX, goalY);
    } else {
      dir = steer(goalX, goalY);
    }
  } else if (carrier && carrier.team === 0) {
    dir = steer((carrier.x + goalX) / 2, (carrier.y + goalY) / 2);
  } else if (carrier) {
    dir = steer(carrier.x, carrier.y);
    if (Math.hypot(carrier.x - controlled.x, carrier.y - controlled.y) < 34) actions |= ACTION_TACKLE;
  } else {
    dir = steer(ball.x, ball.y);
  }
  return { dir, sprint, actions };
}

/** Apply one autopilot step to the match, honouring its one-shot actions. */
export function botStep(match, dt) {
  const state = match.state;
  const input = autopilot(state);
  const events = stepMatch(match, dt, { dir: input.dir, sprint: input.sprint, actions: 0, mouse: { x: 0, y: 0 } });
  const controlled = state.players[state.controlled];
  if (input.actions & ACTION_PASS) doPass(state, controlled, { x: PITCH.right, y: (PITCH.top + PITCH.bottom) / 2 });
  if (input.actions & ACTION_SHOOT) doShoot(state, controlled, (PITCH.top + PITCH.bottom) / 2);
  if (input.actions & ACTION_TACKLE) doTackle(state, controlled);
  return events;
}


/**
 * Stage the named scene (start, play, goal or end; any other name is start)
 * on the match, and return the screen to draw over it.
 */
export function stageShot(name, match) {
  const state = match.state;
  if (name === 'start') {
    for (let i = 0; i < START_SECONDS / STEP; i += 1) botStep(match, STEP);
    return { screen: 'title', score: state.score };
  }
  if (name === 'play') {
    for (let i = 0; i < PLAY_SECONDS / STEP; i += 1) {
      if (botStep(match, STEP) & EVENT_OVER) break;
    }
    return { screen: 'play', score: state.score };
  }
  if (name === 'goal') {
    // Play until a goal comes; if a whole match ends goalless, reset and try
    // again with the same seed, so the goal frame always shows a real goal.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      for (let i = 0; i < GOAL_LIMIT_SECONDS / STEP; i += 1) {
        const events = botStep(match, STEP);
        if (events & EVENT_GOAL) {
          // Let the confetti spread for a few frames, then freeze on the banner.
          for (let j = 0; j < 18; j += 1) botStep(match, STEP);
          return { screen: 'play', score: state.score };
        }
        if (events & EVENT_OVER) break;
      }
      state.score = [0, 0];
      state.clock = MATCH_SECONDS;
      state.phase = 'play';
      state.banner = '';
      state.confetti = [];
      state.stats = { goals: 0, chargedPasses: 0, saves: 0, trailed: false, cupGoals: 0, tackles: 0, shots: 0, chargedShots: 0, conceded: 0 };
      match.kickoff(1);
    }
    // No goal came: fall back to a lively mid-match frame.
    return { screen: 'play', score: state.score };
  }
  // end: play a whole match through to the final whistle.
  for (let i = 0; i < 400 / STEP; i += 1) {
    if (botStep(match, STEP) & EVENT_OVER) break;
  }
  return { screen: 'over', score: state.score };
}
