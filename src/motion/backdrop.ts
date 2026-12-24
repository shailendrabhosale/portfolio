import { GridSim, STRIDE } from './grid-sim';
import { onPulse } from './pulse';
import { onModeChange } from './mode';

/** The glow around the dots comes and goes: each breath lasts LIT of a PERIOD, then the grid is dark. */
const PERIOD = 4.4;
const LIT = 3.7;
const FRAME = 33;   // ms: the glow is slow, so on its own it draws at half the frame rate
const SWELL = 2100; // ms between two ripples that start by themselves
export const breath = (seconds: number): readonly [number, number] => {
  const t = seconds % PERIOD;
  return [t < LIT ? Math.sin((Math.PI * t) / LIT) ** 2 : 0, Math.floor(seconds / PERIOD)];
};

/** Draws the dot grid on one fixed canvas behind the page. Shaders after React Bits' DotGrid (see NOTICE.md).
 *  The glow around the dots is a soft patch in one of the logo's patterns (arcs, stripes, dots), large. Each
 *  breath has its own place, pattern and pair of colors; `breath` holds how bright and which one.
 *  Both shaders read the colors, so both need the same precision. */
const VERT = `#version 300 es
layout(location=0) in vec2 corner;
layout(location=1) in vec4 motion;
layout(location=2) in vec2 state;
uniform vec2 res; uniform vec2 breath; uniform vec3 base; uniform vec3 active_; uniform vec3 hot; uniform vec3 cool;
out vec2 local; out float len; out float radius; out float energy; out float aura; out vec3 glow;
float pattern(vec2 q, float n){
  float kind = mod(n, 3.0);
  float f = 0.5 + 0.5 * cos(0.045 * (kind < 0.5 ? length(q) : dot(q, vec2(0.6, 0.8))));
  if (kind > 1.5) f = (0.5 + 0.5 * cos(q.x * 0.045)) * (0.5 + 0.5 * cos(q.y * 0.045));
  float reach = 0.34 * max(res.x, res.y);
  return smoothstep(0.2, 0.9, f) * exp(-dot(q, q) / (reach * reach));
}
vec3 shade(float n){ float k = mod(n, 3.0); return k < 0.5 ? active_ : k < 1.5 ? hot : cool; }
void main(){
  energy = state.x;
  radius = 1.5 * state.y * (1.0 + 0.9 * energy);
  float speed = length(motion.zw);
  vec2 dir = speed > 0.001 ? motion.zw / speed : vec2(1.0, 0.0);
  len = min(9.0, speed * 0.018);
  vec2 q = motion.xy - res * vec2(fract(breath.y * 0.618 + 0.7), fract(breath.y * 0.414 + 0.3));
  aura = breath.x * pattern(q, breath.y);
  glow = mix(shade(breath.y), shade(breath.y + 1.0), 0.5 + 0.5 * sin(q.x * 0.004 + q.y * 0.006));
  float pad = max(radius * (1.0 + 2.0 * energy) + 2.0, aura > 0.02 ? 11.0 : 0.0);
  local = corner * vec2(len + pad, pad);
  vec2 p = motion.xy + dir * local.x + vec2(-dir.y, dir.x) * local.y;
  vec2 clip = p / res * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;
const FRAG = `#version 300 es
precision highp float;
in vec2 local; in float len; in float radius; in float energy; in float aura; in vec3 glow;
uniform vec3 base; uniform vec3 active_; uniform vec3 hot; uniform float square;
out vec4 color;
void main(){
  vec2 q = vec2(max(abs(local.x) - len, 0.0), abs(local.y));
  float d = mix(length(q), max(q.x, q.y), square) - radius;
  float body = clamp(0.5 - d / max(fwidth(d), 0.0001), 0.0, 1.0);
  float halo = 0.25 * energy * exp(-max(d, 0.0) / max(radius * 1.3, 0.6));
  float a = (body + (1.0 - body) * halo) * step(0.01, radius);
  a *= mix(1.0, 0.75, energy);
  vec3 tint = mix(base, active_, clamp(energy * 1.6, 0.0, 1.0));
  tint = mix(tint, hot, smoothstep(0.45, 0.95, energy));
  tint = mix(tint, glow, aura * 0.8);
  float around = aura * 0.42 * exp(-max(d, 0.0) / 4.0) * clamp(1.0 - d / 9.5, 0.0, 1.0) * (1.0 - a);
  color = vec4(tint * a + glow * around, a + around);
}`;

export function parseHex(value: string): [number, number, number] {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim())?.[1];
  if (!m) return [0.5, 0.5, 0.5];
  const hex = m.length === 3 ? m.replace(/./g, '$&$&') : m;
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
}

function link(gl: WebGL2RenderingContext): WebGLProgram | null {
  const program = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

/** `live: false` paints one still frame: the look without the movement. */
export function backdrop(live: boolean, signal: AbortSignal): void {
  const canvas = document.createElement('canvas');
  canvas.className = 'backdrop';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, powerPreference: 'low-power' });
  const program = gl && link(gl);
  if (!gl || !program) return; // no WebGL2: the page keeps its plain background

  const sim = new GridSim();
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const uRes = uniform('res'), uBase = uniform('base'), uActive = uniform('active_'), uHot = uniform('hot'), uSquare = uniform('square'), uCool = uniform('cool'), uBreath = uniform('breath');

  gl.useProgram(program);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  for (const [slot, size, at] of [[1, 4, 0], [2, 2, 16]] as const) {
    gl.enableVertexAttribArray(slot);
    gl.vertexAttribPointer(slot, size, gl.FLOAT, false, STRIDE * 4, at);
    gl.vertexAttribDivisor(slot, 1);
  }

  let raf = 0;
  let last = 0;
  let nap: ReturnType<typeof setTimeout> | undefined;
  let still = false;
  let lost = false;
  const born = performance.now();

  const draw = (upload = true) => {
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (upload) gl.bufferData(gl.ARRAY_BUFFER, sim.instances, gl.DYNAMIC_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, sim.count);
  };
  const frame = (now: number) => {
    raf = 0;
    if (lost || signal.aborted) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    const t = (now - born) / 1000;
    const [level, number] = breath(t);
    gl.uniform2f(uBreath, level, number);
    const moving = sim.step(dt);
    draw(moving || !still);
    still = !moving;
    if (moving) raf = requestAnimationFrame(frame);
    else nap = setTimeout(wake, level ? FRAME : (PERIOD - (t % PERIOD)) * 1000);
  };
  /** While the dots are at rest only the glow draws, and nothing at all in the dark between two breaths. */
  const wake = () => {
    clearTimeout(nap);
    if (raf || lost || !live || document.hidden || signal.aborted) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };

  const paint = () => {
    const css = getComputedStyle(document.documentElement);
    gl.uniform3fv(uBase, parseHex(css.getPropertyValue('--dot')));
    gl.uniform3fv(uActive, parseHex(css.getPropertyValue('--hot')));
    gl.uniform3fv(uHot, parseHex(css.getPropertyValue('--spark')));
    gl.uniform3fv(uCool, parseHex(css.getPropertyValue('--ok')));
    gl.uniform1f(uSquare, Number(css.getPropertyValue('--dot-shape')) || 0);
    draw();
  };
  const resize = () => {
    if (lost) return;
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(uRes, w, h);
    sim.resize(w, h);
    paint();
    wake();
  };

  // Ripples that start by themselves, so the grid never looks asleep.
  const swell = live ? setInterval(() => {
    if (document.hidden) return;
    sim.shock(Math.random() * canvas.clientWidth, Math.random() * canvas.clientHeight, 0.5 + 0.4 * Math.random());
    wake();
  }, SWELL) : undefined;

  document.body.prepend(canvas);
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  onModeChange(paint, signal);
  canvas.addEventListener('webglcontextlost', () => { lost = true; canvas.remove(); }, { signal });

  signal.addEventListener('abort', () => {
    cancelAnimationFrame(raf);
    clearTimeout(nap);
    clearInterval(swell);
    observer.disconnect();
    canvas.remove();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }, { once: true });

  if (!live) return;

  let stamp = 0;
  const p = sim.pointer;
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return; // a finger scrolls; the scroll gust covers it
    if (p.inside && stamp) {
      const dt = Math.max(4, e.timeStamp - stamp) / 1000;
      p.vx += ((e.clientX - p.x) / dt - p.vx) * 0.6;
      p.vy += ((e.clientY - p.y) / dt - p.vy) * 0.6;
    }
    p.x = e.clientX;
    p.y = e.clientY;
    p.inside = true;
    stamp = e.timeStamp;
    wake();
  }, { passive: true, signal });
  document.documentElement.addEventListener('pointerleave', () => { p.inside = false; stamp = 0; wake(); }, { signal });
  addEventListener('click', (e) => {
    if (!e.detail) return; // keyboard activation has no position
    sim.shock(e.clientX, e.clientY, 1);
    wake();
  }, { signal });

  let top = scrollY;
  let time = performance.now();
  addEventListener('scroll', () => {
    const now = performance.now();
    const dt = Math.max(8, now - time) / 1000;
    if (dt < 0.2) sim.wind += ((scrollY - top) / dt - sim.wind) * 0.4;
    top = scrollY;
    time = now;
    wake();
  }, { passive: true, signal });
  onPulse(({ x, y, power, wave }) => {
    if (wave) sim.wave(x, y);
    sim.shock(x, y, power);
    wake();
  }, signal);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { cancelAnimationFrame(raf); clearTimeout(nap); raf = 0; } else wake();
  }, { signal });
}
