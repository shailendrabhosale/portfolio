import { GridSim, STRIDE } from './grid-sim';
import { onPulse } from './pulse';
import { onModeChange } from './mode';
import { parseHex } from './hex';
import { struggling } from './pace';

/** The light in the grid: two slow currents that bend around each other and never repeat on screen. The whole
 *  grid swells and sinks with a long breath, and never goes fully dark. Returns how far it has flowed, how bright. */
const FRAME = 33;    // ms: the current is slow, so on its own it draws at half the frame rate
const SWELL = 11;    // seconds from one high point to the next
export const current = (seconds: number): readonly [number, number] =>
  [2 + seconds * 0.16, 0.55 + 0.25 * Math.sin((2 * Math.PI * seconds) / SWELL)];

/** Draws the dot grid on one fixed canvas behind the page. Shaders after React Bits' DotGrid (see NOTICE.md).
 *  `flow` holds how far the current has come and how bright it is. Dots in it grow, take its color and glow.
 *  Both shaders read the colors, so both need the same precision. */
const VERT = `#version 300 es
layout(location=0) in vec2 corner;
layout(location=1) in vec4 motion;
layout(location=2) in vec2 state;
uniform vec2 res; uniform vec2 flow; uniform vec3 active_; uniform vec3 hot; uniform vec3 cool;
out vec2 local; out float len; out float radius; out float energy; out float aura; out vec3 glow;
float ribbon(vec2 p, float t, float turn){
  vec2 warp = vec2(sin(p.y * 1.9 + t * 0.9) + 0.5 * sin(p.x * 1.1 - t * 0.6), cos(p.x * 1.5 - t * 0.7) + 0.5 * cos(p.y * 2.3 + t * 0.5));
  float v = sin(p.x * 1.5 * turn + p.y * 2.6 + 1.25 * warp.x + 0.6 * warp.y + t);
  return pow(1.0 - abs(v), 2.6);
}
void main(){
  energy = state.x;
  radius = 1.5 * state.y * (1.0 + 0.9 * energy);
  float speed = length(motion.zw);
  vec2 dir = speed > 0.001 ? motion.zw / speed : vec2(1.0, 0.0);
  len = min(9.0, speed * 0.018);
  vec2 m = motion.xy / 520.0;
  float one = ribbon(m, flow.x, 1.0), two = ribbon(m * 0.8 + 3.7, -0.7 * flow.x, -1.0);
  aura = flow.y * clamp(one + 0.8 * two, 0.0, 1.0);
  glow = mix(mix(active_, hot, 0.5 + 0.5 * sin(m.x * 1.3 + flow.x * 0.5)), cool, two / (one + two + 0.05));
  radius *= 1.0 + 0.65 * aura;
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
  tint = mix(tint, glow, aura * 0.85);
  float around = aura * aura * 0.3 * exp(-max(d, 0.0) / 4.5) * clamp(1.0 - d / 9.5, 0.0, 1.0) * (1.0 - a);
  color = vec4(tint * a + glow * around, a + around);
}`;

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
  const uRes = uniform('res'), uBase = uniform('base'), uActive = uniform('active_'), uHot = uniform('hot'), uSquare = uniform('square'), uCool = uniform('cool'), uFlow = uniform('flow');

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

  let paper = 1;
  const light = (seconds: number) => {
    const [way, level] = current(live ? seconds : 0);
    gl.uniform2f(uFlow, way, level * paper);
  };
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
    light((now - born) / 1000);
    const moving = sim.step(dt);
    draw(moving || !still);
    still = !moving;
    if (moving && !struggling()) raf = requestAnimationFrame(frame);
    else nap = setTimeout(wake, struggling() ? 10 * FRAME : FRAME);
  };
  /** While the dots are at rest only the light moves: the same dots, a new time. A hidden tab draws nothing. */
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
    // On paper the same light reads as ink, so it gets less of it.
    paper = parseHex(css.getPropertyValue('--bg'))[1] > 0.5 ? 0.6 : 1;
    light((performance.now() - born) / 1000);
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

  document.body.prepend(canvas);
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  onModeChange(paint, signal);
  canvas.addEventListener('webglcontextlost', () => { lost = true; canvas.remove(); }, { signal });

  signal.addEventListener('abort', () => {
    cancelAnimationFrame(raf);
    clearTimeout(nap);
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
