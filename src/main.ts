import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow-condensed/latin-800-italic.css';
import '@fontsource/barlow-condensed/latin-900-italic.css';
import './style.css';
import type { Arena } from './arena';
import type { BossPose } from './boss';
import type { Point } from './collision';
import { FrameBudget } from './frame-budget';
import { Round } from './game';
import type { GameEvent } from './game';
import { icon, paintIcons } from './icons';
import { Blade } from './input';
import { loadProfile, saveProfile } from './preferences';
import type { Settings } from './preferences';
import { fieldHeight, fixedStep, modes } from './rules';
import type { Mode } from './rules';
import { Sound } from './sound';

type InstallEvent = Event & { prompt: () => Promise<unknown>; userChoice: Promise<{ outcome: string }> };
type Panel = 'settings' | 'help' | 'install' | 'about' | 'pause' | 'result';
const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const home = byId('home'), game = byId('game'), surface = byId('surface');
const play = byId<HTMLButtonElement>('play');
const notice = byId('boot-notice');
const soundButton = byId<HTMLButtonElement>('sound-toggle');
const gameModes = byId('modes'), score = byId('score'), status = byId('round-status');
const floatLayer = byId('float-layer'), flash = byId('hit-flash'), hint = byId('swipe-hint');
const bossHud = byId('boss-hud'), bossHealth = byId('boss-health'), bossInstruction = byId('boss-instruction');
const bossPrompts = {
  arriving: 'Watch for the glowing core',
  shielded: 'Shield up · dodge the thorns',
  charging: 'Core opening…',
  open: 'Slice the glowing core!',
  spent: 'Good hit · wait for the next opening',
} satisfies Record<BossPose['phase'], string>;
const panel = byId<HTMLDialogElement>('panel'), content = byId('panel-content');
const profile = loadProfile();
const release = document.querySelector<HTMLMetaElement>('meta[name="juice-release"]')!.content;
byId('version-badge').textContent = release === 'development' ? 'Dev' : `v${release.split('+')[0]}`;
const sound = new Sound();
const budget = new FrameBudget();
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const query = new URLSearchParams(location.search);
const trace = query.has('diagnostics') ? { frames: [] as number[], latencies: [] as number[] } : undefined;

let selected: Mode = 'survival';
let round: Round | undefined;
let arena: Arena | undefined;
let arenaTask: Promise<Arena> | undefined;
let currentPanel: Panel;
let frameId = 0, previousFrame = 0, accrued = 0;
let stageWidth = 1, stageHeight = 1, worldWidth = 1;
let lastScore = -1, lastStatus = '', startedBest = 0;
let lastBossStatus: string | undefined;
let pendingFeedback: number | undefined;
let streakPopup: HTMLElement | undefined;
let installEvent: InstallEvent | undefined;
let starting = false;

function selectMode(mode: Mode) {
  selected = mode;
  for (const card of gameModes.querySelectorAll<HTMLButtonElement>('button')) {
    const active = card.dataset.mode === selected;
    card.setAttribute('aria-pressed', String(active));
    card.querySelector('.mode-selector')!.innerHTML = icon(active ? 'check' : 'arrow');
  }
}

function renderModes() {
  byId('overall-best').textContent = String(Math.max(...Object.values(profile.best)));
  gameModes.innerHTML = (Object.keys(modes) as Mode[]).map((mode) => {
    const item = modes[mode];
    return `<button type="button" class="mode-card" data-mode="${mode}" style="--mode-color:${item.color}" aria-label="${item.name}" aria-pressed="false">
      <span class="mode-icon">${icon(item.icon)}</span><span class="mode-name">${item.name}</span>
      <span class="mode-selector"></span><span class="mode-description">${item.description}</span>
      <span class="mode-meta"><strong>${item.detail}</strong><span>BEST ${profile.best[mode]}</span></span>
    </button>`;
  }).join('');
  selectMode(selected);
}
gameModes.addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-mode]');
  if (button) selectMode(button.dataset.mode as Mode);
});

function syncSound() {
  soundButton.innerHTML = icon(profile.settings.sound ? 'sound' : 'mute');
  soundButton.setAttribute('aria-label', profile.settings.sound ? 'Mute sound' : 'Unmute sound');
}
soundButton.addEventListener('click', () => {
  profile.settings.sound = !profile.settings.sound;
  if (profile.settings.sound) { sound.unlock(); sound.start(); }
  saveProfile(profile);
  syncSound();
});

function loadArena() {
  arenaTask ??= import('./arena').then(({ Arena }) => Arena.create(query.get('renderer') === 'webgl'))
    .then((ready) => {
      arena = ready;
      surface.prepend(ready.canvas);
      return ready;
    }).catch((error: unknown) => {
      arenaTask = undefined;
      throw error;
    });
  return arenaTask;
}

const effects = () => profile.settings.effects && !reducedMotion.matches;
const blade = new Blade(surface, byId<HTMLCanvasElement>('trail'), {
  begin() { round?.beginGesture(); },
  move(a, b, time, speed) {
    if (!round || round.ended || panel.open) return;
    if (speed > 0.85 && profile.settings.sound) sound.swish();
    const toWorld = (p: Point): Point => ({ x: (p.x / stageWidth - 0.5) * worldWidth, y: (1 - p.y / stageHeight) * fieldHeight });
    const count = round.events.length;
    round.swipe(toWorld(a), toWorld(b));
    if (round.events.length > count && trace) pendingFeedback ??= time;
    processEvents();
    updateHud();
  },
});

function resize() {
  if (game.hidden || !arena) return;
  stageWidth = surface.clientWidth;
  stageHeight = surface.clientHeight;
  worldWidth = arena.resize(stageWidth, stageHeight, effects(), budget.scale);
  blade.resize(stageWidth, stageHeight);
  round?.resize(worldWidth);
}
new ResizeObserver(resize).observe(surface);
reducedMotion.addEventListener('change', resize);

async function startRound() {
  if (starting) return;
  starting = true;
  if (profile.settings.sound) sound.unlock();
  sound.music(false, true);
  play.disabled = true;
  notice.hidden = false;
  notice.textContent = 'Loading the 3D arena…';
  try {
    await loadArena();
    notice.hidden = true;
    panel.close();
    home.hidden = true;
    game.hidden = false;
    resize();
    blade.reset();
    arena!.clear();
    floatLayer.replaceChildren();
    streakPopup = undefined;
    const seed = query.has('diagnostics') && query.has('seed')
      ? Number(query.get('seed')) : Math.floor(Math.random() * 2 ** 32);
    round = new Round(selected, seed, worldWidth);
    startedBest = profile.best[selected];
    lastStatus = '';
    lastBossStatus = undefined;
    lastScore = -1;
    pendingFeedback = undefined;
    if (trace) { trace.frames.length = 0; trace.latencies.length = 0; }
    hint.hidden = false;
    byId('hud-mode').textContent = modes[selected].name;
    updateHud();
    if (profile.settings.sound) sound.start();
    sound.music(profile.settings.sound && profile.settings.music);
    byId('pause').focus({ preventScroll: true });
    resumeFrames();
  } catch (error) {
    console.error('Unable to start the 3D arena', error);
    notice.textContent = 'The 3D arena couldn’t start. Try again after enabling graphics acceleration.';
  } finally {
    play.disabled = false;
    starting = false;
  }
}
play.addEventListener('click', () => { void startRound(); });

function resumeFrames() {
  cancelAnimationFrame(frameId);
  previousFrame = 0;
  budget.resetSample();
  accrued = 0;
  frameId = requestAnimationFrame(frame);
}

function frame(now: number) {
  frameId = 0;
  if (!round || !arena || panel.open || game.hidden) return;
  const delta = previousFrame === 0 ? 0 : Math.max(0, now - previousFrame);
  previousFrame = now;
  if (budget.sample(delta)) resize();
  if (trace && delta > 0 && trace.frames.length < 12_000) trace.frames.push(delta);
  const dt = Math.min(0.05, delta / 1000);
  accrued += dt;
  while (accrued >= fixedStep && !round.ended) {
    round.step();
    accrued -= fixedStep;
  }
  const endedThisFrame = processEvents();
  updateHud();
  arena.frame(round, dt);
  blade.draw(now);
  if (trace && pendingFeedback !== undefined) {
    if (trace.latencies.length < 1024) trace.latencies.push(performance.now() - pendingFeedback);
    pendingFeedback = undefined;
  }
  if (endedThisFrame || round.ended) {
    showPanel('result');
    return;
  }
  frameId = requestAnimationFrame(frame);
}

function showPoints(event: Extract<GameEvent, { type: 'slice' | 'thorn' }>) {
  const message = document.createElement('span');
  message.className = 'float-score';
  const penalty = event.type === 'thorn';
  message.classList.toggle('penalty', penalty);
  message.classList.toggle('combo', !penalty && event.combo > 1);
  if (penalty) {
    message.textContent = selected === 'arcade' ? '−25' : 'THORN!';
  } else {
    if (event.combo > 1) {
      streakPopup?.remove();
      message.innerHTML = `${event.combo}× COMBO <small>+${event.comboTotal}</small>`;
    } else {
      message.textContent = `+${event.points}`;
    }
    streakPopup = message;
  }
  floatAt(message, event.fruit);
}

function floatAt(message: HTMLElement, point: Point) {
  message.style.left = `${Math.min(87, Math.max(13, (point.x / worldWidth + 0.5) * 100))}%`;
  message.style.top = `${Math.min(88, Math.max(15, (1 - point.y / fieldHeight) * 100 - 5))}%`;
  message.addEventListener('animationend', () => message.remove(), { once: true });
  floatLayer.append(message);
}

function bossCallout(text: string, detail: string) {
  const callout = document.createElement('div');
  callout.className = 'boss-callout';
  const titleLine = document.createElement('strong');
  titleLine.textContent = text;
  const detailLine = document.createElement('span');
  detailLine.textContent = detail;
  callout.append(titleLine, detailLine);
  callout.addEventListener('animationend', () => callout.remove(), { once: true });
  floatLayer.append(callout);
}

function processEvents() {
  if (!round || round.events.length === 0) return false;
  let ended = false;
  for (const event of round.events) {
    arena?.event(event, effects());
    if (event.type === 'slice') {
      if (profile.settings.sound) sound.hit(event.combo);
      if (profile.settings.haptics) navigator.vibrate?.(event.combo >= 2 ? 18 : 9);
      showPoints(event);
      hint.hidden = true;
    }
    if (event.type === 'miss' || event.type === 'thorn') {
      if (profile.settings.sound) {
        if (event.type === 'thorn') sound.thorn();
        else sound.miss();
      }
      if (profile.settings.haptics) navigator.vibrate?.([23, 23, 32]);
      flash.classList.remove('flash');
      requestAnimationFrame(() => { if (!game.hidden) flash.classList.add('flash'); });
      if (event.type === 'thorn') showPoints(event);
    }
    switch (event.type) {
      case 'boss-arrival':
        if (profile.settings.sound) sound.bossWarning();
        bossCallout('The Rind King', 'Wait for the core to open');
        break;
      case 'boss-open':
        if (profile.settings.sound) sound.bossOpen();
        break;
      case 'boss-block': {
        if (profile.settings.sound) sound.bossBlock();
        const message = document.createElement('span');
        message.className = 'float-score boss-feedback';
        message.textContent = event.boss.phase === 'spent' ? 'WAIT FOR OPENING' : 'SHIELDED';
        floatAt(message, event.boss);
        break;
      }
      case 'boss-hit':
        if (profile.settings.sound) sound.hit(3);
        if (profile.settings.haptics) navigator.vibrate?.(21);
        break;
      case 'boss-defeat':
        if (profile.settings.sound) sound.bossClear();
        if (profile.settings.haptics) navigator.vibrate?.([24, 30, 17]);
        bossCallout('Rind King sliced', `+${event.points} points`);
        break;
      case 'boss-escape':
        bossCallout('Rind King escaped', 'Fruit waves resume');
        break;
      case 'end':
        ended = true;
        break;
    }
  }
  round.events.length = 0;
  if (round.score > profile.best[round.mode]) {
    profile.best[round.mode] = round.score;
    saveProfile(profile);
  }
  return ended;
}

function updateHud() {
  if (!round) return;
  if (round.score !== lastScore) {
    score.textContent = String(round.score);
    lastScore = round.score;
    byId('hud-best').textContent = `BEST ${profile.best[round.mode]}`;
  }
  const text = round.mode === 'survival' ? String(round.lives) : round.mode === 'arcade' ? String(Math.ceil(round.remaining)) : 'Zen';
  if (lastStatus !== text) {
    lastStatus = text;
    status.innerHTML = round.mode === 'survival' ? Array.from({ length: 3 }, (_, i) =>
      `<span class="${i >= round!.lives ? 'lost' : ''}">${icon('heart')}</span>`).join('') :
      round.mode === 'arcade' ? `${icon('clock')}<strong>${text}s</strong>` : `${icon('infinity')} FREE PLAY`;
    status.setAttribute('aria-label', round.mode === 'survival' ? `${text} lives left` :
      round.mode === 'arcade' ? `${text} seconds left` : 'Free play');
  }
  updateBossHud(round.boss);
  if (round.elapsed > 7) hint.hidden = true;
}

function updateBossHud(boss: BossPose | undefined) {
  const key = boss ? `${boss.phase}:${boss.health}/${boss.maxHealth}` : 'none';
  if (key === lastBossStatus) return;
  lastBossStatus = key;
  bossHud.hidden = !boss;
  game.classList.toggle('boss-active', Boolean(boss));
  if (!boss) return;
  bossHud.dataset.phase = boss.phase;
  bossInstruction.textContent = bossPrompts[boss.phase];
  bossHealth.setAttribute('aria-valuemin', '0');
  bossHealth.setAttribute('aria-valuemax', String(boss.maxHealth));
  bossHealth.setAttribute('aria-valuenow', String(boss.health));
  bossHealth.innerHTML = Array.from({ length: boss.maxHealth }, (_, i) =>
    `<span class="${i < boss.health ? 'charged' : ''}" aria-hidden="true"></span>`).join('');
}

function title(text: string) {
  return `<h2 id="panel-title">${text}</h2>`;
}
function actions(primary: string, secondary = '', mainLabel = '') {
  return `<div class="dialog-actions"><button type="button" class="primary" data-action="${primary}">${mainLabel || 'Done'}</button>${secondary ? '<button type="button" class="secondary" data-action="home">Main menu</button>' : ''}</div>`;
}
function setting(name: keyof Settings, label: string, explanation: string) {
  return `<label class="setting-row"><span><strong>${label}</strong><small>${explanation}</small></span><input type="checkbox" role="switch" data-setting="${name}" ${profile.settings[name] ? 'checked' : ''}></label>`;
}

function showPanel(kind: Panel) {
  currentPanel = kind;
  if (kind === 'pause' || kind === 'result') {
    sound.music(false);
    blade.reset();
    cancelAnimationFrame(frameId);
  }
  if (kind === 'settings') content.innerHTML = title('Settings') +
    setting('sound', 'Game audio', 'Swipes, juice splashes, combo sounds and music') +
    setting('music', 'Music', 'Original instrumental arcade soundtrack') +
    setting('haptics', 'Haptics', 'Vibration on supported devices') +
    setting('effects', 'Enhanced effects', 'Juice particles, softer shadows and sharper rendering') + actions('close');
  if (kind === 'help') content.innerHTML = title('How to play') +
    `<p class="instruction">${icon('swipe')}<span><strong>Slice fruit.</strong> Drag your finger or mouse across airborne fruit. Each fruit earns 10 points.</span></p>
    <p class="instruction">${icon('bolt')}<span><strong>Chain combos.</strong> Slice several fruit in one quick swipe to earn bonus points.</span></p>
    <p class="instruction">${icon('flame')}<span><strong>Watch for thorns.</strong> The spiky purple fruit costs a life in Survival or 25 points in Arcade. Zen has no thorns.</span></p>
    <p class="instruction">${icon('bolt')}<span><strong>Battle the Rind King.</strong> In Arcade and Survival, dodge the boss’s thorns and swipe through its glowing core when the shield opens.</span></p>` + actions('close');
  if (kind === 'about') {
    const updated = document.querySelector<HTMLMetaElement>('meta[name="juice-updated"]')!.content;
    content.innerHTML = title('About Juice Rush') + '<p>A 3D fruit-slicing arcade game with three modes and offline play.</p>' +
      `<p>Version <strong id="release-version"></strong><br>Updated <time></time></p>
      <a class="source-link" href="https://github.com/Red-Eyed/juice-rush" target="_blank" rel="noopener noreferrer">Source repository ↗</a>` + actions('close');
    byId('release-version').textContent = release;
    const time = content.querySelector('time')!;
    time.dateTime = updated;
    time.textContent = updated ? new Date(updated).toISOString().replace('T', ' ').slice(0, 16) + ' UTC' : 'Local development';
  }
  if (kind === 'install') content.innerHTML = title('Install Juice Rush') +
    '<p>Open this page in your browser. On iPhone or iPad, choose <strong>Share → Add to Home Screen</strong>. On Android or desktop, look for <strong>Install app</strong> or <strong>Add to Home screen</strong> in your browser menu.</p>' + actions('close');
  if (kind === 'pause') content.innerHTML = title('Paused') +
    setting('music', 'Music', 'Original instrumental arcade soundtrack') + actions('resume', 'home', 'Resume');
  if (kind === 'result' && round) {
    const message = round.mode === 'arcade' ? 'Time’s up!' : 'Round over';
    content.innerHTML = title(message) + `<div class="result-score">${round.score}</div>
      ${round.score > startedBest ? '<p class="record">New personal best</p>' : ''}
      <div class="result-grid"><div>SLICED<strong>${round.sliced}</strong></div><div>BEST COMBO<strong>${round.bestCombo}×</strong></div>
      <div>PERSONAL BEST<strong>${profile.best[round.mode]}</strong></div>
      ${round.mode === 'zen' ? '' : `<div>BOSSES BEATEN<strong>${round.bossesBeaten}</strong></div>`}</div>` + actions('restart', 'home', 'Play again');
  }
  if (!panel.open) panel.showModal();
  content.querySelector<HTMLButtonElement>('.primary')?.focus();
}

function goHome() {
  sound.music(false, true);
  panel.close();
  cancelAnimationFrame(frameId);
  arena?.clear();
  blade.reset();
  round = undefined;
  game.hidden = true;
  home.hidden = false;
  renderModes();
  play.focus({ preventScroll: true });
}

function closePanel() {
  if (currentPanel === 'result') { goHome(); return; }
  panel.close();
  if (currentPanel === 'pause' && round) {
    if (profile.settings.sound && profile.settings.music) {
      sound.unlock();
      sound.music(true);
    }
    byId('pause').focus({ preventScroll: true });
    resumeFrames();
  }
}
byId('about-open').addEventListener('click', () => showPanel('about'));
byId('settings-open').addEventListener('click', () => showPanel('settings'));
byId('help-open').addEventListener('click', () => showPanel('help'));
byId('pause').addEventListener('click', () => { if (round && !round.ended) showPanel('pause'); });
byId('panel-close').addEventListener('click', closePanel);
panel.addEventListener('cancel', (event) => {
  event.preventDefault();
  closePanel();
});
content.addEventListener('change', (event) => {
  const input = event.target as HTMLInputElement;
  const setting = input.dataset.setting as keyof Settings | undefined;
  if (!setting) return;
  profile.settings[setting] = input.checked;
  if (setting === 'sound' && input.checked) { sound.unlock(); sound.start(); }
  saveProfile(profile);
  syncSound();
  resize();
});
content.addEventListener('click', (event) => {
  const action = (event.target as HTMLElement).closest<HTMLElement>('[data-action]')?.dataset.action;
  if (action === 'home') goHome();
  if (action === 'restart') void startRound();
  if (action === 'resume' || action === 'close') closePanel();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !panel.open && round && !round.ended) {
    event.preventDefault();
    showPanel('pause');
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && round && !round.ended && !panel.open) showPanel('pause');
});

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installEvent = event as InstallEvent;
});
byId('install-open').addEventListener('click', async () => {
  if (!installEvent) { showPanel('install'); return; }
  const prompt = installEvent;
  installEvent = undefined;
  try { await prompt.prompt(); await prompt.userChoice; }
  catch { showPanel('install'); }
});
const hideInstall = () => { byId('install-open').hidden = true; };
window.addEventListener('appinstalled', hideInstall);
if (matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone) hideInstall();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const workers = navigator.serviceWorker;
  let controlled = Boolean(workers.controller);
  workers.addEventListener('controllerchange', () => {
    if (controlled) byId('update-notice').hidden = false;
    controlled = Boolean(workers.controller);
  });
  byId('reload-update').addEventListener('click', () => location.reload());
  workers.register(new URL('./sw.js', document.baseURI), { updateViaCache: 'none' }).then(async (registration) => {
    await workers.ready;
    byId('offline-status').textContent = 'Ready to play offline';
    byId('offline-light').classList.add('ready');
    let lastCheck = Date.now();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || !navigator.onLine || Date.now() - lastCheck < 5 * 60_000) return;
      lastCheck = Date.now();
      void registration.update().catch(() => {});
    });
  }).catch(() => { byId('offline-status').textContent = 'Offline setup unavailable'; });
} else {
  byId('offline-status').textContent = 'Play locally';
}

if (trace) Object.assign(window, {
  juiceRushDiagnostics: () => {
    const boss = round?.boss;
    return {
      musicPlaying: sound.musicPlaying, renderScale: budget.scale, backend: arena?.backend, score: round?.score,
      elapsed: round?.elapsed, fragments: arena?.fragmentCount, bossesBeaten: round?.bossesBeaten,
      frames: [...trace.frames], latencies: [...trace.latencies],
      boss: boss ? {
        ...boss, x: (boss.x / worldWidth + 0.5) * stageWidth,
        y: (1 - boss.y / fieldHeight) * stageHeight, radius: boss.radius / worldWidth * stageWidth,
      } : undefined,
      fruits: round?.fruits.map((fruit) => ({
        id: fruit.id, kind: fruit.kind, x: (fruit.x / worldWidth + 0.5) * stageWidth,
        y: (1 - fruit.y / fieldHeight) * stageHeight,
      })) ?? [],
    };
  },
});

paintIcons();
renderModes();
syncSound();
