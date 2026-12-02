const MOTION = '(prefers-reduced-motion: reduce)';
const SPIN_TIME = 980;
const MIN_TRAVEL = 6;

function offset(position) {
  return `translateX(calc(-${position} * (var(--carousel-tile) + var(--carousel-gap)) - var(--carousel-tile) / 2))`;
}

export function initClubCarousel(viewport, clubs, renderClub) {
  const track = document.createElement('div');
  track.className = 'club-carousel-track';
  const count = clubs.length;
  function makeTile(club) {
    const tile = document.createElement('div');
    tile.className = 'club-carousel-tile';
    tile.style.setProperty('--club-color', club.color);
    tile.append(renderClub(club));
    return tile;
  }

  // Keep adjacent tiles visible before the spin and beyond its stopping point.
  for (let copy = 0; copy < 4; copy++) track.append(...clubs.map(makeTile));
  viewport.replaceChildren(track);

  let index = 0;
  let currentTile;
  track.style.transform = offset(count);

  return {
    async moveTo(clubId, animate = true) {
      const target = clubs.findIndex(club => club.id === clubId);
      const next = Math.max(0, target);
      currentTile?.classList.remove('is-current');

      if (target >= 0 && animate && !matchMedia(MOTION).matches) {
        const forward = (next - index + count) % count;
        const travel = forward < MIN_TRAVEL ? forward + count : forward;
        const animation = track.animate([
          { transform: offset(count + index) },
          { transform: offset(count + index + travel) },
        ], { duration: SPIN_TIME, easing: 'cubic-bezier(0.13, 0.64, 0.19, 1)', fill: 'forwards' });
        await animation.finished;
        track.style.transform = offset(count + next);
        animation.cancel();
      } else {
        track.style.transform = offset(count + next);
      }

      index = next;
      currentTile = target >= 0 ? track.children[count + index] : null;
      currentTile?.classList.add('is-current');
    },
  };
}
