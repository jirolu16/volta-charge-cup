// Volta Charge Cup: every tuning number, team, pitch and medal in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the
// window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };
export const STEP = 1 / 60;
export const MATCH_SECONDS = 120;
export const CUP_MATCH_SECONDS = 90;

/** The pitch rectangle and the two goal mouths, in logical pixels. */
export const PITCH = { left: 70, top: 90, right: 1210, bottom: 630 };
export const GOAL = { halfHeight: 62, depth: 26 };
export const MID_X = (PITCH.left + PITCH.right) / 2;

export const BALL = { radius: 9, friction: 0.62, maxSpeed: 980 };
export const PLAYER = { radius: 15, walkSpeed: 235, sprintSpeed: 320, staminaDrain: 26, staminaRegen: 13 };
export const CHARGE_MAX = 5;
export const TACKLE_RANGE = 34;
export const TACKLE_COOLDOWN = 1.4;

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const MEDALS_KEY = 'volta-charge-cup.medals';
export const MATCHES_KEY = 'volta-charge-cup.matches';

/**
 * The hook: the CHARGE LINE is the halfway line. A pass made while the passer
 * stands in their own half adds one Charge (max 5). Shooting spends all Charge:
 * each pip adds speed and accuracy, and 3+ pips make a rising CHARGED shot.
 * Pass early, shoot loaded: that is the whole game.
 */

/** 8 teams, 40 named players: 1 goalkeeper + 4 outfielders each. */
export const TEAMS = [
  {
    name: 'Bantul Volcanoes', short: 'VOL', color: '#d23c2e', trim: '#ffd23e', strength: 0.72,
    players: [
      { name: 'Raka', num: 1, role: 'GK', speed: 190, shot: 0.5 },
      { name: 'Dimas', num: 4, role: 'DF', speed: 205, shot: 0.62 },
      { name: 'Bimo', num: 8, role: 'MF', speed: 225, shot: 0.74 },
      { name: 'Sinta', num: 9, role: 'FW', speed: 240, shot: 0.9 },
      { name: 'Agus', num: 11, role: 'FW', speed: 235, shot: 0.86 },
    ],
  },
  {
    name: 'Harbor Gulls', short: 'GUL', color: '#2e6fd2', trim: '#ffffff', strength: 0.68,
    players: [
      { name: 'Nadia', num: 1, role: 'GK', speed: 188, shot: 0.5 },
      { name: 'Fajar', num: 3, role: 'DF', speed: 208, shot: 0.6 },
      { name: 'Laras', num: 6, role: 'MF', speed: 222, shot: 0.72 },
      { name: 'Timo', num: 10, role: 'FW', speed: 238, shot: 0.88 },
      { name: 'Wulan', num: 7, role: 'FW', speed: 232, shot: 0.84 },
    ],
  },
  {
    name: 'Desert Foxes', short: 'FOX', color: '#e07b1f', trim: '#3a2a12', strength: 0.66,
    players: [
      { name: 'Zaki', num: 1, role: 'GK', speed: 186, shot: 0.5 },
      { name: 'Hana', num: 2, role: 'DF', speed: 206, shot: 0.61 },
      { name: 'Rafi', num: 5, role: 'MF', speed: 220, shot: 0.73 },
      { name: 'Dewi', num: 9, role: 'FW', speed: 236, shot: 0.87 },
      { name: 'Yoga', num: 11, role: 'FW', speed: 230, shot: 0.82 },
    ],
  },
  {
    name: 'Mountain Yaks', short: 'YAK', color: '#2e8b57', trim: '#e8f5e9', strength: 0.64,
    players: [
      { name: 'Tashi', num: 1, role: 'GK', speed: 184, shot: 0.5 },
      { name: 'Budi', num: 5, role: 'DF', speed: 204, shot: 0.59 },
      { name: 'Maya', num: 8, role: 'MF', speed: 218, shot: 0.71 },
      { name: 'Eko', num: 10, role: 'FW', speed: 234, shot: 0.85 },
      { name: 'Rani', num: 7, role: 'FW', speed: 228, shot: 0.81 },
    ],
  },
  {
    name: 'River Otters', short: 'OTT', color: '#0f766e', trim: '#ccfbf1', strength: 0.62,
    players: [
      { name: 'Sari', num: 1, role: 'GK', speed: 182, shot: 0.5 },
      { name: 'Joko', num: 4, role: 'DF', speed: 202, shot: 0.58 },
      { name: 'Putri', num: 6, role: 'MF', speed: 216, shot: 0.7 },
      { name: 'Andi', num: 9, role: 'FW', speed: 232, shot: 0.84 },
      { name: 'Lina', num: 11, role: 'FW', speed: 226, shot: 0.8 },
    ],
  },
  {
    name: 'Sunset Falcons', short: 'FAL', color: '#7c3aed', trim: '#fde68a', strength: 0.6,
    players: [
      { name: 'Arka', num: 1, role: 'GK', speed: 180, shot: 0.5 },
      { name: 'Nina', num: 3, role: 'DF', speed: 200, shot: 0.57 },
      { name: 'Gilang', num: 8, role: 'MF', speed: 214, shot: 0.69 },
      { name: 'Tari', num: 10, role: 'FW', speed: 230, shot: 0.83 },
      { name: 'Bagas', num: 7, role: 'FW', speed: 224, shot: 0.79 },
    ],
  },
  {
    name: 'Snow Leopards', short: 'LEO', color: '#64748b', trim: '#f8fafc', strength: 0.58,
    players: [
      { name: 'Ayu', num: 1, role: 'GK', speed: 178, shot: 0.5 },
      { name: 'Rizky', num: 2, role: 'DF', speed: 198, shot: 0.56 },
      { name: 'Dara', num: 5, role: 'MF', speed: 212, shot: 0.68 },
      { name: 'Fikri', num: 9, role: 'FW', speed: 228, shot: 0.82 },
      { name: 'Intan', num: 11, role: 'FW', speed: 222, shot: 0.78 },
    ],
  },
  {
    name: 'Jungle Jaguars', short: 'JAG', color: '#65a30d', trim: '#1a2e05', strength: 0.56,
    players: [
      { name: 'Kiki', num: 1, role: 'GK', speed: 176, shot: 0.5 },
      { name: 'Doni', num: 4, role: 'DF', speed: 196, shot: 0.55 },
      { name: 'Citra', num: 6, role: 'MF', speed: 210, shot: 0.67 },
      { name: 'Reno', num: 10, role: 'FW', speed: 226, shot: 0.81 },
      { name: 'Vina', num: 7, role: 'FW', speed: 220, shot: 0.77 },
    ],
  },
];

/** 6 pitches: same lines, different ground, light and crowd. */
export const PITCHES = [
  { name: 'Meadow Park', grass: '#3d9b4f', stripe: '#358a45', line: '#f4f6f0', crowd: ['#e11d48', '#f59e0b', '#2563eb', '#f8fafc'] },
  { name: 'Night Lights', grass: '#2c7a3c', stripe: '#276e36', line: '#e8f5e9', crowd: ['#facc15', '#38bdf8', '#f472b6', '#e2e8f0'] },
  { name: 'Desert Bowl', grass: '#c9a35c', stripe: '#bd9650', line: '#fff7e0', crowd: ['#b45309', '#dc2626', '#fef3c7', '#78350f'] },
  { name: 'Snow Field', grass: '#dfe9f2', stripe: '#d3deea', line: '#1e3a5f', crowd: ['#dc2626', '#1d4ed8', '#0f766e', '#111827'] },
  { name: 'Sunset Clay', grass: '#b45a32', stripe: '#a5512d', line: '#ffe8d6', crowd: ['#7c2d12', '#fbbf24', '#f8fafc', '#be185d'] },
  { name: 'Harbor Blue', grass: '#2f6fb2', stripe: '#2a64a1', line: '#eaf4ff', crowd: ['#f59e0b', '#f8fafc', '#ef4444', '#0ea5e9'] },
];

/** 4 modes on the menu. */
export const MODES = [
  { id: 'quick', name: 'Quick Match', desc: 'One match, 2 minutes, first whistle to full time.' },
  { id: 'cup', name: 'Cup', desc: '8-team knockout: quarter-final, semi-final, final.' },
  { id: 'shootout', name: 'Penalty Shootout', desc: '5 kicks each. Aim with the mouse, click to shoot.' },
  { id: 'practice', name: 'Practice', desc: 'No clock, no whistle. Kick about and charge shots.' },
];

/**
 * 12 medals, each with a real unlock rule the game checks while you play.
 * `when` names the moment it is checked: goal, match-end, cup-end, shootout-end.
 */
export const MEDALS = [
  { id: 'first-goal', name: 'First Goal', desc: 'Score your first goal.', when: 'goal' },
  { id: 'hat-trick', name: 'Hat-Trick', desc: 'Score 3 goals in one match.', when: 'goal' },
  { id: 'charged-finisher', name: 'Charged Finisher', desc: 'Score with 4 or more Charge.', when: 'goal' },
  { id: 'long-ranger', name: 'Long Ranger', desc: 'Score from your own half.', when: 'goal' },
  { id: 'playmaker', name: 'Playmaker', desc: 'Make 5 charged passes in one match.', when: 'goal' },
  { id: 'clean-sheet', name: 'Clean Sheet', desc: 'Win a match conceding no goals.', when: 'match-end' },
  { id: 'comeback', name: 'Comeback Kid', desc: 'Win a match you once trailed in.', when: 'match-end' },
  { id: 'iron-wall', name: 'Iron Wall', desc: 'Your keeper makes 3 saves in one match.', when: 'match-end' },
  { id: 'golden-boot', name: 'Golden Boot', desc: 'Score 5 goals across one cup run.', when: 'cup-end' },
  { id: 'cup-champion', name: 'Cup Champion', desc: 'Lift the Volta Charge Cup.', when: 'cup-end' },
  { id: 'shootout-hero', name: 'Shootout Hero', desc: 'Win a penalty shootout.', when: 'shootout-end' },
  { id: 'marathon', name: 'Marathon', desc: 'Play 3 matches in total.', when: 'match-end' },
];

export const PALETTE = {
  backdrop: '#101820',
  panel: '#1a2430',
  panelEdge: '#2c3a48',
  text: '#f2f5f7',
  muted: '#9fb0bd',
  gold: '#f2c94c',
  banner: '#ffd23e',
  charge: '#ffb020',
  danger: '#e5534b',
};
