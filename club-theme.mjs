const REVEAL_MS = 680;

export function initClubTheme(shell, carousel) {
  const layer = document.createElement('div');
  layer.className = 'club-theme-layer';
  layer.setAttribute('aria-hidden', 'true');
  shell.before(layer);
  shell.classList.add('club-theme-enabled');

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let frame = 0;
  let surface = 'var(--base)';
  let reveal;

  function positionLayer() {
    const box = shell.getBoundingClientRect();
    for (const property of ['left', 'top', 'width', 'height']) {
      layer.style.setProperty(`--frame-${property}`, `${box[property]}px`);
    }
  }

  function schedulePosition() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      positionLayer();
    });
  }

  function cancelReveal() {
    if (!reveal) return;
    reveal.animation.cancel();
    reveal.wash.remove();
    reveal = undefined;
  }

  function settle(colour) {
    surface = colour;
    document.documentElement.style.setProperty('--club-surface', surface);
  }

  positionLayer();
  new ResizeObserver(schedulePosition).observe(shell);
  window.addEventListener('resize', schedulePosition);
  window.addEventListener('scroll', schedulePosition, { passive: true });

  return {
    set(club, animate = false) {
      const colour = club ? `color-mix(in srgb, ${club.color} 26%, var(--base))` : 'var(--base)';
      if (animate && reveal?.colour === colour) return;
      cancelReveal();
      if (colour === surface) return;

      positionLayer();
      const { left, top, width, height } = layer.getBoundingClientRect();
      if (!animate || reducedMotion.matches || !width || !height) {
        settle(colour);
        return;
      }

      const source = carousel.getBoundingClientRect();
      const x = Math.min(width, Math.max(0, source.left + source.width / 2 - left));
      const y = Math.min(height, Math.max(0, source.top + source.height / 2 - top));
      const radius = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
      const wash = document.createElement('div');
      wash.className = 'club-theme-wash';
      wash.style.setProperty('--club-reveal', colour);
      layer.append(wash);

      const animation = wash.animate([
        { clipPath: `circle(0px at ${x}px ${y}px)` },
        { clipPath: `circle(${radius + 1}px at ${x}px ${y}px)` },
      ], { duration: REVEAL_MS, easing: 'cubic-bezier(0.24, 0.72, 0.33, 1)', fill: 'forwards' });
      reveal = { animation, wash, colour };
      animation.onfinish = () => {
        if (reveal?.animation !== animation) return;
        settle(colour);
        cancelReveal();
      };
    },
  };
}
