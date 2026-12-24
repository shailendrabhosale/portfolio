import { GridSim, STRIDE } from './grid-sim';
import { onPulse } from './pulse';
import { onModeChange } from './mode';

/** Draws the dot grid on one fixed canvas behind the page. Shaders after React Bits' DotGrid (see NOTICE.md). */
const VERT = `#version 300 es
layout(location=0) in vec2 corner;
layout(location=1) in vec4 motion;
layout(location=2) in vec2 state;
uniform vec2 res;
out vec2 local; out float len; out float radius; out float energy;
void main(){
  energy = state.x;
  radius = 1.5 * state.y * (1.0 + 0.9 * energy);
  float speed = length(motion.zw);
  vec2 dir = speed > 0.001 ? motion.zw / speed : vec2(1.0, 0.0);
  len = min(9.0, speed * 0.018);
  float pad = radius * (1.0 + 2.0 * energy) + 2.0;
  local = corner * vec2(len + pad, pad);
  vec2 p = motion.xy + dir * local.x + vec2(-dir.y, dir.x) * local.y;
  vec2 clip = p / res * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;
const FRAG = `#version 300 es
precision mediump float;
in vec2 local; in float len; in float radius; in float energy;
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
  color = vec4(tint * a, a);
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
  const uRes = uniform('res'), uBase = uniform('base'), uActive = uniform('active_'), uHot = uniform('hot'), uSquare = uniform('square');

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
  let lost = false;

  const draw = () => {
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bufferData(gl.ARRAY_BUFFER, sim.instances, gl.DYNAMIC_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, sim.count);
  };
  const frame = (now: number) => {
    raf = 0;
    if (lost || signal.aborted) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    const moving = sim.step(dt);
    draw();
    if (moving) raf = requestAnimationFrame(frame);
  };
  /** Sleeps when settled: an idle page costs no CPU, GPU or battery. */
  const wake = () => {
    if (raf || lost || !live || document.hidden || signal.aborted) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };

  const paint = () => {
    const css = getComputedStyle(document.documentElement);
    gl.uniform3fv(uBase, parseHex(css.getPropertyValue('--dot')));
    gl.uniform3fv(uActive, parseHex(css.getPropertyValue('--hot')));
    gl.uniform3fv(uHot, parseHex(css.getPropertyValue('--spark')));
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
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else wake();
  }, { signal });
}
