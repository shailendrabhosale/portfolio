import { PIECES, Way, seconds, type Piece, type Spot } from './courier-model';

/** The message that leads down the page: one hot square with a short trail of light. It follows the reader's scroll,
 *  stops at each command and lands in the big logo. It works only while it moves. */
const TRAIL = 260;    // pixels, at full speed
const LINE = 0.5;     // it stays at this height of the screen; near the end of the page it gets ahead, or it would never arrive

/** Where an element is on the page. Not its box on screen: a block that waits to rise into place is moved down. */
function spot(el: HTMLElement): { x: number; y: number; w: number; h: number } {
  let x = 0, y = 0;
  for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) { x += e.offsetLeft; y += e.offsetTop; }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}
const middle = (el: HTMLElement): Spot => { const b = spot(el); return { x: b.x + b.w / 2, y: b.y + b.h / 2 }; };

/** Returns the call that sends it off before anybody scrolls: it waits at the lower edge of the screen, in the margin. */
export function courier(signal: AbortSignal): () => void {
  const letter = document.querySelector<HTMLElement>('.na-last .na-l:last-child');
  const core = document.querySelector<HTMLElement>('#contact .k-core');
  const signs = [...document.querySelectorAll<HTMLElement>('.section .cmd i')];
  if (!letter || !core || !signs.length) return () => {};

  const layer = document.createElement('div');
  layer.className = 'courier';
  layer.setAttribute('aria-hidden', 'true');
  layer.append(...Array.from({ length: PIECES + 1 }, () => document.createElement('i')));
  document.body.append(layer);
  const [head, ...pieces] = [...layer.children] as [HTMLElement, ...HTMLElement[]];

  let way: Way;
  let s = 0;
  let trail = 0;
  let back = false;  // it goes up again
  let sent = false;
  let called = -1;   // the stop it stands on
  let raf = 0;
  let last = 0;

  /** To whole pixels of the screen, so edges are sharp and two pieces meet without a seam. The way itself lies on them
   *  too, or one stretch would be a pixel thicker than the next at 125%. */
  const snap = (v: number) => Math.round(v * devicePixelRatio + 0.001) / devicePixelRatio; // the bit more: at 150% halves go one way
  const even = (p: Spot): Spot => ({ x: snap(p.x), y: snap(p.y) });

  const measure = () => {
    const e = spot(letter), text = spot(signs[0]!.closest<HTMLElement>('.wrap')!);
    const stops = signs.map((el) => {
      const title = spot(el.parentElement!.nextElementSibling as HTMLElement);
      return { ...even(middle(el)), leave: title.y + title.h + 24 };
    });
    way = new Way(even({ x: e.x + e.w / 2, y: e.y + e.h - 8 }), snap(e.y + e.h + 10), Math.max(8, snap(text.x - 28)), stops, even(middle(core)));
    s = Math.min(s, way.length);
  };
  const goal = (): number => {
    const most = document.documentElement.scrollHeight - innerHeight, part = most > 0 ? Math.min(1, scrollY / most) : 0;
    const to = scrollY > 8 ? way.goal(scrollY + innerHeight * (LINE + 0.4 * part ** 4), part > 0.995) : 0;
    return sent ? Math.max(to, way.out, Math.min(way.docks[0]!, way.goal(scrollY + innerHeight - 14))) : to;
  };

  const box = (el: HTMLElement, { x, y, w, h, light }: Piece) => {
    const left = snap(x), top = snap(y);
    el.style.transform = `translate(${left}px, ${top}px) scale(${snap(x + w) - left}, ${snap(y + h) - top})`;
    el.style.opacity = light.toFixed(3);
  };
  const paint = () => {
    const at = way.place(s), size = 12;
    head.style.transform = `translate(${snap(at.x - size / 2)}px, ${snap(at.y - size / 2)}px)`;
    head.style.opacity = s < 6 || s > way.length - 1 ? '0' : '1'; // still in the letter, or part of the logo
    const light = way.trail(s, trail, back);
    pieces.forEach((el, i) => {
      const p = light[i];
      if (p) box(el, p);
      else el.style.opacity = '0';
    });
  };
  /** The square it stands on takes the message. */
  const call = () => {
    const i = s > way.length - 1 ? signs.length : way.docks.findIndex((d) => Math.abs(d - s) < 1);
    if (i === called) return;
    called = i;
    // The logo may still be opening out of the same square. Then it has its own movement.
    if (i === signs.length && core.closest<HTMLElement>('.kernel')?.dataset['state'] !== 'done') return;
    // The big square dips, like the one in the name: any larger and it would cover the tiles around it.
    const [el, peak] = i === signs.length ? [core, { transform: 'scale(.82)', offset: 0.35 }] : [signs[i], { transform: 'scale(1.5)', offset: 0.3 }];
    el?.animate([{ transform: 'none' }, peak, { transform: 'none' }], { duration: 460, easing: 'ease-in-out' });
  };
  const frame = (now: number) => {
    const dt = seconds(last, now);
    last = now;
    const far = goal() - s;
    const step = Math.min(Math.abs(far), Math.min(3400, Math.max(110, Math.abs(far) * 5)) * dt);
    if (step > 0.01) back = far < 0;
    s += Math.sign(far) * step;
    trail += (Math.min(TRAIL, (step / dt) * 0.22) - trail) * (1 - Math.exp(-dt * 9));
    paint();
    call();
    raf = step > 0.01 || trail > 1 ? requestAnimationFrame(frame) : 0;
    if (!raf) last = 0;
  };
  const wake = () => { if (!raf && !signal.aborted) raf = requestAnimationFrame(frame); };

  measure();
  s = goal(); // opened in the middle of the page: it is already there
  paint();
  const ro = new ResizeObserver(() => { measure(); paint(); wake(); });
  ro.observe(document.body);
  addEventListener('scroll', wake, { signal, passive: true });
  signal.addEventListener('abort', () => { cancelAnimationFrame(raf); ro.disconnect(); layer.remove(); }, { once: true });
  return () => { sent = true; wake(); };
}
