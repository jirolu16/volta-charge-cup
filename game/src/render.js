// Drawing only: the world's state and the current screen in, pixels out. The
// 1280x720 playfield is scaled to fit the window and centred, the margin
// filled with the backdrop colour. Canvas shapes and text only, no images.
import { FIELD, FONT, GOAL, PALETTE, PITCH } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_MODE = 'mode';
export const SCREEN_TEAM = 'team';
export const SCREEN_PITCH = 'pitch';
export const SCREEN_MEDALS = 'medals';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_CUP = 'cup';
export const SCREEN_SHOOTOUT = 'shootout';

const PANEL = { width: 640, line: 32 };

function circle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, weight) {
    const key = `${size}:${weight || ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? `${weight} ` : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.fillText(value, x, y);
  }

  function drawCrowd(pitchDef, excite, time) {
    const cols = pitchDef.crowd;
    const jump = excite * 7;
    // Dots around all four sides of the pitch, bouncing when the crowd roars.
    for (let side = 0; side < 4; side += 1) {
      const count = side < 2 ? 46 : 22;
      for (let i = 0; i < count; i += 1) {
        const t = (i + 0.5) / count;
        let x;
        let y;
        if (side === 0) {
          x = 20 + t * (FIELD.width - 40);
          y = 34;
        } else if (side === 1) {
          x = 20 + t * (FIELD.width - 40);
          y = FIELD.height - 34;
        } else if (side === 2) {
          x = 26;
          y = 70 + t * (FIELD.height - 140);
        } else {
          x = FIELD.width - 26;
          y = 70 + t * (FIELD.height - 140);
        }
        const bounce = Math.abs(Math.sin(time * 6 + i * 1.7)) * jump;
        context.fillStyle = cols[(i + side) % cols.length];
        circle(context, x, y - bounce, 5);
      }
    }
  }

  function drawPitch(pitchDef, state, time) {
    context.fillStyle = '#0d141b';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    drawCrowd(pitchDef, state ? state.crowd : 0, time);
    // Striped grass.
    const stripeW = (PITCH.right - PITCH.left) / 12;
    for (let i = 0; i < 12; i += 1) {
      context.fillStyle = i % 2 === 0 ? pitchDef.grass : pitchDef.stripe;
      context.fillRect(PITCH.left + i * stripeW, PITCH.top, stripeW, PITCH.bottom - PITCH.top);
    }
    // Lines: boundary, halfway (the golden CHARGE LINE), centre, boxes.
    context.strokeStyle = pitchDef.line;
    context.lineWidth = 3;
    context.strokeRect(PITCH.left, PITCH.top, PITCH.right - PITCH.left, PITCH.bottom - PITCH.top);
    const midX = (PITCH.left + PITCH.right) / 2;
    const midY = (PITCH.top + PITCH.bottom) / 2;
    // The charge line glows gold: pass from your own half to charge the shot.
    context.strokeStyle = '#ffd23e';
    context.lineWidth = 4;
    context.beginPath();
    context.moveTo(midX, PITCH.top);
    context.lineTo(midX, PITCH.bottom);
    context.stroke();
    context.strokeStyle = pitchDef.line;
    context.lineWidth = 3;
    context.beginPath();
    context.arc(midX, midY, 70, 0, Math.PI * 2);
    context.stroke();
    circle(context, midX, midY, 4);
    for (const side of [0, 1]) {
      const gx = side === 0 ? PITCH.left : PITCH.right;
      const dir = side === 0 ? 1 : -1;
      context.strokeRect(Math.min(gx, gx + dir * 130), midY - 150, 130, 300);
      context.strokeRect(Math.min(gx, gx + dir * 56), midY - 90, 56, 180);
      context.beginPath();
      context.arc(gx + dir * 96, midY, 4, 0, Math.PI * 2);
      context.fillStyle = pitchDef.line;
      context.fill();
    }
    text('CHARGE LINE', midX, PITCH.top - 10, 15, '#ffd23e', 'center', '700');
    // Goals: white frames with a net behind the line.
    for (const side of [0, 1]) {
      const gx = side === 0 ? PITCH.left : PITCH.right;
      const dir = side === 0 ? -1 : 1;
      context.fillStyle = 'rgba(255,255,255,0.16)';
      context.fillRect(Math.min(gx, gx + dir * GOAL.depth), midY - GOAL.halfHeight, GOAL.depth, GOAL.halfHeight * 2);
      context.strokeStyle = '#ffffff';
      context.lineWidth = 5;
      context.beginPath();
      context.moveTo(gx, midY - GOAL.halfHeight);
      context.lineTo(gx + dir * GOAL.depth, midY - GOAL.halfHeight);
      context.lineTo(gx + dir * GOAL.depth, midY + GOAL.halfHeight);
      context.lineTo(gx, midY + GOAL.halfHeight);
      context.stroke();
    }
  }


  function drawPlayers(state, teams) {
    for (const p of state.players) {
      const def = teams[p.team];
      const isControlled = state.players[state.controlled] === p;
      // Shadow.
      context.fillStyle = 'rgba(0,0,0,0.25)';
      circle(context, p.x + 2, p.y + 4, 15);
      // Shirt.
      context.fillStyle = def.color;
      circle(context, p.x, p.y, 15);
      context.strokeStyle = def.trim;
      context.lineWidth = 2.5;
      context.beginPath();
      context.arc(p.x, p.y, 15, 0, Math.PI * 2);
      context.stroke();
      // Number.
      text(String(p.num), p.x, p.y + 5, 14, '#ffffff', 'center', '700');
      // Facing tick.
      context.strokeStyle = '#ffffff';
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(p.x + p.faceX * 12, p.y - 6);
      context.lineTo(p.x + p.faceX * 20, p.y);
      context.lineTo(p.x + p.faceX * 12, p.y + 6);
      context.stroke();
      if (p.slide > 0) {
        context.strokeStyle = 'rgba(255,255,255,0.7)';
        context.lineWidth = 3;
        context.beginPath();
        context.arc(p.x, p.y, 22, 0, Math.PI * 2);
        context.stroke();
      }
      if (isControlled) {
        // Gold ring and stamina bar under the player you drive.
        context.strokeStyle = '#ffd23e';
        context.lineWidth = 3;
        context.beginPath();
        context.arc(p.x, p.y, 21, 0, Math.PI * 2);
        context.stroke();
        context.fillStyle = 'rgba(0,0,0,0.45)';
        context.fillRect(p.x - 18, p.y + 24, 36, 6);
        context.fillStyle = p.stamina > 25 ? '#4ade80' : '#e5534b';
        context.fillRect(p.x - 18, p.y + 24, 36 * (p.stamina / 100), 6);
        text(p.name.toUpperCase(), p.x, p.y - 26, 13, '#ffffff', 'center', '700');
      }
    }
  }

  function drawBall(state) {
    const ball = state.ball;
    // Shadow stays on the ground; the ball rises with its height.
    context.fillStyle = 'rgba(0,0,0,0.35)';
    circle(context, ball.x + 3, ball.y + 4, 9 - Math.min(4, ball.z / 12));
    const by = ball.y - ball.z;
    context.fillStyle = '#ffffff';
    circle(context, ball.x, by, 9);
    context.fillStyle = '#1f2937';
    circle(context, ball.x - 2, by - 2, 3);
    context.strokeStyle = '#94a3b8';
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(ball.x, by, 9, 0, Math.PI * 2);
    context.stroke();
    if (ball.shotCharge >= 3) {
      context.strokeStyle = '#ffb020';
      context.lineWidth = 2.5;
      context.beginPath();
      context.arc(ball.x, by, 14, 0, Math.PI * 2);
      context.stroke();
    }
  }

  function drawConfetti(state) {
    for (const c of state.confetti) {
      context.fillStyle = c.color;
      context.fillRect(c.x, c.y, c.size, c.size * 0.6);
    }
  }

  function formatClock(seconds) {
    const total = Math.max(0, Math.ceil(seconds));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  /** The scoreboard: teams, score, clock, and the five Charge pips. */
  function drawHud(state, teams, modeName) {
    const home = teams[0];
    const away = teams[1];
    const cy = 30;
    context.fillStyle = 'rgba(10,16,22,0.82)';
    context.fillRect(330, 8, 620, 52);
    context.strokeStyle = '#2c3a48';
    context.lineWidth = 2;
    context.strokeRect(330, 8, 620, 52);
    text(home.short, 350, cy + 8, 26, home.color === '#f8fafc' ? '#ffffff' : home.color, 'left', '800');
    text(String(state.score[0]), 500, cy + 9, 30, '#ffffff', 'center', '800');
    text('-', 545, cy + 9, 26, PALETTE.muted, 'center', '700');
    text(String(state.score[1]), 590, cy + 9, 30, '#ffffff', 'center', '800');
    text(away.short, 640, cy + 8, 26, away.color, 'left', '800');
    text(formatClock(state.clock), 800, cy + 8, 26, '#ffd23e', 'left', '800');
    // Charge pips: each early pass lights one.
    text('CHARGE', 880, cy - 2, 12, '#ffb020', 'left', '700');
    for (let i = 0; i < 5; i += 1) {
      context.fillStyle = i < state.charge ? '#ffb020' : 'rgba(255,255,255,0.18)';
      context.beginPath();
      context.arc(896 + i * 12, cy + 10, 5, 0, Math.PI * 2);
      context.fill();
    }
    text(modeName, 640, 664, 14, PALETTE.muted, 'center');
  }

  function drawBanner(message, sub) {
    context.fillStyle = 'rgba(10,16,22,0.55)';
    context.fillRect(0, 250, FIELD.width, 130);
    text(message, FIELD.width / 2, 330, 84, '#ffd23e', 'center', '900');
    if (sub) text(sub, FIELD.width / 2, 366, 22, '#ffffff', 'center');
  }

  function drawPanel(title, lines, prompt) {
    const height = 120 + lines.length * PANEL.line + 64;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, PANEL.width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 72, 44, PALETTE.text, 'center', '800');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + 122 + index * PANEL.line, 20, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 26, 22, PALETTE.gold, 'center');
  }


  /** Button rects for the current screen, so the loop can hit-test clicks. */
  function menuButtons(ui) {
    const buttons = [];
    const row = (y, labels) => {
      const total = labels.length * 220 + (labels.length - 1) * 20;
      let x = (FIELD.width - total) / 2;
      for (const label of labels) {
        buttons.push({ id: label.id, x, y, w: 220, h: 56, label: label.text });
        x += 240;
      }
    };
    if (ui.screen === SCREEN_TITLE) row(500, [{ id: 'play', text: 'PLAY' }, { id: 'medals', text: 'MEDALS' }]);
    else if (ui.screen === SCREEN_MODE) {
      for (let i = 0; i < 4; i += 1) buttons.push({ id: `mode-${i}`, x: 90 + i * 300, y: 260, w: 270, h: 170, label: '' });
    } else if (ui.screen === SCREEN_TEAM) {
      for (let i = 0; i < 8; i += 1) buttons.push({ id: `team-${i}`, x: 60 + (i % 4) * 305, y: 200 + Math.floor(i / 4) * 190, w: 285, h: 170, label: '' });
    } else if (ui.screen === SCREEN_PITCH) {
      for (let i = 0; i < 6; i += 1) buttons.push({ id: `pitch-${i}`, x: 90 + (i % 3) * 390, y: 210 + Math.floor(i / 3) * 190, w: 360, h: 170, label: '' });
    } else if (ui.screen === SCREEN_MEDALS) {
      row(620, [{ id: 'back', text: 'BACK' }]);
    } else if (ui.screen === SCREEN_PAUSED) row(490, [{ id: 'resume', text: 'RESUME' }, { id: 'menu', text: 'MAIN MENU' }]);
    else if (ui.screen === SCREEN_OVER) row(520, [{ id: 'rematch', text: 'REMATCH' }, { id: 'menu', text: 'MAIN MENU' }]);
    else if (ui.screen === SCREEN_CUP) row(560, [{ id: 'cup-next', text: 'NEXT MATCH' }, { id: 'menu', text: 'MAIN MENU' }]);
    return buttons;
  }

  function drawButton(b, selected) {
    context.fillStyle = selected ? '#ffd23e' : PALETTE.panel;
    context.fillRect(b.x, b.y, b.w, b.h);
    context.strokeStyle = selected ? '#ffd23e' : PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(b.x, b.y, b.w, b.h);
    if (b.label) text(b.label, b.x + b.w / 2, b.y + b.h / 2 + 8, 22, selected ? '#1a2430' : PALETTE.text, 'center', '800');
  }

  function drawTitle(ui) {
    text('VOLTA CHARGE CUP', FIELD.width / 2, 150, 72, '#ffd23e', 'center', '900');
    text('pass before the halfway line: every early pass charges your next shot', FIELD.width / 2, 196, 22, PALETTE.text, 'center');
    text('8 teams · 40 players · 6 pitches · 4 modes · 3-round cup · 12 medals', FIELD.width / 2, 228, 18, PALETTE.muted, 'center');
    for (const b of menuButtons(ui)) drawButton(b, ui.hover === b.id);
    text('WASD / arrows move · Shift sprint · Space or click pass · J or right-click shoot · X tackle · P pause · M mute', FIELD.width / 2, 600, 16, PALETTE.muted, 'center');
    text(ui.medalsUnlocked > 0 ? `Medals unlocked: ${ui.medalsUnlocked} / 12` : 'No medals yet: score a goal to earn your first', FIELD.width / 2, 662, 16, PALETTE.gold, 'center');
  }

  function drawModeSelect(ui) {
    text('CHOOSE A MODE', FIELD.width / 2, 150, 44, PALETTE.text, 'center', '800');
    for (let i = 0; i < 4; i += 1) {
      const b = menuButtons(ui)[i];
      const mode = ui.modes[i];
      drawButton(b, ui.hover === b.id);
      text(mode.name, b.x + b.w / 2, b.y + 52, 26, ui.hover === b.id ? '#1a2430' : PALETTE.text, 'center', '800');
      text(mode.desc, b.x + b.w / 2, b.y + 92, 15, ui.hover === b.id ? '#3a2a12' : PALETTE.muted, 'center');
    }
    text('Click a mode, or use 1-4 then Enter', FIELD.width / 2, 500, 18, PALETTE.muted, 'center');
  }

  function drawTeamSelect(ui) {
    text('CHOOSE YOUR TEAM', FIELD.width / 2, 150, 44, PALETTE.text, 'center', '800');
    for (let i = 0; i < 8; i += 1) {
      const b = menuButtons(ui)[i];
      const team = ui.teams[i];
      drawButton(b, ui.hover === b.id);
      context.fillStyle = team.color;
      circle(context, b.x + 40, b.y + 40, 18);
      text(team.short, b.x + 40, b.y + 46, 15, '#ffffff', 'center', '800');
      text(team.name, b.x + 70, b.y + 48, 22, ui.hover === b.id ? '#1a2430' : PALETTE.text, 'left', '800');
      text(team.players.map((p) => `${p.name} ${p.num}`).join(' · '), b.x + 20, b.y + 92, 14, ui.hover === b.id ? '#3a2a12' : PALETTE.muted, 'left');
      text(`Strength ${Math.round(team.strength * 100)}`, b.x + 20, b.y + 122, 14, PALETTE.gold, 'left');
    }
  }

  function drawPitchSelect(ui) {
    text('CHOOSE YOUR PITCH', FIELD.width / 2, 150, 44, PALETTE.text, 'center', '800');
    for (let i = 0; i < 6; i += 1) {
      const b = menuButtons(ui)[i];
      const pitch = ui.pitches[i];
      context.fillStyle = pitch.grass;
      context.fillRect(b.x, b.y, b.w, b.h);
      context.strokeStyle = pitch.line;
      context.lineWidth = 2;
      context.strokeRect(b.x + 8, b.y + 8, b.w - 16, b.h - 16);
      context.beginPath();
      context.moveTo(b.x + b.w / 2, b.y + 8);
      context.lineTo(b.x + b.w / 2, b.y + b.h - 8);
      context.stroke();
      if (ui.hover === b.id) {
        context.strokeStyle = '#ffd23e';
        context.lineWidth = 4;
        context.strokeRect(b.x, b.y, b.w, b.h);
      }
      text(pitch.name, b.x + b.w / 2, b.y + b.h / 2 + 8, 26, '#ffffff', 'center', '800');
    }
  }

  function drawMedals(ui) {
    text('MEDALS', FIELD.width / 2, 110, 44, PALETTE.text, 'center', '800');
    text(`${ui.medalsUnlocked} of 12 unlocked`, FIELD.width / 2, 146, 18, PALETTE.gold, 'center');
    for (let i = 0; i < 12; i += 1) {
      const medal = ui.medals[i];
      const x = 90 + (i % 4) * 300;
      const y = 180 + Math.floor(i / 4) * 130;
      const got = ui.unlocked.has(medal.id);
      context.fillStyle = got ? '#2c3a48' : PALETTE.panel;
      context.fillRect(x, y, 270, 110);
      context.strokeStyle = got ? '#ffd23e' : PALETTE.panelEdge;
      context.lineWidth = 2;
      context.strokeRect(x, y, 270, 110);
      text(got ? '★' : '☆', x + 24, y + 44, 30, got ? '#ffd23e' : PALETTE.muted, 'left');
      text(medal.name, x + 64, y + 40, 20, got ? PALETTE.text : PALETTE.muted, 'left', '700');
      text(medal.desc, x + 64, y + 68, 14, PALETTE.muted, 'left');
    }
    for (const b of menuButtons(ui)) drawButton(b, ui.hover === b.id);
  }

  function drawCup(ui) {
    text('VOLTA CHARGE CUP', FIELD.width / 2, 110, 44, PALETTE.text, 'center', '800');
    const cup = ui.cup;
    text(`Round: ${cup.round === 'QF' ? 'Quarter-final' : cup.round === 'SF' ? 'Semi-final' : cup.round === 'F' ? 'Final' : 'Over'}`, FIELD.width / 2, 150, 20, PALETTE.gold, 'center');
    const rounds = ['QF', 'SF', 'F'];
    for (let r = 0; r < 3; r += 1) {
      const name = ['Quarter-finals', 'Semi-finals', 'Final'][r];
      const x = 120 + r * 380;
      text(name, x + 130, 200, 20, PALETTE.muted, 'center', '700');
      const ties = cup.rounds[rounds[r]];
      for (let i = 0; i < ties.length; i += 1) {
        const y = 230 + i * (r === 0 ? 70 : 110);
        const tie = ties[i];
        const a = ui.teams[tie.a];
        const b = ui.teams[tie.b];
        const score = tie.score ? `${tie.score.a} - ${tie.score.b}` : 'vs';
        context.fillStyle = tie.a === cup.playerTeam || tie.b === cup.playerTeam ? '#2c3a48' : PALETTE.panel;
        context.fillRect(x, y, 260, 56);
        context.strokeStyle = PALETTE.panelEdge;
        context.strokeRect(x, y, 260, 56);
        text(`${a.short}  ${score}  ${b.short}`, x + 130, y + 36, 20, PALETTE.text, 'center', '700');
      }
    }
    text(`Your cup goals: ${cup.cupGoals}`, FIELD.width / 2, 500, 20, PALETTE.text, 'center');
    if (cup.over) {
      text(cup.won ? 'CHAMPIONS! You lift the Volta Charge Cup!' : 'Knocked out. The cup run ends here.', FIELD.width / 2, 534, 22, cup.won ? '#ffd23e' : PALETTE.danger, 'center', '800');
    } else {
      const opp = ui.teams[ui.nextOpponent];
      text(`Next: ${ui.teams[cup.playerTeam].name} vs ${opp.name}`, FIELD.width / 2, 534, 22, PALETTE.text, 'center', '800');
    }
    for (const b of menuButtons(ui)) drawButton(b, ui.hover === b.id);
  }

  function drawShootout(ui) {
    const s = ui.shootout;
    const home = ui.teams[s.homeIndex];
    const away = ui.teams[s.awayIndex];
    text(`${home.short} ${s.userScore} - ${s.aiScore} ${away.short}`, FIELD.width / 2, 60, 30, PALETTE.text, 'center', '800');
    text(`Round ${Math.min(s.round, 5)} of 5`, FIELD.width / 2, 92, 18, PALETTE.muted, 'center');
    for (let i = 0; i < s.kicks.length; i += 1) {
      const k = s.kicks[i];
      const x = 480 + i * 32;
      const y = 120;
      context.fillStyle = k.scored ? '#4ade80' : '#e5534b';
      circle(context, x, y, 10);
      text(k.team === 0 ? 'Y' : 'A', x, y + 4, 12, '#ffffff', 'center', '700');
    }
    if (s.phase === 'aim') {
      if (s.turn === 0) {
        text('Aim with the mouse, click or press Space to shoot', FIELD.width / 2, 660, 20, PALETTE.gold, 'center');
        context.strokeStyle = '#ffd23e';
        context.lineWidth = 3;
        context.beginPath();
        context.arc(s.aim.x, s.aim.y, 16, 0, Math.PI * 2);
        context.stroke();
        context.beginPath();
        context.moveTo(s.aim.x - 22, s.aim.y);
        context.lineTo(s.aim.x + 22, s.aim.y);
        context.moveTo(s.aim.x, s.aim.y - 22);
        context.lineTo(s.aim.x, s.aim.y + 22);
        context.stroke();
      } else {
        text('They are about to shoot! Pick a dive: ← left · ↑ centre · → right, then Space', FIELD.width / 2, 660, 20, PALETTE.gold, 'center');
        text(`Dive: ${s.dive.toUpperCase()}${s.diveLocked ? ' (locked)' : ''}`, FIELD.width / 2, 690, 18, PALETTE.text, 'center');
      }
    }
    if (s.message) drawBanner(s.message, s.over ? 'Press Space or click for the menu' : '');
  }


  /** Paint one frame: the pitch and the game, then the HUD or a menu for the screen. */
  function draw(f) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    const time = f.time || 0;

    if (f.screen === SCREEN_PLAY || f.screen === SCREEN_PAUSED || f.screen === SCREEN_OVER) {
      const state = f.match;
      drawPitch(f.pitchDef, state, time);
      drawPlayers(state, f.playingTeams);
      drawBall(state);
      drawConfetti(state);
      drawHud(state, f.playingTeams, f.modeName);
      if (state.banner) drawBanner(state.banner, state.bannerTimer > 0 ? '' : '');
      if (f.screen === SCREEN_PAUSED) {
        drawPanel('Paused', ['The clock is waiting for you.'], 'Press P or click Resume');
        for (const b of menuButtons(f)) drawButton(b, f.hover === b.id);
      } else if (f.screen === SCREEN_OVER) {
        const won = state.score[0] > state.score[1];
        const title = state.score[0] === state.score[1] ? 'Draw' : won ? 'You win!' : 'You lose';
        const lines = [
          `${f.playingTeams[0].name} ${state.score[0]} - ${state.score[1]} ${f.playingTeams[1].name}`,
          `Goals ${state.stats.goals} · Charged passes ${state.stats.chargedPasses} · Saves ${state.stats.saves}`,
          f.newMedals && f.newMedals.length > 0 ? `New medal: ${f.newMedals.join(', ')}` : 'Full time. The crowd heads home.',
        ];
        drawPanel(title, lines, 'Rematch or back to the menu');
        for (const b of menuButtons(f)) drawButton(b, f.hover === b.id);
      }
      return;
    }

    if (f.screen === SCREEN_SHOOTOUT) {
      const s = f.shootout;
      drawPitch(f.pitchDef, null, time);
      // The keeper on the line, the kicker at the spot, the ball between them.
      context.fillStyle = f.playingTeams[1].color;
      circle(context, s.keeper.x, s.keeper.y, 15);
      text('1', s.keeper.x, s.keeper.y + 5, 14, '#ffffff', 'center', '700');
      context.fillStyle = f.playingTeams[0].color;
      circle(context, s.kicker.x, s.kicker.y, 15);
      text('9', s.kicker.x, s.kicker.y + 5, 14, '#ffffff', 'center', '700');
      context.fillStyle = '#ffffff';
      circle(context, s.ball.x, s.ball.y - s.ball.z, 9);
      context.fillStyle = '#1f2937';
      circle(context, s.ball.x - 2, s.ball.y - s.ball.z - 2, 3);
      drawShootout(f);
      return;
    }

    // Menu screens play over a live pitch backdrop.
    drawPitch(f.pitchDef, f.match, time);
    if (f.match) {
      drawPlayers(f.match, f.playingTeams);
      drawBall(f.match);
    }
    context.fillStyle = 'rgba(10,16,22,0.45)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    if (f.screen === SCREEN_TITLE) drawTitle(f);
    else if (f.screen === SCREEN_MODE) drawModeSelect(f);
    else if (f.screen === SCREEN_TEAM) drawTeamSelect(f);
    else if (f.screen === SCREEN_PITCH) drawPitchSelect(f);
    else if (f.screen === SCREEN_MEDALS) drawMedals(f);
    else if (f.screen === SCREEN_CUP) drawCup(f);
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, menuButtons };
}
