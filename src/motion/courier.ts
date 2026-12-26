import { Way, type Spot } from './courier-model';

/** The message that leads down the page: one hot square with a short trail of light. It follows the reader's scroll,
 *  stops at each command and lands in the big logo. It works only while it moves. */
const TRAIL = 260;    // pixels, at full speed
const PIECES = 18;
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

  const measure = () => {
    const e = spot(letter), text = spot(signs[0]!.closest<HTMLElement>('.wrap')!);
    const stops = signs.map((el) => {
      const title = spot(el.parentElement!.nextElementSibling as HTMLElement);
      return { ...middle(el), leave: title.y + title.h + 24 };
    });
    way = new Way({ x: e.x + e.w / 2, y: e.y + e.h - 8 }, e.y + e.h + 10, Math.max(8, text.x - 28), stops, middle(core));
    s = Math.min(s, way.length);
  };
  const goal = (): number => {
    const most = document.documentElement.scrollHeight - innerHeight, part = most > 0 ? Math.min(1, scrollY / most) : 0;
    const to = scrollY > 8 ? way.goal(scrollY + innerHeight * (LINE + 0.4 * part ** 4), part > 0.995) : 0;
    return sent ? Math.max(to, way.out, Math.min(way.docks[0]!, way.goal(scrollY + innerHeight - 14))) : to;
  };

  const box = (el: HTMLElement, x: number, y: number, w: number, h: number, light: number) => {
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${w.toFixed(1)}, ${h.toFixed(1)})`;
    el.style.opacity = light.toFixed(3);
  };
  const paint = () => {
    const at = way.place(s), size = 12;
    head.style.transform = `translate(${(at.x - size / 2).toFixed(1)}px, ${(at.y - size / 2).toFixed(1)}px)`;
    head.style.opacity = s < 6 || s > way.length - 1 ? '0' : '1'; // still in the letter, or part of the logo
    // Straight pieces from the head backwards, cut at every corner
    const step = Math.max(8, trail / 12), sign = back ? 1 : -1;
    let from = s, left = trail;
    for (const el of pieces) {
      const corner = back ? way.at.find((v) => v > from + 0.01) : way.at.findLast((v) => v < from - 0.01);
      const to = corner === undefined ? from : from + sign * Math.min(step, left, Math.abs(corner - from));
      if (left < 1 || to === from) { el.style.opacity = '0'; continue; }
      const a = way.place(from), b = way.place(to);
      box(el, Math.min(a.x, b.x) - 1, Math.min(a.y, b.y) - 1, Math.abs(a.x - b.x) + 2, Math.abs(a.y - b.y) + 2, 0.75 * (left / trail));
      left -= Math.abs(to - from);
      from = to;
    }
  };
  /** The square it stands on takes the message. */
  const call = () => {
    const i = s > way.length - 1 ? signs.length : way.docks.findIndex((d) => Math.abs(d - s) < 1);
    if (i === called) return;
    called = i;
    (i === signs.length ? core : signs[i])?.animate([{ transform: 'none' }, { transform: 'scale(1.5)', offset: 0.3 }, { transform: 'none' }], { duration: 460, easing: 'ease-in-out' });
  };
  const frame = (now: number) => {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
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
  const ro = new ResizeObserver(() => { measure(); wake(); });
  ro.observe(document.body);
  addEventListener('scroll', wake, { signal, passive: true });
  signal.addEventListener('abort', () => { cancelAnimationFrame(raf); ro.disconnect(); layer.remove(); }, { once: true });
  return () => { sent = true; wake(); };
}
