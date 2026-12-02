import {
  STATS, DARTS_TARGETS, DEFAULT_SETTINGS, MAX_TARGET, MAX_PICKS, assessDraw,
  lowerTarget, createRound, getLocked, displayTotal, checkoutPicksLeft, classicDartsBustReason,
  pickPlayer, closeSide, result, isReplyPick, resumeRound,
} from './game.mjs';

const $ = id => document.getElementById(id);
const gameShell = document.querySelector('.shell');
const STORAGE_KEY = 'nrl500:v1';
const LOGO_STORAGE_KEY = 'nrl500:logo-links:v1';
const rotations = { club: 0, stat: 0 };
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const buttonSettings = [...document.querySelectorAll('[data-setting]')];
const statusText = { banked: 'Banked', exact: 'Exact', bust: 'Bust', out: 'Out' };

let data;
let players;
let settings = { ...DEFAULT_SETTINGS };
let draw = { clubs: [], stat: null };
let round = null;
let selected = null;
let lower = null;
let spinning = false;
let feedback = '';
let feedbackError = false;
let logoLinks = {};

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
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ settings, round, draw }));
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
    if (Number.isInteger(prior.target) && prior.target % 100 === 0 && prior.target >= 100 && prior.target <= MAX_TARGET) settings.target = prior.target;
    if (Number.isInteger(prior.pickLimit) && prior.pickLimit >= 1 && prior.pickLimit <= MAX_PICKS) settings.pickLimit = prior.pickLimit;
    if (Array.isArray(saved.draw?.clubs) && saved.draw.clubs.every(id => data.clubs.some(club => club.id === id))) draw.clubs = saved.draw.clubs;
    if (STATS.some(stat => stat.id === saved.draw?.stat)) draw.stat = saved.draw.stat;
    if (saved.round?.sides?.length && saved.round.sides.every(side => data.clubs.some(club => club.id === side.club)) && STATS.some(stat => stat.id === saved.round.stat)) round = resumeRound(saved.round);
  } catch {
    // Ignore invalid or unavailable saved data.
  }
}

const clubFor = id => data.clubs.find(club => club.id === id);
const isDifferent = () => settings.mode === 'pvp' && settings.clubs === 'different';

function parseLogoLinks(text) {
  const links = JSON.parse(text);
  if (!links || typeof links !== 'object' || Array.isArray(links)) throw new Error('Invalid logo list');
  const entries = Object.entries(links);
  if (!entries.length || entries.length > data.clubs.length) throw new Error('Invalid logo count');
  return Object.fromEntries(entries.map(([id, value]) => {
    if (!clubFor(id) || typeof value !== 'string') throw new Error('Invalid club or link');
    const url = new URL(value);
    if (url.origin !== 'https://www.nrl.com' || url.username || url.password ||
        !/^\/\.theme\/[a-z-]+\/badge(?:-light)?\.svg$/.test(url.pathname)) {
      throw new Error('Invalid badge URL');
    }
    return [id, url.href];
  }));
}

function syncClubLogo(image) {
  const source = navigator.onLine ? logoLinks[image.dataset.clubLogo] ?? null : null;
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

function showLogoSettings(message = '') {
  const count = Object.keys(logoLinks).length;
  $('add-logos').textContent = count ? 'Replace logo links' : 'Add logo links';
  $('remove-logos').hidden = !count;
  $('logo-status').textContent = message || (count ? `${count} logo links saved on this device.` : '');
}

function saveLogoLinks(links, message) {
  try {
    if (Object.keys(links).length) localStorage.setItem(LOGO_STORAGE_KEY, JSON.stringify(links));
    else localStorage.removeItem(LOGO_STORAGE_KEY);
  } catch {
    showLogoSettings('Logo links could not be saved on this device.');
    return;
  }
  logoLinks = links;
  syncClubLogos();
  showLogoSettings(message);
}

async function importLogoLinks({ target: input }) {
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  try {
    if (file.size > 32768) throw new Error('Logo list is too large');
    saveLogoLinks(parseLogoLinks(await file.text()));
  } catch {
    showLogoSettings('Choose a valid NRL 500 logo links file.');
  }
}

function clubCaption(tag, club, prefix = '') {
  const caption = el(tag, 'club-caption');
  const jersey = el('span', 'club-jersey');
  jersey.setAttribute('aria-hidden', 'true');
  jersey.style.setProperty('--club-color', club.color);
  caption.append(clubLogo(club.id), jersey, el('span', '', prefix + club.short));
  return caption;
}

function drawWheel(kind, items) {
  const node = $(`${kind}-wheel`);
  const step = 360 / items.length;
  const slices = items.map((item, index) => `color-mix(in srgb, ${item.color} 28%, #141920) ${step * index}deg ${step * (index + 1)}deg`);
  const colours = `conic-gradient(from ${-step / 2}deg, ${slices.join(', ')})`;
  node.style.background = colours;
  if (items.length > 8) {
    const separators = `repeating-conic-gradient(from ${-step / 2}deg, #101317 0deg 1deg, transparent 1deg ${step}deg)`;
    node.style.background = `${separators}, ${colours}`;
  }
  node.replaceChildren(...items.map((item, index) => {
    const label = el('span', 'slice-label');
    label.style.setProperty('--angle', `${step * index}deg`);
    label.append(el('span', '', item.code));
    if (kind === 'club') label.append(clubLogo(item.id));
    return label;
  }));
}

function setSpinAngle(kind, index, length, animate) {
  if (index < 0) return;
  const landing = (360 - index * 360 / length) % 360;
  const previous = rotations[kind];
  const angle = animate ? previous + 1080 + (landing - previous % 360 + 360) % 360 : landing;
  rotations[kind] = angle;
  $(`${kind}-wheel`).style.transform = `rotate(${angle}deg)`;
}

const randomItem = items => items[Math.floor(Math.random() * items.length)];

async function spin(kind) {
  if (spinning) return;
  spinning = true;
  const items = kind === 'club' ? data.clubs : STATS;
  const item = randomItem(items);
  let finalItem = item;
  let clubs = [item.id];
  if (kind === 'club' && isDifferent()) {
    finalItem = randomItem(items.filter(candidate => candidate.id !== item.id));
    clubs = [item.id, finalItem.id];
  }
  renderDraw();
  setSpinAngle(kind, items.indexOf(finalItem), items.length, true);
  await new Promise(resolve => setTimeout(resolve, reducedMotion.matches ? 0 : 825));
  if (kind === 'club') draw.clubs = clubs;
  else draw.stat = item.id;
  spinning = false;
  save();
  renderDraw();
}

function updateSettings(key, value) {
  if (spinning || settings[key] === value) return;
  settings[key] = value;
  if (key === 'mode' || key === 'clubs') {
    if (isDifferent() && draw.clubs.length !== 2) draw.clubs = [];
    if (!isDifferent()) draw.clubs = draw.clubs.slice(0, 1);
    setSpinAngle('club', data.clubs.findIndex(club => club.id === draw.clubs.at(-1)), data.clubs.length, false);
  }
  save();
  renderSettings();
}

function renderSettings() {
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
  $('target-value').textContent = settings.target;
  $('limit-value').textContent = settings.pickLimit;
  $('target-down').disabled = spinning || settings.target <= 100;
  $('target-up').disabled = spinning || settings.target >= MAX_TARGET;
  $('limit-down').disabled = spinning || settings.pickLimit <= 1;
  $('limit-up').disabled = spinning || settings.pickLimit >= MAX_PICKS;
  renderDraw();
}

function renderDraw() {
  $('spin-club').textContent = isDifferent() ? 'Spin clubs' : 'Spin club';
  for (const id of ['spin-club', 'spin-stat', 'retry-club', 'retry-stat', 'use-lower']) $(id).disabled = spinning;
  const clubChoices = draw.clubs.map((id, index) => {
    const side = isDifferent() ? `Side ${index === 0 ? 'A' : 'B'} · ` : '';
    return clubCaption('strong', clubFor(id), side);
  });
  $('club-choice').replaceChildren(...clubChoices);
  const stat = STATS.find(item => item.id === draw.stat);
  $('stat-choice').replaceChildren(...(stat ? [el('strong', '', stat.name)] : []));

  const ready = !spinning && draw.clubs.length && stat;
  $('assessment').hidden = !ready;
  $('start').disabled = true;
  for (const button of buttonSettings) button.disabled = spinning;
  if (!ready) return;

  const clubs = draw.clubs.map(clubFor);
  const evaluations = clubs.map(club => assessDraw(club, stat.id, settings));
  const blocked = evaluations.some(check => !check.reachable);
  $('assessment').classList.toggle('warning', blocked);
  $('assessment-details').replaceChildren(...evaluations.map((check, index) => {
    const message = el('p');
    const prefix = clubs.length > 1 ? `${clubs[index].short} · ` : '';
    message.append(el('strong', '', prefix + check.label), ` · ${check.percentage.toLocaleString('en-AU')}%`);
    return message;
  }));
  $('assessment-actions').hidden = !blocked;
  lower = blocked ? lowerTarget(clubs, stat.id, settings) : null;
  $('use-lower').hidden = !lower;
  if (lower) $('use-lower').textContent = `Play to ${lower}`;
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
    const card = el('article', active && pvp ? 'panel score active' : 'panel score');
    card.style.setProperty('--club-color', club.color);
    const status = statusText[side.status] || (active ? (pvp ? 'Picking' : 'In play') : (round.finished ? 'Finished' : 'Waiting'));
    card.append(
      el('p', 'side', pvp ? `Side ${index === 0 ? 'A' : 'B'} · ${status}` : status),
      clubCaption('h2', club),
      el('div', busted ? 'total busted' : 'total', darts ? remaining : total),
      el('p', 'hint', darts ? 'Remaining to checkout' : busted ? `${-remaining} over target` : `${remaining} to target`),
      el('p', 'hint', darts ? `${side.picks.length} ${side.picks.length === 1 ? 'pick' : 'picks'} used` : `${picksLeft} ${picksLeft === 1 ? 'pick' : 'picks'} left`),
    );
    if (darts && !pvp && active) {
      const count = checkoutPicksLeft(round, club);
      if (count < 10) {
        const players = count === 1 ? 'player' : 'players';
        card.append(el('p', 'hint', `Only ${count} ${players} can keep the checkout open.`));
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
    let detail = summary.detail || feedback;
    if (!detail && !pvp && difference) {
      detail = difference < 0 ? `${-difference} over the target.` : `${difference} short of the target.`;
    }
    $('result-detail').hidden = !detail;
    $('result-detail').textContent = detail;
  } else {
    const sideName = round.turn === 0 ? 'Side A' : 'Side B';
    $('pick-title').textContent = replyPick ? `${sideName} has one pick to tie` : pvp ? `${sideName} picks` : 'Name a player';
    $('close-side').textContent = darts ? 'Concede' : 'Bank score';
    renderPickFeedback();
  }

  const history = round.sides.flatMap((side, index) => side.picks.map(pick => ({ pick, index })))
    .sort((a, b) => b.pick.order - a.pick.order);
  $('history').hidden = history.length === 0;
  $('history-list').replaceChildren(...history.map(({ pick, index }) => {
    const row = el('li');
    row.append(
      el('span', 'draft-side', pvp ? `Side ${index === 0 ? 'A' : 'B'}` : ''),
      el('span', '', pick.name),
      el('span', pick.bust ? 'value busted' : 'value', pick.bust ? `${pick.value} · Bust` : `${darts && pick.value ? '−' : '+'}${pick.value}`),
    );
    return row;
  }));
}

function renderPickFeedback(message = feedback, error = feedbackError) {
  const status = $('pick-feedback');
  if (status.textContent !== message) status.textContent = message;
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
  renderPickFeedback();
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
    const button = el('button', '', player.name);
    button.type = 'button';
    button.disabled = locked.has(player.id);
    if (player.era) button.append(el('span', 'hint player-era', player.era));
    if (button.disabled) button.append(el('span', 'hint', round.sides.length > 1 ? 'Drafted' : 'Used'));
    button.addEventListener('click', () => {
      const blocked = classicDartsBustReason(round, club, player.id);
      if (blocked) {
        renderPickFeedback(blocked, true);
        return;
      }
      renderPickFeedback();
      selected = player;
      $('confirm-name').textContent = player.era ? `${player.name} (${player.era})` : player.name;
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
  const response = pickPlayer(round, data.clubs, selected.id);
  const stat = STATS.find(entry => entry.id === round.stat).name.toLowerCase();
  if (response.error) feedback = response.error;
  else {
    const { pick } = response;
    feedback = `${pick.name} · ${pick.value} ${stat}${pick.bust ? ' · Bust' : ''}`;
  }
  feedbackError = Boolean(response.error || response.pick?.bust);
  resetSearch();
  save();
  renderRound();
  if (round.finished) $('result-title').focus({ preventScroll: true });
  else if (!matchMedia('(pointer: coarse)').matches) $('player-search').focus({ preventScroll: true });
}

function backToSetup() {
  round = null;
  draw = { clubs: [], stat: null };
  feedback = '';
  feedbackError = false;
  resetSearch();
  save();
  $('playing').hidden = true;
  $('setup').hidden = false;
  renderSettings();
  focusAtTop('setup-title');
}

function bindEvents() {
  for (const button of buttonSettings) button.addEventListener('click', () => {
    const { setting, value } = button.dataset;
    updateSettings(setting, setting === 'dartsTarget' ? Number(value) : value);
  });
  $('target-down').onclick = () => updateSettings('target', settings.target - 100);
  $('target-up').onclick = () => updateSettings('target', settings.target + 100);
  $('limit-down').onclick = () => updateSettings('pickLimit', settings.pickLimit - 1);
  $('limit-up').onclick = () => updateSettings('pickLimit', settings.pickLimit + 1);
  $('spin-club').onclick = $('retry-club').onclick = () => spin('club');
  $('spin-stat').onclick = $('retry-stat').onclick = () => spin('stat');
  $('use-lower').onclick = () => updateSettings(settings.scoring === 'darts' ? 'dartsTarget' : 'target', lower);
  $('add-logos').onclick = () => $('logo-file').click();
  $('logo-file').addEventListener('change', importLogoLinks);
  $('remove-logos').onclick = () => {
    saveLogoLinks({}, 'Logo links removed.');
    $('add-logos').focus();
  };
  window.addEventListener('online', syncClubLogos);
  window.addEventListener('offline', syncClubLogos);
  $('start').onclick = enterRound;
  $('player-search').addEventListener('input', searchPlayers);
  $('pick-form').addEventListener('submit', submitPick);
  $('close-side').onclick = () => {
    closeSide(round);
    feedback = '';
    feedbackError = false;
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
    const response = await fetch('./data/players.json');
    if (!response.ok) throw new Error(`Player stats returned ${response.status}`);
    data = await response.json();
    const unique = new Map();
    for (const club of data.clubs) for (const player of club.players) {
      const years = data.playerEras?.[player.id];
      let era = '';
      if (years) era = years[0] === years[1] ? String(years[0]) : `${years[0]}–${years[1]}`;
      unique.set(player.id, { id: player.id, name: player.name, search: normalise(player.name), era });
    }
    players = [...unique.values()].sort((a, b) => a.name.localeCompare(b.name, 'en-AU'));
    restore();
    try {
      const savedLinks = localStorage.getItem(LOGO_STORAGE_KEY);
      if (savedLinks) logoLinks = parseLogoLinks(savedLinks);
    } catch {
      // Ignore invalid or unavailable saved links.
    }
    showLogoSettings();
    drawWheel('club', data.clubs);
    drawWheel('stat', STATS);
    setSpinAngle('club', data.clubs.findIndex(club => club.id === draw.clubs.at(-1)), data.clubs.length, false);
    setSpinAngle('stat', STATS.findIndex(stat => stat.id === draw.stat), STATS.length, false);
    $('data-note').textContent = `${data.clubs.length} clubs · ${data.firstSeason}–${data.lastSeason} · Rugby League Project`;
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
