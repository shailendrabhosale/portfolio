import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { MODES, oneAtATime, resolveMode } from '../src/motion/mode';
import { resolveMotion } from '../src/motion/preference';
import { bezier } from '../src/motion/glide';
import { projects } from '../src/data/projects';
import { TILES, flat, lanes, projectMark } from '../src/logo/tiles';

const css = readFileSync('src/styles/modes.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const block = (selector: RegExp): Map<string, string> => {
  const body = new RegExp(`${selector.source}\\s*\\{([^}]*)\\}`).exec(css)?.[1];
  if (!body) throw new Error(`no block for ${selector}`);
  return new Map([...body.matchAll(/(--[\w-]+|color-scheme):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
};
const modes = Object.fromEntries(MODES.map((m) => [m, block(new RegExp(`\\[data-mode='${m}'\\]`))]));

const luminance = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

describe.each(MODES)('%s mode', (name) => {
  const mode = modes[name]!;
  const get = (token: string) => mode.get(token) ?? '';

  it('defines every token, colors as 6-digit hex', () => {
    expect([...mode.keys()].sort()).toEqual([...modes['light']!.keys()].sort());
    const colors = [...mode].filter(([k]) => !/scheme|shape|radius|font/.test(k));
    for (const [k, v] of colors) expect(v, k).toMatch(/^#[0-9a-f]{6}$/);
  });
  it('keeps text readable', () => {
    for (const on of ['--bg', '--surface', '--surface-2']) {
      for (const text of ['--ink', '--ink-2', '--ink-3', '--accent']) {
        expect(contrast(get(text), get(on)), `${text} on ${on}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(contrast(get('--hot-ink'), get('--hot')), 'button label').toBeGreaterThanOrEqual(4.5);
    for (const text of ['--ink', '--ink-3']) expect(contrast(get(text), get('--accent-soft')), `${text} in the diagram`).toBeGreaterThanOrEqual(4.5);
  });
  it('keeps the loud color visible as a shape', () => {
    expect(contrast(get('--hot'), get('--bg'))).toBeGreaterThanOrEqual(2.9);
    expect(contrast(get('--ok'), get('--surface'))).toBeGreaterThanOrEqual(3);
  });
});

describe('mode choice', () => {
  it('is dark on a first visit, whatever the system says, also without JavaScript', () => {
    for (const dark of [true, false]) expect(firstPaint({ dark })['data-mode']).toBe('dark');
    expect(css).toMatch(/:root:not\(\[data-mode\]\),\s*\[data-mode='dark'\]\s*\{/);
  });
  type Env = { mode?: string | null; motion?: string | null; seen?: string | null; dark?: boolean; reduced?: boolean; blocked?: boolean };
  const firstPaint = (env: Env): Record<string, string> => {
    const attrs: Record<string, string> = {};
    const area = (items: Record<string, string | null | undefined>) => ({
      getItem: (k: string) => { if (env.blocked) throw new Error('blocked'); return items[k] ?? null; },
    });
    const window = { localStorage: area({ mode: env.mode, motion: env.motion }), sessionStorage: area({ 'intro-seen': env.seen }) };
    runInNewContext(readFileSync('src/motion/first-paint.js', 'utf8'), {
      window,
      matchMedia: (q: string) => ({ matches: q.includes('dark') ? env.dark === true : env.reduced === true }),
      document: { documentElement: { setAttribute: (k: string, v: string) => { attrs[k] = v; } } },
    });
    return attrs;
  };
  it('picks the same mode before first paint as after', () => {
    for (const mode of [null, '', 'junk', ...MODES]) {
      for (const dark of [true, false]) expect(firstPaint({ mode, dark })['data-mode'], `${mode}/${dark}`).toBe(resolveMode(mode));
    }
  });
  it('plays the logo intro once per visit, and only with motion on', () => {
    for (const motion of [null, 'junk', 'on', 'off']) {
      for (const reduced of [true, false]) {
        expect('data-intro' in firstPaint({ motion, reduced })).toBe(resolveMotion(motion, reduced) === 'on');
        expect('data-intro' in firstPaint({ motion, reduced, seen: '1' })).toBe(false);
      }
    }
  });
  it('survives blocked storage', () => {
    expect(firstPaint({ blocked: true })['data-mode']).toBe('dark');
  });
});

describe('logo', () => {
  it('draws every tile, with a lane for each stripe or dot row', () => {
    for (const id of TILES) {
      expect(flat(id)).toMatch(/^M[^N]+Z$/);
      expect(lanes(id).length).toBe(id === '21' ? 5 : 6);
      for (const l of lanes(id)) expect(l.d).not.toMatch(/NaN|undefined/);
    }
  });
  it('gives each project a stable mark of its own with one hot tile', () => {
    const marks = projects.map((p) => projectMark(p.slug));
    for (const m of marks) expect(m.filter((c) => c.hot)).toHaveLength(1);
    expect(new Set(marks.map((m) => JSON.stringify(m))).size).toBe(projects.length);
    expect(projectMark('chatconnect')).toEqual(marks[0]);
  });
  it('eases from 0 to 1 without going back', () => {
    const ease = bezier([0.45, 0, 0.22, 1]);
    const v = Array.from({ length: 51 }, (_, i) => ease(i / 50));
    expect(v[0]).toBeCloseTo(0, 3);
    expect(v[50]).toBeCloseTo(1, 3);
    for (let i = 1; i < v.length; i++) expect(v[i]!).toBeGreaterThanOrEqual(v[i - 1]!);
  });
});

describe('oneAtATime', () => {
  const setup = () => {
    let begin = (): void => {};
    let finish = (): void => {};
    const start = vi.fn((update: () => void) => {
      begin = update;
      return { finished: new Promise<void>((done) => { finish = done; }) };
    });
    const seen: string[] = [];
    const run = oneAtATime(start);
    return { start, seen, set: (m: string, animated = true) => run(() => seen.push(m), animated), begin: () => begin(), finish: () => finish() };
  };

  it('never starts a second transition while one runs, and ends on the newest change', async () => {
    const t = setup();
    expect(t.set('light')).not.toBeNull();
    t.set('dark');
    t.set('neon');
    expect(t.seen).toEqual([]);
    t.begin();
    expect(t.seen).toEqual(['neon']);
    t.set('terminal');
    expect(t.seen).toEqual(['neon', 'terminal']);
    expect(t.start).toHaveBeenCalledTimes(1);
    t.finish();
    await Promise.resolve();
    expect(t.set('light')).not.toBeNull();
    expect(t.start).toHaveBeenCalledTimes(2);
  });

  it('applies the newest change by itself when the browser is too slow to begin', () => {
    vi.useFakeTimers();
    const t = setup();
    t.set('dark');
    t.set('neon');
    vi.advanceTimersByTime(299);
    expect(t.seen).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(t.seen).toEqual(['neon']);
    t.set('light');
    expect(t.seen, 'and from then on at once').toEqual(['neon', 'light']);
    t.begin();
    expect(t.seen.at(-1)).toBe('light');
    vi.useRealTimers();
  });

  it('a change without animation applies at once, and joins a transition that is about to begin', () => {
    const t = setup();
    t.set('dark', false);
    expect(t.seen).toEqual(['dark']);
    t.set('light');
    t.set('neon', false);
    t.begin();
    expect(t.seen).toEqual(['dark', 'neon']);
  });
});
