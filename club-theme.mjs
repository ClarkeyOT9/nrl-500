const REVEAL_MS = 680;

function visibleBounds(shell) {
  const box = shell.getBoundingClientRect();
  const visual = window.visualViewport;
  const viewLeft = visual?.offsetLeft ?? 0;
  const viewTop = visual?.offsetTop ?? 0;
  const viewWidth = visual?.width ?? document.documentElement.clientWidth;
  const viewHeight = visual?.height ?? document.documentElement.clientHeight;
  const left = Math.max(box.left, viewLeft);
  const top = Math.max(box.top, viewTop);
  const width = Math.max(0, Math.min(box.right, viewLeft + viewWidth) - left);
  const height = Math.max(0, Math.min(box.bottom, viewTop + viewHeight) - top);
  return { left, top, width, height };
}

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
    const bounds = visibleBounds(shell);
    for (const [property, value] of Object.entries(bounds)) layer.style[property] = `${value}px`;
    return bounds;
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
    layer.style.setProperty('--club-surface', surface);
  }

  positionLayer();
  new ResizeObserver(schedulePosition).observe(shell);
  window.addEventListener('resize', schedulePosition);
  window.addEventListener('scroll', schedulePosition, { passive: true });
  window.visualViewport?.addEventListener('resize', schedulePosition);
  window.visualViewport?.addEventListener('scroll', schedulePosition);

  return {
    set(club, animate = false) {
      const colour = club ? `color-mix(in srgb, ${club.color} 26%, var(--base))` : 'var(--base)';
      if (animate && reveal?.colour === colour) return;
      cancelReveal();
      if (colour === surface) return;

      const { left, top, width, height } = positionLayer();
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
