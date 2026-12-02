import {
  STATS, DARTS_TARGETS, DEFAULT_SETTINGS, MAX_PICKS, ALL_CLUB_ID, assessDraw, targetScale, dartsTargetScore,
  lowerTarget, createRound, getLocked, displayTotal, checkoutPicksLeft, pickEligibilityWarning, pickWarning,
  pickPlayer, closeSide, result, isReplyPick, resumeRound,
} from './game.mjs';
import { initClubCarousel } from './club-carousel.mjs';
import { initClubTheme } from './club-theme.mjs';
import { clubLogoUrl, ALL_CLUB_LOGO } from './data/club-logos.mjs';
import { ALL_CLUB, ERAS, buildClubPools, statCoverage, statYears } from './stats-pools.mjs';

const $ = id => document.getElementById(id);
const gameShell = document.querySelector('.shell');
const searchDialog = $('player-search-dialog');
const searchInput = $('player-search');
const searchTrigger = $('open-player-search');
const STORAGE_KEY = 'nrl500:v1';
const DEFAULT_STAT = 'tries';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const buttonSettings = [...document.querySelectorAll('[data-setting]')];
const statusText = { banked: 'Banked', exact: 'Exact', bust: 'Bust', out: 'Out' };
const targetOverrides = {};

let data;
let advancedRange;
let careers;
let players;
let clubPools;
let settings = { ...DEFAULT_SETTINGS };
let draw = { clubs: [], stat: DEFAULT_STAT };
let round = null;
let selected = null;
let lower = null;
let spinning = false;
let feedback = null;
let clubCarousel;
let clubTheme;
let statRotation = 0;
let statWheelWipe;
let searchPageY = 0;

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

function fadeIn(node, from = 0) {
  if (!reducedMotion.matches) node.animate([{ opacity: from }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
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
      era: Object.keys(ERAS), allClubs: [true, false],
    })) {
      if (accepted.includes(prior[key])) settings[key] = prior[key];
    }
    if (Number.isInteger(prior.pickLimit) && prior.pickLimit >= 1 && prior.pickLimit <= MAX_PICKS) settings.pickLimit = prior.pickLimit;
    if (Array.isArray(saved.draw?.clubs) && saved.draw.clubs.every(id => data.clubs.some(club => club.id === id))) draw.clubs = saved.draw.clubs;
    if (STATS.some(stat => stat.id === saved.draw?.stat)) draw.stat = saved.draw.stat;
    if (saved.targetOverrides && typeof saved.targetOverrides === 'object') {
      for (const { id } of STATS) {
        const value = saved.targetOverrides[id];
        if (Number.isSafeInteger(value) && value > 0) targetOverrides[id] = keepTargetInRange(value, id);
      }
      const undrawnTarget = saved.targetOverrides.undrawn;
      if (targetOverrides[DEFAULT_STAT] === undefined && Number.isSafeInteger(undrawnTarget) && undrawnTarget > 0) {
        targetOverrides[DEFAULT_STAT] = keepTargetInRange(undrawnTarget, DEFAULT_STAT);
      }
    } else if (Number.isSafeInteger(prior.target) && prior.target > 0 && prior.target !== DEFAULT_SETTINGS.target) {
      targetOverrides[draw.stat] = keepTargetInRange(prior.target, draw.stat);
    }
    const savedEra = saved.round?.settings?.era ?? 'all';
    if (saved.round?.sides?.length && saved.round.sides.every(side => clubPools.get(savedEra)?.has(side.club))
        && STATS.some(stat => stat.id === saved.round.stat && statYears(stat, savedEra, data, advancedRange))) {
      round = resumeRound(saved.round);
    }
  } catch {
    // Ignore invalid or unavailable saved data.
  }
}

const clubFor = (id, era = settings.era) => clubPools.get(era).get(id);
const roundEra = () => round.settings.era ?? 'all';
const isDifferent = () => settings.mode === 'pvp' && settings.clubs === 'different';
const clubIdsForDraw = () => settings.allClubs ? [ALL_CLUB_ID] : draw.clubs;
const availableClubs = () => data.clubs.filter(club => clubFor(club.id).players.length);
const availableStats = () => STATS.filter(stat => statYears(stat, settings.era, data, advancedRange));

function keepTargetInRange(value, stat) {
  const { min, max } = targetScale(stat);
  return Math.max(min, Math.min(max, value));
}

function stepTarget(direction) {
  const { step } = targetScale(draw.stat);
  updateSettings('target', keepTargetInRange(settings.target + direction * step, draw.stat));
}

function positionClubDraw() {
  const id = clubIdsForDraw().at(-1) ?? null;
  clubCarousel.moveTo(id, false);
  clubTheme.set(id === ALL_CLUB_ID ? null : clubFor(id));
}

function reconcileDraw() {
  const different = isDifferent();
  if (different) settings.allClubs = false;
  draw.clubs = draw.clubs.filter(id => clubFor(id).players.length);
  if (different && draw.clubs.length !== 2) draw.clubs = [];
  if (!different) draw.clubs = draw.clubs.slice(0, 1);
  if (!availableStats().some(stat => stat.id === draw.stat)) draw.stat = DEFAULT_STAT;
}

function buildClubCarousel() {
  clubCarousel = initClubCarousel($('club-carousel'), [...availableClubs(), ALL_CLUB], makeClubTile);
  positionClubDraw();
}

function syncClubLogo(image) {
  const id = image.dataset.clubLogo;
  const era = round ? roundEra() : settings.era;
  const url = clubLogoUrl(id, era);
  image.classList.toggle('league-logo-monochrome', url === ALL_CLUB_LOGO);
  const source = navigator.onLine ? url ?? null : null;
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

function clubMark(club) {
  const mark = el('span', 'club-mark');
  mark.append(clubLogo(club.id), clubJersey(club));
  return mark;
}

function clubCaption(tag, club, prefix = '') {
  const caption = el(tag, 'club-caption');
  caption.append(clubMark(club), el('span', '', prefix + club.short));
  return caption;
}

function playerCaption(name, club, { ineligible = false, moreClubs = false } = {}) {
  const caption = el('span', 'player-caption');
  const jersey = clubJersey(club);
  jersey.classList.toggle('ineligible', ineligible);
  if (moreClubs && !ineligible) {
    const jerseys = el('span', 'player-jerseys');
    const extra = el('span', 'extra-jersey', '+');
    extra.setAttribute('aria-hidden', 'true');
    jerseys.append(jersey, extra);
    caption.append(jerseys, el('span', '', name), el('span', 'sr-only', 'Played for multiple clubs.'));
  } else caption.append(jersey, el('span', '', name));
  return caption;
}

function jerseyClub(club, playerId) {
  if (club.id !== ALL_CLUB_ID) return club;
  return clubFor(careers.players[playerId]?.primaryClub, 'all') ?? club;
}

function careerYears({ first, last }, coverage, open = false) {
  const years = el('span', 'player-years');
  const outside = year => year < coverage.start || year > coverage.end;
  const firstOutside = outside(first);
  const lastOutside = outside(last);
  const overlaps = first <= coverage.end && last >= coverage.start;
  years.append(el('span', firstOutside ? 'outside-range' : '', first));
  if (first !== last || open) {
    years.append(el('span', !overlaps || (open && lastOutside) ? 'outside-range' : '', '–'));
    if (!open) years.append(el('span', lastOutside ? 'outside-range' : '', last));
    else years.append(el('span', 'sr-only', ` through ${last}, the latest season on record.`));
  }
  if (!overlaps) years.append(el('span', 'sr-only', ' Entirely outside scoring years.'));
  else if (firstOutside && lastOutside) years.append(el('span', 'sr-only', ' Both endpoints are outside scoring years.'));
  else if (firstOutside) years.append(el('span', 'sr-only', ' Start outside scoring years.'));
  else if (lastOutside) years.append(el('span', 'sr-only', ' End outside scoring years.'));
  return years;
}

function makeClubTile(club) {
  const face = el('span', 'club-carousel-face');
  face.append(clubMark(club), el('span', 'club-carousel-name', club.short));
  return face;
}

function drawStatWheel() {
  const node = $('stat-wheel');
  const stats = availableStats();
  const step = 360 / stats.length;
  const slices = stats.map((item, index) => `color-mix(in srgb, ${item.color} 50%, var(--wheel-base)) ${step * index}deg ${step * (index + 1)}deg`);
  const start = -step / 2;
  const rims = `repeating-conic-gradient(from ${start}deg, var(--base) 0deg 0.8deg, transparent 0.8deg ${step}deg)`;
  node.style.backgroundImage = `${rims}, conic-gradient(from ${start}deg, ${slices.join(', ')})`;
  node.replaceChildren(...stats.map((item, index) => {
    const label = el('span', 'slice-label');
    label.style.setProperty('--angle', `${step * index}deg`);
    label.append(el('span', 'slice-code', item.wheelLabel));
    return label;
  }));
}

function positionStatWheel(statId, animate = false) {
  statWheelWipe?.cancel();
  const stats = availableStats();
  const index = stats.findIndex(stat => stat.id === statId);
  const landing = index < 0 ? 0 : (360 - index * 360 / stats.length) % 360;
  statRotation = animate ? statRotation + 1080 + (landing - statRotation % 360 + 360) % 360 : landing;
  const wheel = $('stat-wheel');
  wheel.classList.toggle('is-spinning', animate);
  wheel.style.transform = `rotate(${statRotation}deg)`;
}

function changeStatWheel() {
  const wheel = $('stat-wheel');
  const previous = reducedMotion.matches ? null : wheel.cloneNode(true);
  drawStatWheel();
  positionStatWheel(draw.stat);
  if (!previous) return;

  previous.removeAttribute('id');
  previous.classList.remove('is-spinning');
  wheel.before(previous);
  const wipe = wheel.animate([
    { clipPath: 'circle(0% at 50% 50%)' },
    { clipPath: 'circle(72% at 50% 50%)' },
  ], { duration: 360, easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)' });
  statWheelWipe = wipe;
  wipe.onfinish = wipe.oncancel = () => {
    previous.remove();
    if (statWheelWipe === wipe) statWheelWipe = undefined;
  };
}

const randomItem = items => items[Math.floor(Math.random() * items.length)];

async function spinClubs() {
  const pool = availableClubs();
  const first = randomItem(pool);
  const clubs = isDifferent() ? [first, randomItem(pool.filter(club => club !== first))] : [first];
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
  const stat = randomItem(availableStats());
  const animate = !reducedMotion.matches;
  positionStatWheel(stat.id, animate);
  if (animate) await new Promise(resolve => setTimeout(resolve, 825));
  draw.stat = stat.id;
}

async function spin(kind) {
  if (spinning || (kind === 'all-clubs' && isDifferent())) return;
  spinning = true;
  if (kind === 'club') settings.allClubs = false;
  if (kind === 'all-clubs') settings.allClubs = !settings.allClubs;
  renderSettings();
  try {
    if (kind === 'club') await spinClubs();
    else if (kind === 'all-clubs') {
      const id = clubIdsForDraw().at(-1);
      await clubCarousel.moveTo(id);
      clubTheme.set(id === ALL_CLUB_ID ? null : clubFor(id), true);
    } else await spinStat();
  } finally {
    spinning = false;
    renderSettings();
    save();
  }
}

function eraFadeSurfaces() {
  const carousel = $('club-carousel');
  const { left, right } = carousel.getBoundingClientRect();
  const visibleMarks = [...carousel.querySelectorAll('.club-mark')].filter(mark => {
    const bounds = mark.closest('.club-carousel-tile').getBoundingClientRect();
    return bounds.right > left && bounds.left < right;
  });
  const slots = $('club-slots');
  const slotMarks = slots.hidden ? [] : slots.querySelectorAll('.club-mark');
  return [...visibleMarks, ...slotMarks, $('stat-choice')];
}

async function changeEra(era) {
  if (spinning || settings.era === era) return;
  const outgoing = [];
  spinning = true;
  try {
    if (!reducedMotion.matches) {
      for (const node of eraFadeSurfaces()) {
        const opacity = getComputedStyle(node).opacity;
        for (const animation of node.getAnimations()) animation.cancel();
        outgoing.push(node.animate([{ opacity }, { opacity: 0 }], { duration: 100, easing: 'ease-in', fill: 'forwards' }));
      }
      await Promise.all(outgoing.map(animation => animation.finished));
    }
    settings.era = era;
    reconcileDraw();
    buildClubCarousel();
    changeStatWheel();
  } finally {
    for (const animation of outgoing) animation.cancel();
    spinning = false;
    renderSettings();
    if (outgoing.length) for (const node of eraFadeSurfaces()) fadeIn(node);
    save();
  }
}

function updateSettings(key, value) {
  if (spinning || settings[key] === value) return;
  settings[key] = value;
  if (key === 'target') targetOverrides[draw.stat] = value;
  if (key === 'mode' || key === 'clubs') {
    reconcileDraw();
    positionClubDraw();
  }
  renderSettings();
  if (key === 'scoring') fadeIn($(value === 'darts' ? 'darts-settings' : 'target-settings'));
  save();
}

function renderSettings() {
  const { min, max, defaultTarget } = targetScale(draw.stat, settings.allClubs);
  settings.target = targetOverrides[draw.stat] ?? defaultTarget;
  for (const button of buttonSettings) {
    const { setting, value } = button.dataset;
    button.setAttribute('aria-pressed', String(String(settings[setting]) === value));
    if (setting === 'dartsTarget') button.textContent = dartsTargetScore(Number(value), draw.stat, settings.allClubs).toLocaleString('en-AU');
    button.disabled = spinning;
  }
  const pvp = settings.mode === 'pvp';
  const darts = settings.scoring === 'darts';
  $('pvp-settings').hidden = !pvp;
  $('target-settings').hidden = darts;
  $('target-settings').inert = darts;
  $('darts-settings').hidden = !darts;
  $('darts-settings').inert = !darts;
  $('limit-label').textContent = pvp ? 'Picks per side' : 'Picks';
  $('target-value').textContent = settings.target.toLocaleString('en-AU');
  $('limit-value').textContent = settings.pickLimit;
  $('target-down').disabled = spinning || settings.target <= min;
  $('target-up').disabled = spinning || settings.target >= max;
  $('limit-down').disabled = spinning || settings.pickLimit <= 1;
  $('limit-up').disabled = spinning || settings.pickLimit >= MAX_PICKS;
  renderDraw();
}

function renderClubDraw(ids = clubIdsForDraw()) {
  const different = isDifferent();
  const clubs = ids.map(id => clubFor(id));
  $('club-slots').hidden = !different;
  if (different) {
    for (const [index, id] of ['team-a-club', 'team-b-club'].entries()) {
      const club = clubs[index];
      const slot = $(id);
      slot.closest('.club-slot').classList.toggle('has-club', Boolean(club));
      const logo = slot.querySelector('[data-club-logo]');
      if (club && logo?.dataset.clubLogo === club.id) syncClubLogo(logo);
      else if (club || logo) slot.replaceChildren(club ? clubCaption('strong', club) : 'Awaiting draw');
    }
  }
  const status = different ? clubs.map((club, index) => `Team ${index ? 'B' : 'A'}: ${club.short}`).join('. ') : clubs[0]?.short ?? '';
  if ($('club-choice').textContent !== status) $('club-choice').textContent = status;
}

function renderDraw() {
  const different = isDifferent();
  const spinClub = $('spin-club');
  const spinLabel = different ? 'Spin clubs' : 'Spin club';
  if (spinClub.textContent !== spinLabel) spinClub.textContent = spinLabel;
  const allClubs = $('all-clubs');
  const pressed = String(settings.allClubs);
  if (allClubs.getAttribute('aria-pressed') !== pressed) allClubs.setAttribute('aria-pressed', pressed);
  allClubs.disabled = spinning || different;
  for (const id of ['spin-club', 'retry-club', 'retry-stat', 'use-lower']) $(id).disabled = spinning;
  $('spin-stat').setAttribute('aria-disabled', String(spinning));
  renderClubDraw();
  const stat = STATS.find(item => item.id === draw.stat);
  const statChoice = $('stat-choice');
  const years = statYears(stat, settings.era, data, advancedRange);
  const name = stat.id === 'games' ? 'Games' : stat.name;
  if (statChoice.textContent !== `${name}: ${years}`) {
    statChoice.replaceChildren(el('strong', '', `${name}:`), ' ', el('span', 'stat-years', years));
  }

  const ids = clubIdsForDraw();
  const assessment = $('assessment');
  assessment.classList.toggle('two-clubs', different);
  $('start').disabled = true;
  if (spinning) return;

  const ready = ids.length === (different ? 2 : 1);
  const placeholder = $('assessment-placeholder');
  const details = $('assessment-details');
  const actions = $('assessment-actions');
  const wasPending = details.hidden;
  const showedActions = !actions.hidden;
  placeholder.hidden = ready;
  details.hidden = !ready;
  assessment.classList.toggle('pending', !ready);
  if (!ready) {
    assessment.classList.remove('warning');
    actions.hidden = true;
    lower = null;
    if (!wasPending) fadeIn(placeholder, 0.45);
    return;
  }

  const clubs = ids.map(id => clubFor(id));
  const evaluations = clubs.map(club => assessDraw(club, stat.id, settings));
  const blocked = evaluations.some(check => !check.reachable);
  const resultKey = JSON.stringify([settings.era, ids, evaluations]);
  assessment.classList.toggle('warning', blocked);
  if (details.dataset.result !== resultKey) {
    details.dataset.result = resultKey;
    details.replaceChildren(...evaluations.map((check, index) => {
      const message = el('p', 'assessment-line');
      if (clubs.length > 1) message.append(clubCaption('span', clubs[index]), ' · ');
      message.append(el('strong', '', check.label), ` · ${check.percentage.toLocaleString('en-AU')}%`);
      return message;
    }));
    fadeIn(details, wasPending ? 0 : 0.45);
  } else if (wasPending) fadeIn(details);
  actions.hidden = !blocked;
  if (blocked && !showedActions) fadeIn(actions);
  $('retry-club').textContent = settings.allClubs ? 'Spin club' : different ? 'Re-spin clubs' : 'Re-spin club';
  lower = blocked ? lowerTarget(clubs, stat.id, settings) : null;
  $('use-lower').hidden = !lower;
  if (lower) $('use-lower').textContent = `Play to ${lower.toLocaleString('en-AU')}`;
  $('start').disabled = blocked;
}

function enterRound() {
  if (spinning) return;
  const ids = clubIdsForDraw();
  const clubIds = settings.mode === 'pvp' && !isDifferent() ? [ids[0], ids[0]] : ids;
  round = createRound(settings, clubIds, draw.stat);
  save();
  renderRound();
  focusAtTop('round-title');
}

function renderRound() {
  const entering = $('playing').hidden;
  const pvp = round.sides.length === 2;
  const darts = round.settings.scoring === 'darts';
  const replyPick = isReplyPick(round);
  const stat = STATS.find(entry => entry.id === round.stat);
  const era = roundEra();
  $('setup').hidden = true;
  $('playing').hidden = false;
  const period = era === 'all' ? '' : ` · ${statYears(stat, era, data, advancedRange)}`;
  $('round-mode').textContent = `${pvp ? 'PvP' : 'Classic'} · ${darts ? 'Darts' : 'Target'} ${round.target.toLocaleString('en-AU')}${period}`;
  $('round-title').textContent = stat.name;
  $('exit').hidden = round.finished;
  const scoreboard = $('scoreboard');
  scoreboard.replaceChildren(...round.sides.map((side, index) => {
    const active = !round.finished && index === round.turn;
    const busted = side.status === 'bust';
    const total = displayTotal(side);
    const remaining = round.target - total;
    const picksLeft = replyPick && active ? 1 : round.settings.pickLimit - side.picks.length;
    const club = clubFor(side.club, era);
    const card = el('article', active && pvp ? 'score active' : 'score');
    const status = statusText[side.status] || (active ? (pvp ? 'Picking' : 'In play') : (round.finished ? 'Finished' : 'Waiting'));
    card.append(
      el('p', 'side', pvp ? `Side ${index === 0 ? 'A' : 'B'} · ${status}` : status),
      clubCaption('h2', club),
      el('div', busted ? 'total busted' : 'total', (darts ? remaining : total).toLocaleString('en-AU')),
      el('p', 'hint score-target', darts ? 'Remaining to checkout' : busted ? `${-remaining} over target` : `${remaining} to target`),
      el('p', 'hint score-picks', darts ? `${side.picks.length} ${side.picks.length === 1 ? 'pick' : 'picks'} used` : `${picksLeft} ${picksLeft === 1 ? 'pick' : 'picks'} left`),
    );
    if (darts && !pvp && active) {
      const count = checkoutPicksLeft(round, club, 10);
      if (count < 10) {
        const players = count === 1 ? 'player' : 'players';
        card.append(el('p', 'hint score-checkout', `Only ${count} ${players} can keep the checkout open.`));
      }
    }
    return card;
  }));
  if (pvp && round.sides[0].club !== round.sides[1].club) {
    const club = clubFor(round.sides[round.turn].club, era);
    clubTheme.set(club, !entering, scoreboard.children[round.turn]);
  }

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

  const history = round.sides.flatMap((side, index) => side.picks.map(pick => ({ pick, index, club: clubFor(side.club, era) })))
    .sort((a, b) => b.pick.order - a.pick.order);
  const coverage = statCoverage(stat, era, data, advancedRange);
  $('history').hidden = history.length === 0;
  $('history-list').replaceChildren(...history.map(({ pick, index, club }) => {
    const row = el('li');
    const player = el('div', 'history-player');
    player.append(playerCaption(pick.name, jerseyClub(club, pick.id)));
    const career = careers.players[pick.id];
    if (career) player.append(careerYears(career, coverage));
    row.append(
      el('span', 'draft-side', pvp ? `Side ${index === 0 ? 'A' : 'B'}` : ''),
      player,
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
  closePlayerSearch();
  searchInput.value = '';
  searchTrigger.classList.remove('has-query');
  $('player-search-label').textContent = searchInput.placeholder;
  $('confirmation').hidden = true;
  $('confirm-clubs').replaceChildren();
  $('suggestions').hidden = true;
  $('suggestions').replaceChildren();
}

function positionPlayerSearch() {
  if (!searchDialog.open) return;
  const viewport = window.visualViewport;
  const top = viewport?.offsetTop ?? 0;
  const height = viewport?.height ?? window.innerHeight;
  searchDialog.style.setProperty('--search-top', `${top}px`);
  searchDialog.style.setProperty('--search-height', `${height}px`);
  searchDialog.style.setProperty('--search-left', `${viewport?.offsetLeft ?? 0}px`);
  searchDialog.style.setProperty('--search-width', `${viewport?.width ?? window.innerWidth}px`);
  searchDialog.style.setProperty('--search-bottom', window.innerHeight - top - height > 80 ? '0px' : '');
}

function openPlayerSearch() {
  searchPageY = window.scrollY;
  document.body.style.setProperty('--search-page-top', `${-searchPageY}px`);
  searchInput.value = selected ? $('player-search-label').textContent : '';
  searchTrigger.focus({ preventScroll: true });
  searchDialog.showModal();
  positionPlayerSearch();
  searchInput.focus({ preventScroll: true });
  searchPlayers();
}

function closePlayerSearch() {
  if (!searchDialog.open) return;
  searchDialog.close();
  document.body.style.removeProperty('--search-page-top');
  window.scrollTo(0, searchPageY);
}

function searchMessage(message) {
  const status = $('search-feedback');
  status.hidden = !message;
  renderFeedback(status, message ? { message, error: true } : null);
}

function previewPick(player, club, coverage) {
  const blocked = pickWarning(round, club, player.id);
  if (blocked) {
    searchMessage(blocked);
    return;
  }
  selected = player;
  searchTrigger.classList.add('has-query');
  $('player-search-label').textContent = searchInput.value.trim();
  $('confirm-name').replaceChildren(playerCaption(player.name, jerseyClub(club, player.id)));
  const latest = player.career.stints.filter(stint => stint.last === careers.lastSeason);
  $('confirm-clubs').replaceChildren(...player.career.stints.map(stint => {
    const row = el('li');
    const name = stint.club === 'manly' ? 'Manly' : clubFor(stint.club, 'all').short;
    row.append(el('span', '', name), careerYears(stint, coverage, latest.length === 1 && latest[0] === stint));
    return row;
  }));
  $('confirmation').hidden = false;
  closePlayerSearch();
  $('confirm-pick').focus();
}

function searchPlayers() {
  const query = normalise(searchInput.value);
  const suggestions = $('suggestions');
  searchMessage('');
  suggestions.hidden = query.length < 2;
  suggestions.replaceChildren();
  if (query.length < 2) return;

  const locked = getLocked(round);
  const era = roundEra();
  const club = clubFor(round.sides[round.turn].club, era);
  const stat = STATS.find(entry => entry.id === round.stat);
  const coverage = statCoverage(stat, era, data, advancedRange);
  const roster = new Map(club.players.map(player => [player.id, player]));
  const words = query.split(' ');
  const matches = players.filter(player => words.every(word => player.search.includes(word))).map(player => ({
    player,
    used: locked.has(player.id),
    warning: pickEligibilityWarning(round, club, roster.get(player.id)),
    rank: player.search === query ? 0 : player.search.startsWith(query) ? 1 : 2,
  })).sort((a, b) => a.rank - b.rank || Number(Boolean(a.used || a.warning)) - Number(Boolean(b.used || b.warning)));
  if (!matches.length) {
    suggestions.append(el('li', 'empty', 'No matching players.'));
    return;
  }
  suggestions.replaceChildren(...matches.map(({ player, used, warning }) => {
    const row = el('li');
    const button = el('button');
    button.type = 'button';
    button.disabled = used;
    button.append(playerCaption(player.name, jerseyClub(club, player.id), { ineligible: used || Boolean(warning), moreClubs: player.moreClubs }),
      careerYears(player.career, coverage));
    if (used) button.append(el('span', 'hint', round.sides.length > 1 ? 'Drafted' : 'Used'));
    button.addEventListener('click', () => {
      if (warning) searchMessage(warning);
      else previewPick(player, club, coverage);
    });
    row.append(button);
    return row;
  }));
  suggestions.scrollTop = 0;
}

function submitPick(event) {
  event.preventDefault();
  if (!selected) return;
  const era = roundEra();
  const club = clubFor(round.sides[round.turn].club, era);
  const response = pickPlayer(round, [...clubPools.get(era).values()], selected.id);
  const stat = STATS.find(entry => entry.id === round.stat).name.toLowerCase();
  if (response.error) feedback = { message: response.error, error: true };
  else {
    const { pick } = response;
    const message = `${pick.name} · ${pick.value} ${stat}${pick.bust ? ' · Bust' : ''}`;
    feedback = { message, club: jerseyClub(club, pick.id), error: pick.bust };
  }
  resetSearch();
  save();
  renderRound();
  if (round.finished) $('result-title').focus({ preventScroll: true });
  else searchTrigger.focus({ preventScroll: true });
}

function backToSetup() {
  round = null;
  draw = { clubs: [], stat: DEFAULT_STAT };
  feedback = null;
  resetSearch();
  $('playing').hidden = true;
  $('setup').hidden = false;
  syncClubLogos();
  positionClubDraw();
  positionStatWheel(draw.stat);
  renderSettings();
  save();
  focusAtTop('setup-title');
}

function bindEvents() {
  for (const button of buttonSettings) button.addEventListener('click', () => {
    const { setting, value } = button.dataset;
    if (setting === 'era') return changeEra(value);
    updateSettings(setting, setting === 'dartsTarget' ? Number(value) : value);
  });
  $('target-down').onclick = () => stepTarget(-1);
  $('target-up').onclick = () => stepTarget(1);
  $('limit-down').onclick = () => updateSettings('pickLimit', settings.pickLimit - 1);
  $('limit-up').onclick = () => updateSettings('pickLimit', settings.pickLimit + 1);
  $('spin-club').onclick = $('retry-club').onclick = () => spin('club');
  $('all-clubs').onclick = () => spin('all-clubs');
  $('spin-stat').onclick = $('retry-stat').onclick = () => spin('stat');
  $('use-lower').onclick = () => {
    if (!lower) return;
    if (settings.scoring === 'darts') {
      const preset = DARTS_TARGETS.find(value => dartsTargetScore(value, draw.stat, settings.allClubs) === lower);
      if (preset !== undefined) updateSettings('dartsTarget', preset);
    } else updateSettings('target', lower);
  };
  window.addEventListener('online', syncClubLogos);
  window.addEventListener('offline', syncClubLogos);
  $('start').onclick = enterRound;
  searchTrigger.onclick = openPlayerSearch;
  $('close-player-search').onclick = closePlayerSearch;
  searchDialog.addEventListener('cancel', event => {
    event.preventDefault();
    closePlayerSearch();
  });
  const suggestions = $('suggestions');
  let searchTouchY = 0;
  searchDialog.addEventListener('touchstart', event => {
    searchTouchY = event.touches[0].clientY;
  }, { passive: true });
  // With the keyboard up, iOS can turn swipes at a scroll boundary into page panning.
  searchDialog.addEventListener('touchmove', event => {
    if (event.touches.length !== 1) return;
    const y = event.touches[0].clientY;
    const distance = y - searchTouchY;
    searchTouchY = y;
    const atTop = suggestions.scrollTop <= 0;
    const atBottom = suggestions.scrollTop + suggestions.clientHeight >= suggestions.scrollHeight - 1;
    if (!suggestions.contains(event.target) || (distance > 0 && atTop) || (distance < 0 && atBottom)) {
      event.preventDefault();
    }
  }, { passive: false });
  searchInput.addEventListener('input', searchPlayers);
  $('player-search-form').addEventListener('submit', event => event.preventDefault());
  window.addEventListener('resize', positionPlayerSearch);
  window.visualViewport?.addEventListener('resize', positionPlayerSearch);
  window.visualViewport?.addEventListener('scroll', positionPlayerSearch);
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
  const exitDialog = $('exit-dialog');
  $('exit').onclick = () => {
    exitDialog.returnValue = '';
    exitDialog.showModal();
  };
  exitDialog.addEventListener('close', () => {
    if (exitDialog.returnValue === 'end') backToSetup();
  });
}

async function initialise() {
  try {
    const files = ['players.json', 'advanced-stats.json', 'era-stats.json', 'player-careers.json'];
    const [base, advanced, eras, careerData] = await Promise.all(files.map(async file => {
      const response = await fetch(`./data/${file}`);
      if (!response.ok) throw new Error(`${file} returned ${response.status}`);
      return response.json();
    }));
    data = base;
    careers = careerData;
    advancedRange = { firstSeason: advanced.firstSeason, lastSeason: advanced.lastSeason };
    for (const club of data.clubs) {
      const clubStats = advanced.clubs[club.id];
      for (const player of club.players) Object.assign(player, clubStats[player.id]);
    }
    clubPools = buildClubPools(data.clubs, eras);
    players = clubFor(ALL_CLUB_ID, 'all').players.map(({ id, name }) => {
      const career = careers.players[id];
      const moreClubs = new Set(career.stints.map(stint => stint.club)).size > 1;
      return { id, name, search: normalise(name), career, moreClubs };
    }).sort((a, b) => a.name.localeCompare(b.name, 'en-AU'));
    restore();
    clubTheme = initClubTheme(gameShell, $('club-carousel'));
    reconcileDraw();
    buildClubCarousel();
    drawStatWheel();
    positionStatWheel(draw.stat);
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
