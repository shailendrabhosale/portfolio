import { pulseFrom } from './pulse';

/** Blocks that rise into place on first view. Anything already on screen is left alone. */
const TARGETS = [
  '.section-title', '.section .lede', '.feat', '.card', '.roles > li',
  '.groups > div', '.principles > li', '#contact .links > li',
].join(',');

export function reveal(root: ParentNode, signal: AbortSignal): void {
  const waiting = [...root.querySelectorAll<HTMLElement>(TARGETS)]
    .filter((el) => el.getBoundingClientRect().top > innerHeight);

  const io = new IntersectionObserver((entries) => {
    let order = 0;
    for (const { isIntersecting, target, boundingClientRect } of entries) {
      const el = target as HTMLElement;
      // Jumped past (anchor link, End key): show at once, no late animation behind the reader.
      const passed = boundingClientRect.bottom < 0;
      if (!isIntersecting && !passed) continue;
      io.unobserve(el);
      if (!passed) {
        el.style.transitionDelay = `${Math.min(order++, 5) * 70}ms`;
        if (el.matches('.section-title')) pulseFrom(el, 0.8);
      }
      el.classList.replace('m-wait', 'm-in');
    }
    // The tall top margin counts everything above the screen as reached. Without it, a block jumped past
    // between two frames is never reported and stays hidden.
  }, { rootMargin: '1000000px 0px -8% 0px' });

  for (const el of waiting) {
    el.classList.add('m-wait');
    io.observe(el);
  }

  const tidy = (e: TransitionEvent) => {
    const el = e.target as HTMLElement;
    if (e.propertyName !== 'opacity' || !el.classList.contains('m-in')) return;
    el.classList.remove('m-in');
    el.style.removeProperty('transition-delay');
  };
  document.addEventListener('transitionend', tidy, { signal });

  signal.addEventListener('abort', () => {
    io.disconnect();
    for (const el of waiting) {
      el.classList.remove('m-wait', 'm-in');
      el.style.removeProperty('transition-delay');
    }
  }, { once: true });
}
