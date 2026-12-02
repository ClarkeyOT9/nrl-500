export const STATS = [
  { id: 'tries', name: 'Tries', wheelLabel: 'Tries', color: '#d5f463' },
  { id: 'games', name: 'Games played', wheelLabel: 'Games', color: '#88aaff' },
  { id: 'points', name: 'Points', wheelLabel: 'Points', color: '#f4a979', dartsTargets: [902, 1502, 2102] },
  { id: 'goals', name: 'Goals', wheelLabel: 'Goals', color: '#f2cd74' },
  { id: 'bench', name: 'Bench games', wheelLabel: 'Bench', color: '#79c5ae' },
  { id: 'lineBreaks', name: 'Line Breaks', wheelLabel: 'Line Breaks', color: '#d49ee7', advanced: true },
  { id: 'tackleBreaks', name: 'Tackle Breaks', wheelLabel: 'Tackle Breaks', color: '#f39bb0', advanced: true },
  { id: 'tackles', name: 'Tackles', wheelLabel: 'Tackles', color: '#b1b9e2', advanced: true, dartsMultiplier: 10 },
  { id: 'tryAssists', name: 'Try Assists', wheelLabel: 'Try Assists', color: '#adcf92', advanced: true, clubDartsTargets: [201, 301, 401] },
  { id: 'runMetres', name: 'Run Metres', wheelLabel: 'Run Metres', color: '#aad3df', advanced: true, dartsMultiplier: 100 },
  { id: 'errors', name: 'Errors', wheelLabel: 'Errors', color: '#e38b73', advanced: true },
];

export const DARTS_TARGETS = [301, 501, 701];
export const ALL_CLUB_ID = 'all-clubs';
export const MAX_TARGET = 2000;
export const MAX_PICKS = 26;
export const DEFAULT_SETTINGS = {
  mode: 'classic', scoring: 'target', clubs: 'same', era: 'all', allClubs: false, target: 500, pickLimit: 13, dartsTarget: 501,
};

const STAT_TARGET_LIMITS = {
  tries: [100, 2000], games: [100, 6000], points: [250, 13000, 1500], goals: [100, 3000],
  bench: [100, 2000], lineBreaks: [100, 1500], tackleBreaks: [100, 8000],
  tackles: [1000, 85000, 5000], tryAssists: [100, 1100], runMetres: [10000, 380000, 50000], errors: [100, 3000],
};

const CLUB_TARGET_DEFAULTS = { bench: 300, lineBreaks: 300, tryAssists: 300 };

export function targetScale(stat, allClubs = false) {
  const [step, max, defaultTarget = DEFAULT_SETTINGS.target] = STAT_TARGET_LIMITS[stat] ?? [100, MAX_TARGET];
  const clubDefault = allClubs ? undefined : CLUB_TARGET_DEFAULTS[stat];
  return { step, min: step, max, defaultTarget: clubDefault ?? defaultTarget };
}

export function dartsTargetScore(preset, stat, allClubs = false) {
  const rules = STATS.find(item => item.id === stat);
  const clubTargets = allClubs ? undefined : rules?.clubDartsTargets;
  const targets = clubTargets ?? rules?.dartsTargets;
  const multiplier = rules?.dartsMultiplier ?? 1;
  return targets?.[DARTS_TARGETS.indexOf(preset)] ?? (preset - 1) * multiplier + 1;
}

export function activeTarget(settings, stat) {
  return settings.scoring === 'darts' ? dartsTargetScore(settings.dartsTarget, stat, settings.allClubs) : settings.target;
}

function scoringValue(player, stat) {
  const value = player[stat];
  if (Number.isSafeInteger(value) && value >= 0) return value;
}

// The descending sum loop uses each player at most once. Only the fewest
// picks for each sum matter, even when several players have the same value.
function fewestPicks(values, target, stopAtLimit = 0) {
  const minimum = new Uint8Array(target + 1).fill(MAX_PICKS + 1);
  minimum[0] = 0;
  let highest = 0;
  for (const value of values) {
    if (!(value > 0 && value <= target)) continue;
    highest = Math.min(target, highest + value);
    for (let sum = highest; sum >= value; sum--) {
      minimum[sum] = Math.min(minimum[sum], minimum[sum - value] + 1);
    }
    if (minimum[target] <= stopAtLimit) break;
  }
  return minimum;
}

function canCheckout(values, target) {
  if (target === 0) return true;
  // Each bit records a reachable Darts score. The mask keeps the work bounded by the remaining score.
  const finish = 1n << BigInt(target);
  const mask = (finish << 1n) - 1n;
  let reachable = 1n;
  for (const value of values) {
    if (!(value > 0 && value <= target)) continue;
    reachable |= (reachable << BigInt(value)) & mask;
    if (reachable & finish) return true;
  }
  return false;
}

function countCheckoutPicks(values, remaining, cap) {
  const viableByValue = new Map();
  let viable = 0;
  for (const value of values) {
    if (value > remaining) continue;
    if (!viableByValue.has(value)) {
      const otherPlayers = [...values];
      otherPlayers.splice(otherPlayers.indexOf(value), 1);
      const afterPick = remaining - value;
      viableByValue.set(value, canCheckout(otherPlayers, afterPick));
    }
    if (viableByValue.get(value)) viable++;
    if (viable >= cap) break;
  }
  return viable;
}

function difficultyLabel(pressure) {
  if (pressure >= 0.9) return 'Almost impossible';
  if (pressure >= 0.75) return 'Hard';
  if (pressure >= 0.5) return 'Moderate';
  return 'Easy';
}

export function assessDraw(club, stat, settings, remaining = activeTarget(settings, stat)) {
  const values = club.players.map(player => scoringValue(player, stat)).filter(value => value > 0 && value <= remaining);
  const darts = settings.scoring === 'darts';
  const limit = darts ? values.length : settings.pickLimit;
  if (limit < values.length) values.sort((a, b) => b - a);
  const available = values.slice(0, limit).reduce((sum, value) => sum + value, 0);
  const reachable = available >= remaining && (darts
    ? canCheckout(values, remaining)
    : fewestPicks(values, remaining, limit)[remaining] <= limit);
  const percentage = Math.floor(100 * available / remaining);
  const label = reachable ? difficultyLabel(remaining / available) : 'Unreachable';
  return { reachable, percentage, label };
}

export function lowerTarget(clubs, stat, settings) {
  const target = activeTarget(settings, stat);
  const values = clubs.map(club => club.players.map(player => scoringValue(player, stat)));
  if (settings.scoring === 'darts') {
    return DARTS_TARGETS.map(preset => dartsTargetScore(preset, stat, settings.allClubs)).filter(value => value < target).reverse()
      .find(value => values.every(side => canCheckout(side, value)));
  }
  const { step } = targetScale(stat);
  const maximums = values.map(side => side.filter(value => value > 0 && value < target).sort((a, b) => b - a)
    .slice(0, settings.pickLimit).reduce((sum, value) => sum + value, 0));
  const lowerSteps = Math.floor(Math.min(target - 1, ...maximums) / step);
  const candidates = Array.from({ length: lowerSteps }, (_, index) => (lowerSteps - index) * step);
  if (!candidates.length) return undefined;
  const minimums = values.map(side => fewestPicks(side, candidates[0]));
  return candidates.find(value => minimums.every(minimum => minimum[value] <= settings.pickLimit));
}

export function createRound(settings, clubIds, stat, starter = 0) {
  const sides = clubIds.map(club => ({ club, total: 0, status: 'playing', picks: [] }));
  return { settings: { ...settings }, clubIds: [...clubIds], stat, target: activeTarget(settings, stat), turn: starter, sides, finished: false };
}

export function getLocked(round) {
  return new Set(round.sides.flatMap(side => side.picks.map(pick => pick.id)));
}

function unusedScoringValues(round, club, excludeId) {
  const locked = getLocked(round);
  return club.players.filter(player => player.id !== excludeId && !locked.has(player.id))
    .map(player => scoringValue(player, round.stat)).filter(value => value > 0);
}

export function checkoutPicksLeft(round, club, cap = Infinity) {
  const remaining = round.target - round.sides[round.turn].total;
  return countCheckoutPicks(unusedScoringValues(round, club), remaining, cap);
}

export function classicDartsBustReason(round, club, id) {
  if (round.settings.scoring !== 'darts' || round.sides.length !== 1) return '';
  const player = club.players.find(player => player.id === id);
  if (!player) return '';
  const value = scoringValue(player, round.stat);
  if (!value) return '';
  const remaining = round.target - round.sides[0].total - value;
  if (remaining <= 0) return '';

  const otherPlayers = unusedScoringValues(round, club, id);
  if (canCheckout(otherPlayers, remaining)) return '';
  return `Bust. ${player.name} would leave ${remaining}, with no way to reach zero using the remaining players.`;
}

function missingScoreWarning(stat, player, club) {
  const name = STATS.find(item => item.id === stat)?.name.toLowerCase() ?? 'scoring';
  const scope = club.id === ALL_CLUB_ID ? 'across the NRL' : 'with this club';
  return `No recorded ${name} total for ${player.name} ${scope}.`;
}

export function pickEligibilityWarning(round, club, player) {
  if (!player) {
    const scope = club.id === ALL_CLUB_ID ? 'in the NRL' : `for the ${club.short}`;
    const period = round.settings.era && round.settings.era !== 'all' ? ' in this era' : '';
    return `No premiership appearances ${scope}${period}.`;
  }
  if (scoringValue(player, round.stat) === undefined) return missingScoreWarning(round.stat, player, club);
  return '';
}

export function pickWarning(round, club, id) {
  const player = club.players.find(player => player.id === id);
  return pickEligibilityWarning(round, club, player) || classicDartsBustReason(round, club, id);
}

export function displayTotal(side) {
  return side.total + (side.status === 'bust' ? side.picks.at(-1).value : 0);
}

function nextTurn(round) {
  const side = round.sides[round.turn];
  const otherIndex = 1 - round.turn;
  const other = round.sides[otherIndex];
  if (other?.status === 'playing' && (side.status !== 'exact' || other.picks.length + 1 === side.picks.length)) {
    round.turn = otherIndex;
  } else if (side.status !== 'playing') {
    round.finished = true;
  }
}

export function isReplyPick(round) {
  return !round.finished && round.sides[1 - round.turn]?.status === 'exact';
}

export function resumeRound(round) {
  const exactSide = round.sides.findIndex(side => side.status === 'exact');
  if (exactSide !== -1 && round.sides[1 - exactSide]?.status === 'playing') {
    // Re-evaluate the reply for rounds saved under the older finish rules.
    round.turn = exactSide;
    round.finished = false;
    nextTurn(round);
  }
  return round;
}

function finishUnreachableDarts(round, clubs) {
  const locked = getLocked(round);
  for (const side of round.sides) {
    if (side.status !== 'playing') continue;
    const remaining = round.target - side.total;
    const club = clubs.find(club => club.id === side.club);
    const values = club.players.filter(player => !locked.has(player.id)).map(player => scoringValue(player, round.stat));
    if (!canCheckout(values, remaining)) side.status = 'out';
  }
}

export function pickPlayer(round, clubs, id) {
  if (round.finished) return { error: 'This round is finished.' };
  const side = round.sides[round.turn];
  const club = clubs.find(club => club.id === side.club);
  if (getLocked(round).has(id)) return { error: 'That player has already been picked.' };
  const player = club.players.find(player => player.id === id);
  const warning = pickEligibilityWarning(round, club, player);
  if (warning) return { error: warning };
  const value = scoringValue(player, round.stat);
  const blocked = classicDartsBustReason(round, club, id);
  if (blocked) return { error: blocked };

  const bust = side.total + value > round.target;
  const replyPick = isReplyPick(round);
  const order = round.sides.reduce((count, side) => count + side.picks.length, 0) + 1;
  const pick = { id, name: player.name, value, bust, order };
  side.picks.push(pick);
  if (!bust) side.total += value;

  if (side.total === round.target) {
    side.status = 'exact';
  } else if (round.settings.scoring === 'darts') {
    if (replyPick) side.status = 'out';
    else finishUnreachableDarts(round, clubs);
  } else {
    if (bust) side.status = 'bust';
    else if (replyPick || side.picks.length >= round.settings.pickLimit) side.status = 'banked';
  }
  nextTurn(round);
  return { pick };
}

export function closeSide(round) {
  if (round.finished) return;
  round.sides[round.turn].status = round.settings.scoring === 'darts' ? 'out' : 'banked';
  nextTurn(round);
}

export function result(round) {
  if (!round.finished) return null;
  const [a, b] = round.sides;
  if (!b) {
    if (a.status === 'exact') return { title: round.settings.scoring === 'darts' ? 'Checked out!' : 'Right on target!' };
    if (a.status === 'bust') return { title: 'Bust!' };
    return { title: a.status === 'out' ? 'No checkout' : 'Score banked' };
  }

  if (round.settings.scoring === 'darts') {
    if (a.status === 'exact' && b.status === 'exact') return { title: 'Draw' };
    const checkout = round.sides.findIndex(side => side.status === 'exact');
    if (checkout !== -1) return { title: `Side ${checkout === 0 ? 'A' : 'B'} checks out!` };
    if (a.total === b.total) return { title: 'Draw' };
    return { title: `Side ${a.total > b.total ? 'A' : 'B'} finished closer` };
  }
  if (a.status === 'bust' && b.status === 'bust') return { title: 'Double bust' };
  if (a.status === 'bust') return { title: 'Side B wins' };
  if (b.status === 'bust') return { title: 'Side A wins' };
  if (a.total !== b.total) return { title: `Side ${a.total > b.total ? 'A' : 'B'} wins` };
  if (a.picks.length !== b.picks.length) return { title: `Side ${a.picks.length < b.picks.length ? 'A' : 'B'} wins`, detail: 'Same score, fewer picks.' };
  return { title: 'Draw' };
}
