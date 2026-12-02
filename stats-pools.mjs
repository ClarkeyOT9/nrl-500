import { ALL_CLUB_ID, STATS } from './game.mjs';

export const ERAS = {
  all: {},
  '1998-2009': { from: 1998, to: 2009 },
  '2010-2019': { from: 2010, to: 2019 },
  '2020+': { from: 2020 },
};

export const ALL_CLUB = { id: ALL_CLUB_ID, name: 'All Clubs', short: 'All Teams', color: '#aebdab' };

const RETIRED_CLUB_COLORS = {
  'adelaide-rams': '#638ad8',
  'balmain-tigers': '#edac45',
  'gold-coast-chargers': '#52c8ba',
  'illawarra-steelers': '#f06454',
  'north-sydney-bears': '#dd5067',
  'northern-eagles': '#c27b99',
  'st-george-dragons': '#f25558',
  'western-suburbs-magpies': '#e2e7e8',
};

export function statCoverage(stat, era, base, advanced) {
  const { firstSeason, lastSeason } = stat.advanced ? advanced : base;
  const { from = firstSeason, to = lastSeason } = ERAS[era];
  const start = Math.max(from, firstSeason);
  const end = Math.min(to, lastSeason);
  return start <= end ? { start, end } : null;
}

export function statYears(stat, era, base, advanced) {
  const range = statCoverage(stat, era, base, advanced);
  if (!range) return '';
  if (era === '2020+' && range.start === ERAS[era].from) return era;
  return `${range.start}–${range.end}`;
}

function allClubPool(clubs) {
  const players = new Map();
  for (const club of clubs) {
    for (const player of club.players) {
      if (!players.has(player.id)) {
        players.set(player.id, { id: player.id, name: player.name });
      }
      const total = players.get(player.id);
      for (const { id: stat } of STATS) {
        if (Number.isSafeInteger(player[stat])) total[stat] = (total[stat] ?? 0) + player[stat];
      }
    }
  }
  return { ...ALL_CLUB, players: [...players.values()] };
}

export function buildClubPools(clubs, { eras, retiredClubs = [] }) {
  const allClubs = [...clubs, ...retiredClubs].map(club => ({
    ...club, short: club.short ?? club.name, color: club.color ?? RETIRED_CLUB_COLORS[club.id] ?? ALL_CLUB.color,
  }));
  const pools = new Map();
  for (const era of Object.keys(ERAS)) {
    const scopedClubs = era === 'all' ? allClubs : allClubs.map(club => ({
      ...club,
      players: club.players.flatMap(({ id, name }) => {
        const totals = eras[era][club.id]?.[id];
        return totals ? [{ id, name, ...totals }] : [];
      }),
    }));
    const byId = new Map(scopedClubs.map(club => [club.id, club]));
    byId.set(ALL_CLUB_ID, allClubPool(scopedClubs));
    pools.set(era, byId);
  }
  return pools;
}
