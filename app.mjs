import {
  STATS, DARTS_TARGETS, DEFAULT_SETTINGS, MAX_PICKS, assessDraw, targetScale,
  lowerTarget, createRound, getLocked, displayTotal, checkoutPicksLeft, pickWarning,
  pickPlayer, closeSide, result, isReplyPick, resumeRound,
} from './game.mjs';
import { initClubCarousel } from './club-carousel.mjs';
import { initClubTheme } from './club-theme.mjs';
import { CLUB_LOGOS } from './data/club-logos.mjs';
import { TARGET_DEFAULTS } from './data/target-defaults.mjs';

const $ = id => document.getElementById(id);
const gameShell = document.querySelector('.shell');
const STORAGE_KEY = 'nrl500:v1';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const buttonSettings = [...document.querySelectorAll('[data-setting]')];
const statusText = { banked: 'Banked', exact: 'Exact', bust: 'Bust', out: 'Out' };
const targetOverrides = {};

let data;
let advancedRange;
let players;
let settings = { ...DEFAULT_SETTINGS };
let draw = { clubs: [], stat: null };
let round = null;
let selected = null;
let lower = null;
let spinning = false;
let feedback = null;
let clubCarousel;
let clubTheme;
let statRotation = 0;

function fitPhonePreview() {
  const frameHeight = parseFloat(getComputedStyle(gameShell).getPropertyValue('--phone-height'));
  const bodyStyle = getComputedStyle(document.body);
  const availableHeight = window.innerHeight - parseFloat(bodyStyle.paddingTop) - parseFloat(bodyStyle.paddingBottom);
  const scale = Math.min(1, Math.max(0.75, availableHeight / frameHeight));
  document.body.style.setProperty('--preview-scale', scale);
}

function focusAtTop(heading) {
  gameShell.scrollTop = 0;
  window.scrollTo(0, 0);
  $(heading).focus({ preventScroll: true });
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function normalise(name) {
  return name.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ settings, round, draw, targetOverrides }));
  } catch {
    // Storage can be unavailable in some browser sessions. Play can continue.
  }
}

function restore() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved) return;
    const prior = saved.settings ?? {};
    for (const [key, accepted] of Object.entries({
      mode: ['classic', 'pvp'], scoring: ['target', 'darts'], clubs: ['same', 'different'], dartsTarget: DARTS_TARGETS,
    })) {
      if (accepted.includes(prior[key])) settings[key] = prior[key];
    }
    if (Number.isInteger(prior.pickLimit) && prior.pickLimit >= 1 && prior.pickLimit <= MAX_PICKS) settings.pickLimit = prior.pickLimit;
    if (Array.isArray(saved.draw?.clubs) && saved.draw.clubs.every(id => data.clubs.some(club => club.id === id))) draw.clubs = saved.draw.clubs;
    if (STATS.some(stat => stat.id === saved.draw?.stat)) draw.stat = saved.draw.stat;
    if (saved.targetOverrides && typeof saved.targetOverrides === 'object') {
      for (const key of ['undrawn', ...STATS.map(stat => stat.id)]) {
        const value = saved.targetOverrides[key];
        if (Number.isSafeInteger(value) && value > 0) targetOverrides[key] = keepTargetInRange(value, key);
      }
    } else if (Number.isSafeInteger(prior.target) && prior.target > 0 && prior.target !== DEFAULT_SETTINGS.target) {
      targetOverrides[targetKey()] = keepTargetInRange(prior.target, draw.stat);
    }
    if (saved.round?.sides?.length && saved.round.sides.every(side => data.clubs.some(club => club.id === side.club)) && STATS.some(stat => stat.id === saved.round.stat)) round = resumeRound(saved.round);
  } catch {
    // Ignore invalid or unavailable saved data.
  }
}

const clubFor = id => data.clubs.find(club => club.id === id);
const isDifferent = () => settings.mode === 'pvp' && settings.clubs === 'different';
const targetKey = () => draw.stat ?? 'undrawn';

function keepTargetInRange(value, stat) {
  const { min, max } = targetScale(stat);
  return Math.max(min, Math.min(max, value));
}

function recommendedTarget() {
  if (!draw.stat) return DEFAULT_SETTINGS.target;
  const clubs = draw.clubs.length ? draw.clubs : ['dolphins'];
  return Math.min(...clubs.map(id => TARGET_DEFAULTS[id][draw.stat]));
}

function stepTarget(direction) {
  const { step } = targetScale(draw.stat);
  const currentStep = direction < 0 ? Math.ceil(settings.target / step) : Math.floor(settings.target / step);
  const next = keepTargetInRange((currentStep + direction) * step, draw.stat);
  const preset = recommendedTarget();
  const crossesPreset = preset > Math.min(settings.target, next) && preset < Math.max(settings.target, next);
  updateSettings('target', crossesPreset ? preset : next);
}

function positionClubDraw() {
  const id = draw.clubs.at(-1) ?? null;
  clubCarousel.moveTo(id, false);
  clubTheme.set(clubFor(id));
}

function syncClubLogo(image) {
  const source = navigator.onLine ? CLUB_LOGOS[image.dataset.clubLogo] ?? null : null;
  if (image.getAttribute('src') === source) return;
  image.hidden = true;
  if (source) image.src = source;
  else image.removeAttribute('src');
}

function syncClubLogos() {
  document.querySelectorAll('[data-club-logo]').forEach(syncClubLogo);
}

function clubLogo(id) {
  const image = el('img', 'club-logo');
  image.alt = '';
  image.dataset.clubLogo = id;
  image.referrerPolicy = 'no-referrer';
  image.hidden = true;
  image.addEventListener('load', () => {
    image.hidden = !navigator.onLine || !image.hasAttribute('src');
  });
  image.addEventListener('error', () => {
    image.hidden = true;
    image.removeAttribute('src');
  });
  syncClubLogo(image);
  return image;
}

function clubJersey(club) {
  const jersey = el('span', 'club-jersey');
  jersey.setAttribute('aria-hidden', 'true');
  jersey.style.setProperty('--club-color', club.color);
  return jersey;
}

function clubCaption(tag, club, prefix = '') {
  const caption = el(tag, 'club-caption');
  caption.append(clubLogo(club.id), clubJersey(club), el('span', '', prefix + club.short));
  return caption;
}

function playerCaption(name, club) {
  const caption = el('span', 'player-caption');
  caption.append(clubJersey(club), el('span', '', name));
  return caption;
}

function makeClubTile(club) {
  const face = el('span', 'club-carousel-face');
  face.append(clubLogo(club.id), clubJersey(club), el('span', 'club-carousel-name', club.short));
  return face;
}

function drawStatWheel() {
  const node = $('stat-wheel');
  const step = 360 / STATS.length;
  const slices = STATS.map((item, index) => `color-mix(in srgb, ${item.color} 50%, var(--wheel-base)) ${step * index}deg ${step * (index + 1)}deg`);
  const start = -step / 2;
  const rims = `repeating-conic-gradient(from ${start}deg, var(--base) 0deg 0.8deg, transparent 0.8deg ${step}deg)`;
  node.style.backgroundImage = `${rims}, conic-gradient(from ${start}deg, ${slices.join(', ')})`;
  node.replaceChildren(...STATS.map((item, index) => {
    const label = el('span', 'slice-label');
    label.style.setProperty('--angle', `${step * index}deg`);
    label.append(el('span', 'slice-code', item.wheelLabel));
    return label;
  }));
}

function positionStatWheel(statId, animate = false) {
  const index = STATS.findIndex(stat => stat.id === statId);
  const landing = index < 0 ? 0 : (360 - index * 360 / STATS.length) % 360;
  statRotation = animate ? statRotation + 1080 + (landing - statRotation % 360 + 360) % 360 : landing;
  $('stat-wheel').style.transform = `rotate(${statRotation}deg)`;
}

const randomItem = items => items[Math.floor(Math.random() * items.length)];

async function spinClubs() {
  const first = randomItem(data.clubs);
  const clubs = isDifferent() ? [first, randomItem(data.clubs.filter(club => club !== first))] : [first];
  const revealed = [];
  renderClubDraw(revealed);
  for (const club of clubs) {
    await clubCarousel.moveTo(club.id);
    clubTheme.set(club, true);
    revealed.push(club.id);
    renderClubDraw(revealed);
  }
  draw.clubs = revealed;
}

async function spinStat() {
  const stat = randomItem(STATS);
  const animate = !reducedMotion.matches;
  positionStatWheel(stat.id, animate);
  if (animate) await new Promise(resolve => setTimeout(resolve, 825));
  if (!draw.stat && targetOverrides.undrawn !== undefined) {
    targetOverrides[stat.id] = keepTargetInRange(targetOverrides.undrawn, stat.id);
    delete targetOverrides.undrawn;
  }
  draw.stat = stat.id;
}

async function spin(kind) {
  if (spinning) return;
  spinning = true;
  renderSettings();
  try {
    if (kind === 'club') await spinClubs();
    else await spinStat();
  } finally {
    spinning = false;
    renderSettings();
    save();
  }
}

function updateSettings(key, value) {
  if (spinning || settings[key] === value) return;
  settings[key] = value;
  if (key === 'target') targetOverrides[targetKey()] = value;
  if (key === 'mode' || key === 'clubs') {
    if (isDifferent() && draw.clubs.length !== 2) draw.clubs = [];
    if (!isDifferent()) draw.clubs = draw.clubs.slice(0, 1);
    positionClubDraw();
  }
  renderSettings();
  save();
}

function renderSettings() {
  settings.target = targetOverrides[targetKey()] ?? recommendedTarget();
  const { min, max } = targetScale(draw.stat);
  for (const button of buttonSettings) {
    button.setAttribute('aria-pressed', String(String(settings[button.dataset.setting]) === button.dataset.value));
    button.disabled = spinning;
  }
  const pvp = settings.mode === 'pvp';
  const darts = settings.scoring === 'darts';
  $('pvp-settings').hidden = !pvp;
  $('target-settings').hidden = darts;
  $('darts-settings').hidden = !darts;
  $('limit-label').textContent = pvp ? 'Picks per side' : 'Picks';
  $('target-value').textContent = settings.target.toLocaleString('en-AU');
  $('limit-value').textContent = settings.pickLimit;
  $('target-down').disabled = spinning || settings.target <= min;
  $('target-up').disabled = spinning || settings.target >= max;
  $('limit-down').disabled = spinning || settings.pickLimit <= 1;
  $('limit-up').disabled = spinning || settings.pickLimit >= MAX_PICKS;
  renderDraw();
}

function renderClubDraw(ids = draw.clubs) {
  const different = isDifferent();
  const clubs = ids.map(clubFor);
  $('club-slots').hidden = !different;
  if (different) {
    for (const [index, id] of ['team-a-club', 'team-b-club'].entries()) {
      const club = clubs[index];
      const slot = $(id);
      slot.closest('.club-slot').classList.toggle('has-club', Boolean(club));
      slot.replaceChildren(club ? clubCaption('strong', club) : 'Awaiting draw');
    }
  }
  const status = different ? clubs.map((club, index) => `Team ${index ? 'B' : 'A'}: ${club.short}`).join('. ') : clubs[0]?.short ?? '';
  if ($('club-choice').textContent !== status) $('club-choice').textContent = status;
}

function renderDraw() {
  $('spin-club').textContent = isDifferent() ? 'Spin clubs' : 'Spin club';
  for (const id of ['spin-club', 'retry-club', 'retry-stat', 'use-lower']) $(id).disabled = spinning;
  $('spin-stat').setAttribute('aria-disabled', String(spinning));
  renderClubDraw();
  const stat = STATS.find(item => item.id === draw.stat);
  const statChoice = $('stat-choice');
  if (stat) {
    const { firstSeason, lastSeason } = stat.advanced ? advancedRange : data;
    const years = `${firstSeason}–${lastSeason}`;
    if (statChoice.textContent !== `${stat.name}: ${years}`) {
      statChoice.replaceChildren(el('strong', '', `${stat.name}:`), ' ', el('span', 'stat-years', years));
    }
  } else {
    statChoice.replaceChildren();
  }

  const ready = !spinning && draw.clubs.length === (isDifferent() ? 2 : 1) && stat;
  $('assessment').hidden = !ready;
  $('start').disabled = true;
  for (const button of buttonSettings) button.disabled = spinning;
  if (!ready) return;

  const clubs = draw.clubs.map(clubFor);
  const evaluations = clubs.map(club => assessDraw(club, stat.id, settings));
  const blocked = evaluations.some(check => !check.reachable);
  $('assessment').classList.toggle('warning', blocked);
  $('assessment-details').replaceChildren(...evaluations.map((check, index) => {
    const message = el('p', 'assessment-line');
    if (clubs.length > 1) message.append(clubCaption('span', clubs[index]), ' · ');
    message.append(el('strong', '', check.label), ` · ${check.percentage.toLocaleString('en-AU')}%`);
    return message;
  }));
  $('assessment-actions').hidden = !blocked;
  lower = blocked ? lowerTarget(clubs, stat.id, settings, recommendedTarget()) : null;
  $('use-lower').hidden = !lower;
  if (lower) $('use-lower').textContent = `Play to ${lower.toLocaleString('en-AU')}`;
  $('start').disabled = blocked;
}

function enterRound() {
  const clubIds = settings.mode === 'pvp' && !isDifferent() ? [draw.clubs[0], draw.clubs[0]] : draw.clubs;
  round = createRound(settings, clubIds, draw.stat, clubIds.length > 1 ? Math.floor(Math.random() * 2) : 0);
  save();
  renderRound();
  focusAtTop('round-title');
}

function renderRound() {
  const pvp = round.sides.length === 2;
  const darts = round.settings.scoring === 'darts';
  const replyPick = isReplyPick(round);
  const stat = STATS.find(entry => entry.id === round.stat);
  $('setup').hidden = true;
  $('playing').hidden = false;
  $('round-mode').textContent = `${pvp ? 'PvP' : 'Classic'} · ${darts ? 'Darts' : 'Target'} ${round.target}`;
  $('round-title').textContent = stat.name;
  $('exit').hidden = round.finished;
  $('scoreboard').replaceChildren(...round.sides.map((side, index) => {
    const active = !round.finished && index === round.turn;
    const busted = side.status === 'bust';
    const total = displayTotal(side);
    const remaining = round.target - total;
    const picksLeft = replyPick && active ? 1 : round.settings.pickLimit - side.picks.length;
    const club = clubFor(side.club);
    const card = el('article', active && pvp ? 'score active' : 'score');
    const status = statusText[side.status] || (active ? (pvp ? 'Picking' : 'In play') : (round.finished ? 'Finished' : 'Waiting'));
    card.append(
      el('p', 'side', pvp ? `Side ${index === 0 ? 'A' : 'B'} · ${status}` : status),
      clubCaption('h2', club),
      el('div', busted ? 'total busted' : 'total', darts ? remaining : total),
      el('p', 'hint score-target', darts ? 'Remaining to checkout' : busted ? `${-remaining} over target` : `${remaining} to target`),
      el('p', 'hint score-picks', darts ? `${side.picks.length} ${side.picks.length === 1 ? 'pick' : 'picks'} used` : `${picksLeft} ${picksLeft === 1 ? 'pick' : 'picks'} left`),
    );
    if (darts && !pvp && active) {
      const count = checkoutPicksLeft(round, club);
      if (count < 10) {
        const players = count === 1 ? 'player' : 'players';
        card.append(el('p', 'hint score-checkout', `Only ${count} ${players} can keep the checkout open.`));
      }
    }
    return card;
  }));

  const summary = result(round);
  $('pick-panel').hidden = Boolean(summary);
  $('results').hidden = !summary;
  if (summary) {
    $('result-title').textContent = summary.title;
    const difference = round.target - displayTotal(round.sides[0]);
    let detail = summary.detail ? { message: summary.detail } : feedback;
    if (!detail && !pvp && difference) {
      detail = { message: difference < 0 ? `${-difference} over the target.` : `${difference} short of the target.` };
    }
    $('result-detail').hidden = !detail;
    renderFeedback($('result-detail'), detail);
  } else {
    const sideName = round.turn === 0 ? 'Side A' : 'Side B';
    $('pick-title').textContent = replyPick ? `${sideName} has one pick to tie` : pvp ? `${sideName} picks` : 'Name a player';
    $('close-side').textContent = darts ? 'Concede' : 'Bank score';
    renderFeedback($('pick-feedback'), feedback);
  }

  const history = round.sides.flatMap((side, index) => side.picks.map(pick => ({ pick, index, club: clubFor(side.club) })))
    .sort((a, b) => b.pick.order - a.pick.order);
  $('history').hidden = history.length === 0;
  $('history-list').replaceChildren(...history.map(({ pick, index, club }) => {
    const row = el('li');
    row.append(
      el('span', 'draft-side', pvp ? `Side ${index === 0 ? 'A' : 'B'}` : ''),
      playerCaption(pick.name, club),
      el('span', pick.bust ? 'value busted' : 'value', pick.bust ? `${pick.value} · Bust` : `${darts && pick.value ? '−' : '+'}${pick.value}`),
    );
    return row;
  }));
}

function renderFeedback(status, detail) {
  const { message = '', club, error = false } = detail ?? {};
  if (status.textContent !== message) status.replaceChildren(club ? playerCaption(message, club) : message);
  status.classList.toggle('error', error);
}

function resetSearch() {
  selected = null;
  $('player-search').value = '';
  $('confirmation').hidden = true;
  $('suggestions').hidden = true;
  $('suggestions').replaceChildren();
}

function searchPlayers() {
  const query = normalise($('player-search').value);
  renderFeedback($('pick-feedback'), feedback);
  selected = null;
  $('confirmation').hidden = true;
  $('suggestions').hidden = query.length < 2;
  $('suggestions').replaceChildren();
  if (query.length < 2) return;

  const locked = getLocked(round);
  const club = clubFor(round.sides[round.turn].club);
  const words = query.split(' ');
  const matches = players.filter(player => words.every(word => player.search.includes(word)))
    .sort((a, b) => Number(b.search.startsWith(query)) - Number(a.search.startsWith(query)))
    .slice(0, 8);
  if (!matches.length) {
    $('suggestions').append(el('li', 'empty', 'No matching players.'));
    return;
  }
  for (const player of matches) {
    const row = el('li');
    const button = el('button');
    button.type = 'button';
    button.append(playerCaption(player.name, club));
    button.disabled = locked.has(player.id);
    if (player.era) button.append(el('span', 'hint player-era', player.era));
    if (button.disabled) button.append(el('span', 'hint', round.sides.length > 1 ? 'Drafted' : 'Used'));
    button.addEventListener('click', () => {
      const blocked = pickWarning(round, club, player.id);
      if (blocked) {
        renderFeedback($('pick-feedback'), { message: blocked, club, error: true });
        return;
      }
      renderFeedback($('pick-feedback'), feedback);
      selected = player;
      const name = player.era ? `${player.name} (${player.era})` : player.name;
      $('confirm-name').replaceChildren(playerCaption(name, club));
      $('confirmation').hidden = false;
      $('suggestions').hidden = true;
      $('confirm-pick').focus();
    });
    row.append(button);
    $('suggestions').append(row);
  }
}

function submitPick(event) {
  event.preventDefault();
  if (!selected) return;
  const club = clubFor(round.sides[round.turn].club);
  const response = pickPlayer(round, data.clubs, selected.id);
  const stat = STATS.find(entry => entry.id === round.stat).name.toLowerCase();
  if (response.error) feedback = { message: response.error, error: true };
  else {
    const { pick } = response;
    const message = `${pick.name} · ${pick.value} ${stat}${pick.bust ? ' · Bust' : ''}`;
    feedback = { message, club, error: pick.bust };
  }
  resetSearch();
  save();
  renderRound();
  if (round.finished) $('result-title').focus({ preventScroll: true });
  else if (!matchMedia('(pointer: coarse)').matches) $('player-search').focus({ preventScroll: true });
}

function backToSetup() {
  round = null;
  draw = { clubs: [], stat: null };
  feedback = null;
  resetSearch();
  $('playing').hidden = true;
  $('setup').hidden = false;
  positionClubDraw();
  positionStatWheel(null);
  renderSettings();
  save();
  focusAtTop('setup-title');
}

function bindEvents() {
  for (const button of buttonSettings) button.addEventListener('click', () => {
    const { setting, value } = button.dataset;
    updateSettings(setting, setting === 'dartsTarget' ? Number(value) : value);
  });
  $('target-down').onclick = () => stepTarget(-1);
  $('target-up').onclick = () => stepTarget(1);
  $('limit-down').onclick = () => updateSettings('pickLimit', settings.pickLimit - 1);
  $('limit-up').onclick = () => updateSettings('pickLimit', settings.pickLimit + 1);
  $('spin-club').onclick = $('retry-club').onclick = () => spin('club');
  $('spin-stat').onclick = $('retry-stat').onclick = () => spin('stat');
  $('use-lower').onclick = () => updateSettings(settings.scoring === 'darts' ? 'dartsTarget' : 'target', lower);
  window.addEventListener('online', syncClubLogos);
  window.addEventListener('offline', syncClubLogos);
  $('start').onclick = enterRound;
  $('player-search').addEventListener('input', searchPlayers);
  $('pick-form').addEventListener('submit', submitPick);
  $('close-side').onclick = () => {
    closeSide(round);
    feedback = null;
    resetSearch();
    save();
    renderRound();
    if (round.finished) $('result-title').focus({ preventScroll: true });
  };
  $('new-round').onclick = backToSetup;
  $('exit').onclick = () => $('exit-dialog').showModal();
  $('exit-dialog').addEventListener('close', () => {
    if ($('exit-dialog').returnValue === 'end') backToSetup();
  });
}

async function initialise() {
  try {
    const [base, advanced] = await Promise.all(['players.json', 'advanced-stats.json'].map(async file => {
      const response = await fetch(`./data/${file}`);
      if (!response.ok) throw new Error(`${file} returned ${response.status}`);
      return response.json();
    }));
    data = base;
    advancedRange = { firstSeason: advanced.firstSeason, lastSeason: advanced.lastSeason };
    const unique = new Map();
    for (const club of data.clubs) {
      const clubStats = advanced.clubs[club.id];
      for (const player of club.players) {
        Object.assign(player, clubStats[player.id]);
        const years = data.playerEras?.[player.id];
        let era = '';
        if (years) era = years[0] === years[1] ? String(years[0]) : `${years[0]}–${years[1]}`;
        unique.set(player.id, { id: player.id, name: player.name, search: normalise(player.name), era });
      }
    }
    players = [...unique.values()].sort((a, b) => a.name.localeCompare(b.name, 'en-AU'));
    restore();
    clubCarousel = initClubCarousel($('club-carousel'), data.clubs, makeClubTile);
    clubTheme = initClubTheme(gameShell, $('club-carousel'));
    positionClubDraw();
    drawStatWheel();
    positionStatWheel(draw.stat);
    $('data-note').textContent = `${data.clubs.length} clubs · Rugby League Project · Champion Data`;
    bindEvents();
    $('loading').hidden = true;
    if (round) renderRound();
    else {
      $('setup').hidden = false;
      renderSettings();
    }
  } catch (error) {
    $('loading').textContent = 'Player stats could not load. Reopen NRL 500 over HTTPS or localhost.';
    console.error(error);
  }
}

fitPhonePreview();
window.addEventListener('resize', fitPhonePreview);
initialise();
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(() => {
    $('offline').hidden = false;
  }).catch(error => console.warn('Offline setup failed', error));
}
