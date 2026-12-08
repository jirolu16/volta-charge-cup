// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps, and the renderer paints what is there. The game moves between
// screens: title, mode, team, pitch, medals, cup, play, shootout, paused and
// full time. ?seed=N fixes the match. ?shot=start|play|goal|end stages that
// scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import {
  CUP_MATCH_SECONDS, MATCH_SECONDS, MEDALS, MODES, PITCHES, STEP, TEAMS,
} from './config.js';
import { createRandom } from './random.js';
import { createAudio } from './audio.js';
import {
  ACTION_CONFIRM, ACTION_MUTE, ACTION_PASS, ACTION_PAUSE, ACTION_SHOOT,
  ACTION_TACKLE, createInput,
} from './input.js';
import {
  EVENT_CHARGED_PASS, EVENT_GOAL, EVENT_OVER, EVENT_SAVE, EVENT_TACKLE,
  createMatch, doPass, doShoot, doTackle, stepMatch,
} from './world.js';
import { createShootout, setAim, setDive, stepShootout } from './shootout.js';
import {
  advanceCup, checkMedals, createCup, loadMatchesPlayed, loadMedals,
  nextOpponent, playerTieIndex, saveMatchesPlayed, simulateRound,
} from './cup.js';
import {
  SCREEN_CUP, SCREEN_MEDALS, SCREEN_MODE, SCREEN_OVER, SCREEN_PAUSED,
  SCREEN_PITCH, SCREEN_PLAY, SCREEN_SHOOTOUT, SCREEN_TEAM, SCREEN_TITLE,
  createRenderer,
} from './render.js';
import { botStep, stageShot } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const audio = createAudio();
const renderer = createRenderer(canvas);
const random = createRandom(seed);

const medals = loadMedals();
let matchesPlayed = loadMatchesPlayed();

let screen = SCREEN_TITLE;
let mode = 'quick';
let homeIndex = 0;
let awayIndex = 1;
let pitchIndex = 0;
let match = null;
let cup = null;
let shootout = null;
let newMedals = [];
let hover = null;
let time = 0;

// A practice match plays itself behind the menus, so the title never sits still.
const attract = createMatch(createRandom(1234), 0, 1, MATCH_SECONDS, true);


function playingTeams() {
  return [TEAMS[homeIndex], TEAMS[awayIndex]];
}

function announce(message) {
  status.textContent = message;
}

function frame() {
  return {
    screen, time, pitchDef: PITCHES[pitchIndex],
    match: match ? match.state : attract.state,
    playingTeams: playingTeams(),
    modeName: MODES.find((m) => m.id === mode).name,
    shootout: shootout ? shootout.state : null,
    cup, nextOpponent: cup ? nextOpponent(cup) : null,
    modes: MODES, teams: TEAMS, pitches: PITCHES, medals: MEDALS,
    unlocked: medals, medalsUnlocked: medals.size,
    hover, newMedals: newMedals.map((id) => MEDALS.find((m) => m.id === id).name),
  };
}

function randomOpponent(except) {
  let pick = Math.floor(random() * TEAMS.length);
  while (pick === except) pick = Math.floor(random() * TEAMS.length);
  return pick;
}

function startMatch(seconds, practice) {
  awayIndex = randomOpponent(homeIndex);
  match = createMatch(random, homeIndex, awayIndex, seconds, practice);
  newMedals = [];
  screen = SCREEN_PLAY;
  announce(`Kick off. ${TEAMS[homeIndex].name} against ${TEAMS[awayIndex].name}. Pass before the halfway line to charge your shot.`);
}

function startCup() {
  cup = createCup(random, homeIndex);
  screen = SCREEN_CUP;
  announce('The cup draw is made. Quarter-final next.');
}

function startShootout() {
  awayIndex = randomOpponent(homeIndex);
  shootout = createShootout(random, homeIndex, awayIndex);
  newMedals = [];
  screen = SCREEN_SHOOTOUT;
  announce('Penalty shootout. Aim with the mouse and click to shoot.');
}

function medalContext(extra) {
  const state = match ? match.state : null;
  return {
    stats: state ? state.stats : { goals: 0, chargedPasses: 0, saves: 0, trailed: false },
    score: state ? state.score : [0, 0],
    cupGoals: cup ? cup.cupGoals : 0,
    cupWon: cup ? cup.won : false,
    shootoutWon: shootout ? shootout.state.winner === 0 : false,
    matchesPlayed,
    scored: false,
    goalFromShot: state ? state.goalFromShot : false,
    goalShotCharge: state ? state.goalShotCharge : 0,
    goalFromOwnHalf: state ? state.goalFromOwnHalf : false,
    won: state ? state.score[0] > state.score[1] : false,
    ...extra,
  };
}

function endMatch() {
  matchesPlayed += 1;
  saveMatchesPlayed(matchesPlayed);
  const ctx = medalContext();
  const fresh = checkMedals(medals, 'match-end', ctx);
  newMedals = fresh;
  if (mode === 'cup' && cup) {
    const result = advanceCup(cup, match.state.score[0], match.state.score[1]);
    const cupFresh = checkMedals(medals, 'cup-end', medalContext());
    newMedals = [...fresh, ...cupFresh];
    if (result === 'won') announce('Champions! You lift the Volta Charge Cup!');
    else if (result === 'lost') announce('Knocked out of the cup.');
    screen = SCREEN_CUP;
    return;
  }
  screen = SCREEN_OVER;
  const s = match.state.score;
  announce(`Full time. ${TEAMS[homeIndex].name} ${s[0]}, ${TEAMS[awayIndex].name} ${s[1]}.`);
}


function activateButton(id) {
  audio.unlock();
  if (id === 'play') {
    screen = SCREEN_MODE;
  } else if (id === 'medals') {
    screen = SCREEN_MEDALS;
  } else if (id === 'back' || id === 'menu') {
    match = null;
    screen = SCREEN_TITLE;
  } else if (id.startsWith('mode-')) {
    mode = MODES[Number(id.slice(5))].id;
    screen = SCREEN_TEAM;
  } else if (id.startsWith('team-')) {
    homeIndex = Number(id.slice(5));
    screen = SCREEN_PITCH;
  } else if (id.startsWith('pitch-')) {
    pitchIndex = Number(id.slice(6));
    if (mode === 'cup') startCup();
    else if (mode === 'shootout') startShootout();
    else if (mode === 'practice') startMatch(MATCH_SECONDS, true);
    else startMatch(MATCH_SECONDS, false);
  } else if (id === 'resume') {
    screen = SCREEN_PLAY;
  } else if (id === 'rematch') {
    if (mode === 'cup') startCup();
    else if (mode === 'shootout') startShootout();
    else if (mode === 'practice') startMatch(MATCH_SECONDS, true);
    else startMatch(MATCH_SECONDS, false);
  } else if (id === 'cup-next') {
    if (cup && cup.over) {
      screen = SCREEN_TITLE;
    } else if (cup) {
      const opp = nextOpponent(cup);
      awayIndex = opp;
      match = createMatch(random, homeIndex, awayIndex, CUP_MATCH_SECONDS, false);
      newMedals = [];
      screen = SCREEN_PLAY;
      announce(`Cup ${cup.round === 'QF' ? 'quarter-final' : cup.round === 'SF' ? 'semi-final' : 'final'}. ${TEAMS[homeIndex].name} against ${TEAMS[opp].name}.`);
    }
  }
}

function buttonAt(x, y) {
  for (const b of renderer.menuButtons(frame())) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b.id;
  }
  return null;
}

function runShot(name) {
  match = createMatch(random, 0, 1, MATCH_SECONDS, false);
  const scene = stageShot(name, match);
  screen = scene.screen;
  newMedals = [];
  let painted = 0;
  function paint() {
    renderer.draw(frame());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let accumulator = 0;
  let last = performance.now();

  function handleMenuClick() {
    const id = buttonAt(input.mouse.x, input.mouse.y);
    if (id) activateButton(id);
  }

  function handlePlayActions(actions) {
    const state = match.state;
    if (actions & ACTION_MUTE) audio.toggleMute();
    if (actions & ACTION_PAUSE) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
      return;
    }
    const controlled = state.players[state.controlled];
    if (actions & ACTION_PASS) {
      const hadBall = state.ball.owner === controlled;
      const ev = doPass(state, controlled, { x: input.mouse.x, y: input.mouse.y });
      if (hadBall) audio.pass();
      if (ev & EVENT_CHARGED_PASS) announce(`Charge ${state.charge} of 5.`);
    }
    if (actions & ACTION_SHOOT) {
      const spent = doShoot(state, controlled, input.mouse.y);
      if (spent >= 0) audio.kick(spent >= 3);
    }
    if (actions & ACTION_TACKLE) {
      if (doTackle(state, controlled)) audio.tackle();
    }
  }

  function ballMoved(state) {
    return state.ball.owner === null;
  }

  function frameStep(now) {
    requestAnimationFrame(frameStep);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    time += dt;
    const actions = input.takeActions();
    const isMenu = [SCREEN_TITLE, SCREEN_MODE, SCREEN_TEAM, SCREEN_PITCH, SCREEN_MEDALS, SCREEN_CUP].includes(screen);

    if (isMenu) {
      hover = buttonAt(input.mouse.x, input.mouse.y);
      if (actions & ACTION_PASS) handleMenuClick();
      if (actions & ACTION_CONFIRM) {
        const first = renderer.menuButtons(frame())[0];
        if (first) activateButton(first.id);
      }
      // The attract match plays itself behind the menu.
      accumulator += dt;
      while (accumulator >= STEP) {
        botStep(attract, STEP);
        accumulator -= STEP;
      }
    } else if (screen === SCREEN_PLAY && match) {
      handlePlayActions(actions);
      accumulator += dt;
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        const events = stepMatch(match, STEP, {
          dir: input.direction(), sprint: input.sprinting(), actions: 0, mouse: input.mouse,
        });
        if (events & EVENT_GOAL) {
          audio.goal();
          const scored = match.state.lastGoalTeam === 0;
          const fresh = checkMedals(medals, 'goal', medalContext({ scored }));
          newMedals = [...newMedals, ...fresh];
        }
        if (events & EVENT_SAVE) audio.save();
        if (events & EVENT_TACKLE) audio.tackle();
        if (events & EVENT_OVER) endMatch();
        accumulator -= STEP;
      }
    } else if (screen === SCREEN_PAUSED) {
      if (actions & ACTION_PAUSE || actions & ACTION_CONFIRM) screen = SCREEN_PLAY;
      else if (actions & ACTION_PASS) handleMenuClick();
      hover = buttonAt(input.mouse.x, input.mouse.y);
    } else if (screen === SCREEN_OVER) {
      hover = buttonAt(input.mouse.x, input.mouse.y);
      if (actions & ACTION_PASS) handleMenuClick();
      if (actions & ACTION_CONFIRM) activateButton('rematch');
    } else if (screen === SCREEN_SHOOTOUT && shootout) {
      const s = shootout.state;
      const dir = input.direction();
      if (s.turn === 1 && s.phase === 'aim') {
        if (dir.x < -0.3) setDive(s, 'left');
        else if (dir.x > 0.3) setDive(s, 'right');
        else if (dir.y < -0.3) setDive(s, 'center');
      }
      if (s.turn === 0 && s.phase === 'aim') setAim(s, input.mouse.x, input.mouse.y);
      const kicksBefore = s.kicks.length;
      const wasOver = s.over;
      stepShootout(shootout, dt, !!(actions & (ACTION_PASS | ACTION_SHOOT | ACTION_CONFIRM)));
      if (s.kicks.length > kicksBefore) {
        const lastKick = s.kicks[s.kicks.length - 1];
        if (lastKick.scored) audio.goal();
        else audio.save();
      }
      if (s.over && !wasOver) {
        audio.whistle(true);
        const fresh = checkMedals(medals, 'shootout-end', medalContext());
        newMedals = fresh;
        announce(s.winner === 0 ? 'You win the shootout!' : 'You lose the shootout.');
      }
      if (s.over && (actions & (ACTION_PASS | ACTION_CONFIRM))) {
        shootout = null;
        screen = SCREEN_TITLE;
      }
    }

    renderer.draw(frame());
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Volta Charge Cup. Press Space or click Play.');
  requestAnimationFrame(frameStep);
}

if (shot) runShot(shot);
else runGame();
