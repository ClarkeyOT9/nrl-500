export const STATS = [
  { id: 'tries', name: 'Tries', code: 'TRY', color: '#d5f463' },
  { id: 'games', name: 'Games played', code: 'GMS', color: '#88aaff' },
  { id: 'points', name: 'Points', code: 'PTS', color: '#f4a979' },
];

export const DARTS_TARGETS = [301, 501, 701];
export const MAX_TARGET = 2000;
export const MAX_PICKS = 26;
export const DEFAULT_SETTINGS = {
  mode: 'classic', scoring: 'target', clubs: 'same', target: 500, pickLimit: 13, dartsTarget: 501,
};

export function activeTarget(settings) {
  return settings.scoring === 'darts' ? settings.dartsTarget : settings.target;
}

// The descending sum loop uses each player at most once. Only the fewest
// picks for each sum matter, even when several players have the same value.
function fewestPicks(values, target) {
  const minimum = new Float64Array(target + 1).fill(Infinity);
  minimum[0] = 0;
  for (const value of values) {
    if (value <= 0 || value > target) continue;
    for (let sum = target; sum >= value; sum--) {
      minimum[sum] = Math.min(minimum[sum], minimum[sum - value] + 1);
    }
  }
  return minimum;
}

function countCheckoutPicks(values, remaining) {
  const viableByValue = new Map();
  let viable = 0;
  for (const value of values) {
    if (value > remaining) continue;
    if (!viableByValue.has(value)) {
      const otherPlayers = [...values];
      otherPlayers.splice(otherPlayers.indexOf(value), 1);
      const afterPick = remaining - value;
      viableByValue.set(value, Number.isFinite(fewestPicks(otherPlayers, afterPick)[afterPick]));
    }
    if (viableByValue.get(value)) viable++;
  }
  return viable;
}

function difficultyLabel(pressure) {
  if (pressure >= 0.9) return 'Almost impossible';
  if (pressure >= 0.75) return 'Hard';
  if (pressure >= 0.5) return 'Moderate';
  return 'Easy';
}

export function assessDraw(club, stat, settings, remaining = activeTarget(settings)) {
  const values = club.players.map(player => player[stat]).filter(value => value > 0);
  const minimum = fewestPicks(values, remaining);
  const darts = settings.scoring === 'darts';
  const limit = darts ? values.length : settings.pickLimit;
  const reachable = minimum[remaining] <= limit;
  const highest = minimum.findLastIndex(count => count <= limit);
  if (!reachable) {
    return { reachable, highest, label: 'Unreachable' };
  }

  if (darts) {
    const viable = countCheckoutPicks(values, remaining);
    const pressure = 1 - viable / values.length;
    return { reachable, highest, viable, choices: values.length, label: difficultyLabel(pressure) };
  }

  const ceiling = values.filter(value => value <= remaining).sort((a, b) => b - a)
    .slice(0, limit).reduce((sum, value) => sum + value, 0);
  const ratio = remaining / ceiling;
  return { reachable, highest, ceiling, share: Math.round(ratio * 100), minimum: minimum[remaining], label: difficultyLabel(ratio) };
}

export function lowerTarget(clubs, stat, settings) {
  const target = activeTarget(settings);
  const candidates = settings.scoring === 'darts'
    ? DARTS_TARGETS.filter(value => value < target).reverse()
    : Array.from({ length: target / 100 - 1 }, (_, index) => target - 100 * (index + 1));
  const limit = settings.scoring === 'darts' ? Infinity : settings.pickLimit;
  const minimums = clubs.map(club => fewestPicks(club.players.map(player => player[stat]), target - 1));
  return candidates.find(value => minimums.every(minimum => Number.isFinite(minimum[value]) && minimum[value] <= limit));
}

export function createRound(settings, clubIds, stat, starter = 0) {
  const sides = clubIds.map(club => ({ club, total: 0, status: 'playing', picks: [] }));
  return { settings: { ...settings }, clubIds: [...clubIds], stat, target: activeTarget(settings), turn: starter, sides, finished: false };
}

export function getLocked(round) {
  return new Set(round.sides.flatMap(side => side.picks.map(pick => pick.id)));
}

function unusedScoringValues(round, club, excludeId) {
  const locked = getLocked(round);
  return club.players.filter(player => player.id !== excludeId && !locked.has(player.id))
    .map(player => player[round.stat]).filter(value => value > 0);
}

export function checkoutPicksLeft(round, club) {
  const remaining = round.target - round.sides[round.turn].total;
  return countCheckoutPicks(unusedScoringValues(round, club), remaining);
}

export function classicDartsBustReason(round, club, id) {
  if (round.settings.scoring !== 'darts' || round.sides.length !== 1) return '';
  const player = club.players.find(player => player.id === id);
  if (!player) return '';
  const value = player[round.stat];
  const remaining = round.target - round.sides[0].total - value;
  if (value === 0 || remaining <= 0) return '';

  const otherPlayers = unusedScoringValues(round, club, id);
  if (Number.isFinite(fewestPicks(otherPlayers, remaining)[remaining])) return '';
  return `Bust. ${player.name} would leave ${remaining}, with no way to reach zero using the remaining players.`;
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
    const values = club.players.filter(player => !locked.has(player.id)).map(player => player[round.stat]);
    if (!Number.isFinite(fewestPicks(values, remaining)[remaining])) side.status = 'out';
  }
}

export function pickPlayer(round, clubs, id) {
  if (round.finished) return { error: 'This round is finished.' };
  const side = round.sides[round.turn];
  const club = clubs.find(club => club.id === side.club);
  if (getLocked(round).has(id)) return { error: 'That player has already been picked.' };
  const player = club.players.find(player => player.id === id);
  if (!player) return { error: `No premiership appearances for the ${club.short}.` };
  const blocked = classicDartsBustReason(round, club, id);
  if (blocked) return { error: blocked };

  const value = player[round.stat];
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
