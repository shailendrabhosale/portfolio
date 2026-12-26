import { MessageStore, plan, type Step } from './flow-model';
import { pulseFrom } from './pulse';

const MOVE_MS = 360;
const HOLD_MS = 300;
const SVG = 'http://www.w3.org/2000/svg';

const wait = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    const done = () => { clearTimeout(t); resolve(); };
    const t = setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
  });

/** The "send a message" simulation. With motion off it shows the same result without travel. */
export function flow(root: ParentNode, animated: () => boolean, signal: AbortSignal): void {
  for (const box of root.querySelectorAll<HTMLElement>('[data-flow]')) {
    const drawings = [...box.querySelectorAll('svg')];
    /** The drawing on screen: phones have a stacked one, and a phone can be turned while a message travels. */
    const shown = () => drawings.find((d) => d.getClientRects().length) ?? drawings[0]!;
    const log = box.querySelector<HTMLElement>('[data-flow-log]');
    const buttons = [...box.querySelectorAll<HTMLButtonElement>('[data-flow-send]')];
    const stat = (name: string) => box.querySelector<HTMLElement>(`[data-flow-stat="${name}"]`);
    const attemptsEl = stat('attempts');
    const rowsEl = stat('rows');
    if (!drawings.length || !log || !attemptsEl || !rowsEl || !buttons.length) continue;

    const messages = new MessageStore();
    let attempts = 0;
    let sent = 0;
    let busy = false;

    const move = (step: Extract<Step, { type: 'move' }>): Promise<void> => {
      const svg = shown(), path = svg.querySelector<SVGGeometryElement>(`[data-edge="${step.edge}"]`);
      if (!path || !animated()) return Promise.resolve();
      const dot = document.createElementNS(SVG, 'circle');
      dot.setAttribute('r', '6');
      dot.setAttribute('class', step.back ? 'packet reply' : 'packet');
      svg.append(dot);
      const length = path.getTotalLength();
      const reach = step.lost ? 0.55 : 1;
      return new Promise((resolve) => {
        const t0 = performance.now();
        const frame = (now: number) => {
          const seen = svg.getClientRects().length > 0; // not once the phone is turned, and Safari throws on a line it doesn't draw
          const t = Math.min(1, Math.max(0, (now - t0) / (MOVE_MS * reach)));
          const eased = t < 0.5 ? 2 * t * t : 1 - (1 - t) * (1 - t) * 2;
          const along = eased * reach;
          if (seen) {
            const p = path.getPointAtLength(length * (step.back ? 1 - along : along));
            dot.setAttribute('cx', p.x.toFixed(1));
            dot.setAttribute('cy', p.y.toFixed(1));
          }
          if (t < 1 && seen && !signal.aborted && animated()) return void requestAnimationFrame(frame);
          if (step.lost && seen && animated()) {
            dot.classList.add('lost');
            pulseFrom(dot, 0.7);
            setTimeout(() => dot.remove(), 450);
          } else dot.remove();
          resolve();
        };
        requestAnimationFrame(frame);
      });
    };

    const run = async (loseReply: boolean) => {
      if (busy) return;
      busy = true;
      buttons.forEach((b) => b.setAttribute('aria-disabled', 'true'));
      const steps = plan(messages, `m-${++sent}`, loseReply);
      log.replaceChildren();
      for (const step of steps) {
        if (signal.aborted) break;
        if (step.type === 'move') await move(step);
        else if (step.type === 'attempt') attemptsEl.textContent = String(++attempts);
        else if (step.type === 'stored') rowsEl.textContent = String(messages.rows);
        else {
          const line = document.createElement('p');
          line.textContent = step.say;
          log.append(line);
          if (!animated()) continue;
          const node = shown().querySelector(`[data-node="${step.node}"]`);
          if (node) {
            node.classList.add('hit');
            pulseFrom(node, 0.6);
            await wait(HOLD_MS, signal);
            node.classList.remove('hit');
          }
        }
      }
      buttons.forEach((b) => b.removeAttribute('aria-disabled'));
      busy = false;
    };

    for (const b of buttons) {
      b.addEventListener('click', () => void run(b.dataset['flowSend'] === 'lossy'), { signal });
    }
  }
}
