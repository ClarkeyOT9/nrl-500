import { ALL_CLUB_ID, STATS } from './game.mjs';

export const ERAS = {
  all: {},
  '1998-2009': { from: 1998, to: 2009 },
  '2010-2019': { from: 2010, to: 2019 },
  '2020+': { from: 2020 },
};

export const ALL_CLUB = { id: ALL_CLUB_ID, name: 'All Clubs', short: 'All Teams', color: '#aebdab' };

export function statYears(stat, era, base, advanced) {
  const { firstSeason, lastSeason } = stat.advanced ? advanced : base;
  const { from = firstSeason, to = lastSeason } = ERAS[era];
  const start = Math.max(from, firstSeason);
  const end = Math.min(to, lastSeason);
  if (start > end) return '';
  if (era === '2020+' && start === from) return era;
  return `${start}–${end}`;
}

function allClubPool(clubs) {
  const players = new Map();
  for (const club of clubs) {
    for (const player of club.players) {
      if (!players.has(player.id)) {
        players.set(player.id, { id: player.id, name: player.name, primaryClub: { id: club.id, games: player.games } });
      }
      const total = players.get(player.id);
      if (player.games > total.primaryClub.games) total.primaryClub = { id: club.id, games: player.games };
      for (const { id: stat } of STATS) {
        if (Number.isSafeInteger(player[stat])) total[stat] = (total[stat] ?? 0) + player[stat];
      }
    }
  }
  return { ...ALL_CLUB, players: [...players.values()] };
}

export function buildClubPools(clubs, { eras, retiredClubs = [] }) {
  const allClubs = [...clubs, ...retiredClubs].map(club => ({
    ...club, short: club.short ?? club.name, color: club.color ?? ALL_CLUB.color,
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
