import { inspector } from './inspect.js';
const $ = (id) => document.getElementById(id);
// Each Blood draw record consists of three vec4 attributes.
const FLOATS_PER_INSTANCE = 12;
const STRIDE = FLOATS_PER_INSTANCE * Float32Array.BYTES_PER_ELEMENT;
const MAX_INSTANCES = 8192;

async function asset(file) {
  const response = await fetch(file);
  if (!response.ok) throw Error(`Failed to load ${file} (HTTP ${response.status})`);
  return response;
}

async function launch() {
  const canvas = document.querySelector('canvas');
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false });
  if (!gl) throw Error('Sandfall needs WebGL 2. Enable hardware acceleration and reload this page.');
  async function shader(type, file) {
    const src = await (await asset(file)).text();
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    return s;
  }
  const program = gl.createProgram();
  const [vertex, fragment, wasm] = await Promise.all([
    shader(gl.VERTEX_SHADER, 'machine.vert'),
    shader(gl.FRAGMENT_SHADER, 'metal.frag'),
    asset('sandfall.wasm')
      .then((r) => r.arrayBuffer())
      .then((b) => WebAssembly.instantiate(b)),
  ]);
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  for (let i = 0; i < 3; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, STRIDE, i * 16);
    gl.vertexAttribDivisor(i, 1);
  }
  const e = wasm.instance.exports;
  e.__wasm_call_ctors?.();
  const capacity = MAX_INSTANCES * FLOATS_PER_INSTANCE;
  const ptr = e.blood_alloc(MAX_INSTANCES * STRIDE, 16) >>> 0;
  let data, previous;
  const handle = e.sf_start();
  if (!handle || !ptr) throw Error('The machine could not start.');
  const value = (key) => e.sf_value(handle, key);
  function sync() {
    const pct = Math.round(value(1) * 100);
    $('flow').value = pct;
    $('flow').style.setProperty('--pct', pct + '%');
    $('level').value = pct + '%';
    $('splitter').setAttribute('aria-pressed', !!value(5));
    $('pad').setAttribute('aria-pressed', !!value(6));
    const title = value(7) ? 'Resume' : 'Pause';
    $('pause').setAttribute('aria-label', title);
    $('pause').title = title + ' (Space)';
  }
  function send(action, x = 0, y = 0) {
    const result = e.sf_input(handle, action, x, y);
    if (action) sync();
    return result;
  }
  function pointer(event, action) {
    const box = canvas.getBoundingClientRect();
    return send(
      action,
      34 + (700 * (event.clientX - box.left)) / box.width,
      (1024 * (event.clientY - box.top)) / box.height,
    );
  }
  let active;
  canvas.onpointerdown = (ev) => {
    if (active != null || ev.button !== 0 || !pointer(ev, 1)) return;
    active = ev.pointerId;
    canvas.setPointerCapture(active);
    canvas.style.cursor = 'grabbing';
  };
  canvas.onpointermove = (ev) => {
    if (active === ev.pointerId) pointer(ev, 2);
    else if (active == null) canvas.style.cursor = pointer(ev, 0) ? 'grab' : 'default';
  };
  function release() {
    if (active == null) return;
    if (canvas.hasPointerCapture(active)) canvas.releasePointerCapture(active);
    active = null;
    canvas.style.cursor = 'default';
    send(3);
  }
  canvas.onpointerup =
    canvas.onpointercancel =
    canvas.onlostpointercapture =
      (ev) => {
        if (active === ev.pointerId) release();
      };
  window.addEventListener('blur', release);
  const audit = inspector(wasm.module, value, send, release);
  $('flow').oninput = (ev) => send(4, +ev.target.value);
  for (const [id, code] of [
    ['splitter', 5],
    ['pad', 6],
    ['pause', 7],
    ['reset', 8],
  ]) {
    $(id).onclick = () => {
      release();
      send(code);
      if (code === 8) audit.clearTest();
      audit.update();
    };
  }
  $('help').onclick = () => $('instructions').showModal();
  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.onclick = (ev) => {
      if (ev.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (ev.clientX < r.left || ev.clientY < r.top || ev.clientX > r.right || ev.clientY > r.bottom)
        dialog.close();
    };
  }
  const keys = {
    q: [1, -1],
    w: [1, 1],
    a: [2, -1],
    s: [2, 1],
    z: [4, -1],
    x: [4, 1],
    ArrowLeft: [3, -1],
    ArrowRight: [3, 1],
  };
  window.addEventListener('keydown', (ev) => {
    if (document.querySelector('dialog[open]') || ev.altKey || ev.metaKey || ev.ctrlKey) return;
    if (ev.target.matches('input') && ev.key.startsWith('Arrow')) return;
    if (ev.code === 'KeyB') {
      if (!ev.repeat) $('inspect').click();
    } else if (ev.code === 'Space' && !ev.target.matches('button')) {
      if (!ev.repeat) send(7);
    } else if (Object.hasOwn(keys, ev.key)) send(9, ...keys[ev.key]);
    else return;
    ev.preventDefault();
  });
  new ResizeObserver(() => {
    release();
    const width = Math.round(canvas.clientWidth * Math.min(3, Math.max(1.6, devicePixelRatio)));
    canvas.width = width;
    canvas.height = Math.round((width * 1024) / 700);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }).observe(canvas);
  sync();
  previous = performance.now();
  function draw(time) {
    let n;
    try {
      n = e.sf_frame(handle, (time - previous) * 0.001, ptr, capacity);
    } catch (error) {
      $('status').textContent = 'Stopped';
      $('problem').textContent = 'Simulation stopped on a WebAssembly error. Reload to restart.';
      $('problem').hidden = false;
      console.error(error);
      return;
    }
    previous = time;
    if (data?.buffer !== e.memory.buffer) data = new Float32Array(e.memory.buffer, ptr, capacity);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW, 0, n * FLOATS_PER_INSTANCE);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    audit.update(time);
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
}
launch().catch((error) => {
  console.error(error);
  $('problem').hidden = false;
  $('problem').textContent = error.message.includes('WebGL 2')
    ? error.message
    : 'Sandfall could not load. Reload the page to try again.';
});
