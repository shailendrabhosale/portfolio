/** Pointer light on cards and magnetic buttons, after React Bits' SpotlightCard and Magnet (see NOTICE.md). */
const REACH = 70;
const PULL = 0.28;
const MOST = 4;   // pixels a button moves; the gap to the next one is 11

export function pointerEffects(root: ParentNode, signal: AbortSignal): void {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;

  const cards = [...root.querySelectorAll<HTMLElement>('[data-spot]')];
  const magnets = [...root.querySelectorAll<HTMLElement>('[data-magnet]')]
    .map((el) => ({ el, x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0 }));
  let raf = 0;
  let last = 0;
  let px = -1e4;
  let py = -1e4;
  let dirty = false;

  const wake = () => {
    if (raf || signal.aborted) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };

  const aim = () => {
    dirty = false;
    // All reads first, then writes, so one move causes at most one layout.
    const boxes = cards.map((c) => c.getBoundingClientRect());
    const pulls = magnets.map((m) => m.el.getBoundingClientRect());
    cards.forEach((c, i) => {
      const r = boxes[i];
      if (!r) return;
      const near = px > r.left - REACH && px < r.right + REACH && py > r.top - REACH && py < r.bottom + REACH;
      if (near) {
        c.style.setProperty('--mx', `${(px - r.left).toFixed(0)}px`);
        c.style.setProperty('--my', `${(py - r.top).toFixed(0)}px`);
      }
      c.classList.toggle('m-lit', near);
    });
    magnets.forEach((m, i) => {
      const r = pulls[i];
      if (!r) return;
      const dx = px - (r.left - m.x + r.width / 2);
      const dy = py - (r.top - m.y + r.height / 2);
      // Only the button under the pointer answers, and it comes to rest on whole pixels, so its label stays sharp.
      const over = Math.abs(dx) <= r.width / 2 && Math.abs(dy) <= r.height / 2;
      const pull = (d: number) => (over ? Math.round(Math.max(-MOST, Math.min(MOST, d * PULL)) * devicePixelRatio) / devicePixelRatio : 0);
      m.tx = pull(dx);
      m.ty = pull(dy);
    });
  };

  const frame = (now: number) => {
    raf = 0;
    if (signal.aborted) return;
    if (dirty) aim();
    const dt = Math.min(1 / 30, Math.max(1 / 240, (now - last) / 1000));
    last = now;
    let moving = false;
    for (const m of magnets) {
      m.vx += (170 * (m.tx - m.x) - 18 * m.vx) * dt;
      m.vy += (170 * (m.ty - m.y) - 18 * m.vy) * dt;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      const rest = Math.abs(m.tx - m.x) + Math.abs(m.ty - m.y) + (Math.abs(m.vx) + Math.abs(m.vy)) / 20 < 0.1;
      if (rest) { m.x = m.tx; m.y = m.ty; m.vx = m.vy = 0; } else moving = true;
      m.el.style.transform = m.x || m.y ? `translate(${m.x.toFixed(2)}px, ${m.y.toFixed(2)}px)` : '';
    }
    if (moving || dirty) raf = requestAnimationFrame(frame);
  };

  const at = (x: number, y: number) => { px = x; py = y; dirty = true; wake(); };
  addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') at(e.clientX, e.clientY); }, { passive: true, signal });
  addEventListener('scroll', () => { dirty = true; wake(); }, { passive: true, signal });
  document.documentElement.addEventListener('pointerleave', () => at(-1e4, -1e4), { signal });

  signal.addEventListener('abort', () => {
    cancelAnimationFrame(raf);
    for (const c of cards) c.classList.remove('m-lit');
    for (const m of magnets) m.el.style.transform = '';
  }, { once: true });
}
