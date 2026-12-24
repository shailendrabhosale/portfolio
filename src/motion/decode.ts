/**
 * The name decodes from random glyphs on hover, after React Bits' DecryptedText (see NOTICE.md).
 * Not on load: that moment belongs to the logo, and the name should be readable at once. Each glyph
 * keeps its measured width, so nothing reflows; screen readers get the real name throughout.
 */
const POOL = 'abcdefghijklmnopqrstuvwxyz0123456789{}<>/=+*#';

export function frameText(chars: readonly string[], revealed: number, random: () => number): string[] {
  return chars.map((c, i) => (i < revealed || c === ' ' ? c : (POOL[Math.floor(random() * POOL.length)] ?? c)));
}

export function decode(el: HTMLElement, signal: AbortSignal): void {
  const text = el.textContent?.trim() ?? '';
  if (!text) return;
  const chars = Array.from(text);
  let running = false;
  let timer: ReturnType<typeof setInterval> | undefined;

  const restore = () => {
    clearInterval(timer);
    if (!running) return;
    el.textContent = text;
    el.removeAttribute('aria-label');
    running = false;
  };

  const play = () => {
    if (running || signal.aborted) return;
    running = true;
    const range = document.createRange();
    const node = el.firstChild;
    if (!node || node.nodeType !== Node.TEXT_NODE) { running = false; return; }
    const raw = node.textContent ?? '';
    const offset = raw.indexOf(text);
    const widths = Array.from(text, (_, i) => {
      range.setStart(node, offset + i);
      range.setEnd(node, offset + i + 1);
      return range.getBoundingClientRect().width;
    });
    el.setAttribute('aria-label', text);
    const view = document.createElement('span');
    view.setAttribute('aria-hidden', 'true');
    const cells: HTMLElement[] = [];
    let word = document.createElement('span');
    word.className = 'decode-word';
    chars.forEach((c, i) => {
      if (c === ' ') {
        view.append(word, ' ');
        word = document.createElement('span');
        word.className = 'decode-word';
        cells.push(document.createElement('span'));
        return;
      }
      const cell = document.createElement('span');
      cell.className = 'decode-cell';
      cell.style.width = `${widths[i] ?? 0}px`;
      cell.textContent = c;
      word.append(cell);
      cells.push(cell);
    });
    view.append(word);
    el.replaceChildren(view);

    const step = 45;
    const lead = 5;
    let tick = 0;
    timer = setInterval(() => {
      const revealed = ++tick - lead;
      if (revealed > chars.length) return restore();
      frameText(chars, revealed, Math.random).forEach((g, i) => {
        const cell = cells[i];
        if (!cell || chars[i] === ' ') return;
        cell.textContent = g;
        cell.classList.toggle('scrambled', i >= revealed);
      });
    }, step);
  };

  signal.addEventListener('abort', restore, { once: true });
  if (matchMedia('(hover: hover)').matches) el.addEventListener('pointerenter', play, { signal });
}
