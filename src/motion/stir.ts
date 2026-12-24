import { pulseFrom } from './pulse';

/** Small signs of life: every second or so, one little square somewhere on screen takes its turn. */
const EVERY = 1100;
const TURN = 1000;
const EASE = 'cubic-bezier(0.6, 0, 0.1, 1)';
const KINDS = ['.pm', '.ticks > li', '.badge', '.kernel[data-play="view"]', '.brand .kernel'];

const any = <T>(list: readonly T[]): T | undefined => list[Math.floor(Math.random() * list.length)];

export function stir(root: ParentNode, signal: AbortSignal): void {
  const seen = new Set<Element>();
  let before: Element | undefined;
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) seen.add(e.target); else seen.delete(e.target);
  });
  for (const el of root.querySelectorAll(KINDS.join(','))) io.observe(el);

  const turn = (el: Element) => {
    const options = { duration: TURN, easing: EASE };
    if (el.matches('.kernel')) { // S to B and back; kernel.css has the movement
      if ((el as HTMLElement).dataset['state'] !== 'done') return;
      el.classList.add('k-turn');
      setTimeout(() => el.classList.remove('k-turn'), TURN);
    } else if (el.matches('.pm')) { // one tile of a project's mark spins, hot at first
      const tile = any([...el.children])?.firstElementChild;
      tile?.animate([{ transform: 'rotate(0deg)', fill: 'var(--hot)' }, { transform: 'rotate(360deg)' }], options);
      pulseFrom(el, 0.3);
    } else if (el.matches('.badge')) {
      el.firstElementChild?.animate([{ transform: 'none' }, { transform: 'scale(1.7) rotate(90deg)', offset: 0.5 }, { transform: 'rotate(180deg)' }], options);
    } else { // the small square in front of a list item
      el.animate([{ transform: 'none' }, { transform: 'scale(0.4) rotate(90deg)', background: 'var(--spark)', offset: 0.5 }, { transform: 'rotate(180deg)' }], { ...options, pseudoElement: '::before' });
    }
  };
  const timer = setInterval(() => {
    if (document.hidden) return;
    // By kind first, so ten list items don't crowd out the one logo.
    const free = [...seen].filter((el) => el !== before && !el.closest('.m-wait'));
    before = any(any(KINDS.map((k) => free.filter((el) => el.matches(k))).filter((k) => k.length)) ?? []);
    if (before) turn(before);
  }, EVERY);

  signal.addEventListener('abort', () => {
    clearInterval(timer);
    io.disconnect();
    for (const el of root.querySelectorAll('.k-turn')) el.classList.remove('k-turn');
  }, { once: true });
}
