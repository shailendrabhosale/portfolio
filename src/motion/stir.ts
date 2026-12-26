/** Small signs of life: every few seconds, one little square somewhere on screen takes its turn. The name moves more
 *  often than that, because it leads. The header logo and list items only answer the pointer. */
const EVERY = 4000;
const TURN = 1000;
const EASE = 'cubic-bezier(0.6, 0, 0.1, 1)';
/** Small enough while it turns that its corners stay clear of the tiles around it. */
const SPIN = [
  { transform: 'scale(1) rotate(0deg)', fill: 'var(--hot)' }, { transform: 'scale(.62) rotate(40deg)', offset: 0.2 },
  { transform: 'scale(.62) rotate(320deg)', offset: 0.8 }, { transform: 'scale(1) rotate(360deg)' },
];
const KINDS = ['.pm', '.badge', '.kernel[data-play="view"]'];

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
      tile?.animate(SPIN, options);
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

  let on: Element | null = null; // the list item the pointer is on
  root.addEventListener('pointerover', (e) => {
    const li = (e.target as Element).closest('.ticks > li');
    if (li && li !== on) turn(li);
    on = li;
  }, { signal, passive: true });

  signal.addEventListener('abort', () => {
    clearInterval(timer);
    io.disconnect();
    for (const el of root.querySelectorAll('.k-turn')) el.classList.remove('k-turn');
  }, { once: true });
}
