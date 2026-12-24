import { inspector } from './inspect.js';
import { targets } from './word.js';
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
  // Both passes coexist only during the seamless transfer. Never alias
  // Wasm's machine frame with the outline or the type frame.
  const ptr = e.blood_alloc(2 * MAX_INSTANCES * STRIDE, 16) >>> 0;
  const typePtr = ptr + MAX_INSTANCES * STRIDE;
  const uniform = (name) => gl.getUniformLocation(program, name);
  const projection = uniform('projection');
  const blood = uniform('bloodTheme');
  const alpha = uniform('structureAlpha');
  const empty = uniform('emptyMachine');
  const zones = uniform('zoneColors');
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
  const stage = $('type-stage');
  const brush = $('brush');
  const body = document.body;
  const word = $('word');
  const count = value(28);
  const description = canvas.getAttribute('aria-label');
  let typing = false;
  let classic = false;
  let active, lastPoint;
  function stroke(ev, down) {
    const rect = stage.getBoundingClientRect();
    const unit = rect.width / 1400;
    const x = (ev.clientX - rect.left) / unit;
    const y = (ev.clientY - rect.top) / unit;
    if (ev.pointerType !== 'touch') {
      brush.hidden = x < 0 || x > 1400 || y < 0 || y > 590;
      canvas.style.cursor = brush.hidden ? 'auto' : 'none';
      brush.style.width = 136 * unit + 'px';
      brush.style.left = ev.clientX + 'px';
      brush.style.top = ev.clientY + 'px';
    }
    if (!down) return;
    const [a, b] = lastPoint ?? [x, y];
    const steps = Math.min(48, 1 + Math.floor(Math.hypot(x - a, y - b) / 36));
    for (let i = 1; i <= steps; i++) {
      e.sf_input(handle, 12, a + (x - a) * i / steps, b + (y - b) * i / steps);
    }
    lastPoint = [x, y];
  }
  canvas.onpointerleave = () => { brush.hidden = true; };
  canvas.onpointerdown = (ev) => {
    if (active != null || ev.button !== 0) return;
    if (typing) {
      if (value(31) !== 2) return;
      stroke(ev, true);
    } else if (!pointer(ev, 1)) return;
    active = ev.pointerId;
    canvas.setPointerCapture(active);
    if (!typing) canvas.style.cursor = 'grabbing';
  };
  canvas.onpointermove = (ev) => {
    if (typing && !body.classList.contains('dropping')) stroke(ev, active === ev.pointerId);
    else if (typing) return;
    else if (active === ev.pointerId) pointer(ev, 2);
    else if (active == null) canvas.style.cursor = pointer(ev, 0) ? 'grab' : 'default';
  };
  function release() {
    if (active == null) return;
    if (canvas.hasPointerCapture(active)) canvas.releasePointerCapture(active);
    active = null;
    canvas.style.cursor = typing && !brush.hidden ? 'none' : 'default';
    lastPoint = null;
    if (!typing) send(3);
  }
  canvas.onpointerup =
    canvas.onpointercancel =
    canvas.onlostpointercapture =
      (ev) => {
        if (active === ev.pointerId) release();
      };
  window.addEventListener('blur', release);
  const audit = inspector(wasm.module, value, send, release);
  function setTheme() {
    body.classList.toggle('classic', classic);
    const label = classic ? 'Blood' : 'Classic';
    $('theme').querySelector('span').textContent = label;
    $('theme').title = 'Switch to ' + label;
    $('theme').setAttribute('aria-label', $('theme').title);
    document.querySelector('meta[name="theme-color"]').content = classic && !typing ? '#101115' : '#090909';
  }
  $('theme').onclick = () => {
    release();
    classic = !classic;
    setTheme();
  };
  let lastWord = word.value;
  function writeWord() {
    const shape = targets(word.value, count);
    if (!shape) return false;
    new Float32Array(e.memory.buffer, typePtr, shape.points.length).set(shape.points);
    if (!e.sf_word(handle, typePtr, shape.points.length, shape.diameter)) return false;
    lastWord = word.value;
    return true;
  }
  function setScene(inType) {
    typing = inType;
    body.classList.toggle('typing', typing);
    setTheme();
    $('type-ui').hidden = !typing;
    $('sand-tab').setAttribute('aria-pressed', !typing);
    $('type-tab').setAttribute('aria-pressed', typing);
    $('type-tab').disabled = typing;
    $('sand-tab').disabled = true;
    $('sand-tab').textContent = 'Sandfall';
    if (typing) {
      const note = document.createElement('small');
      note.textContent = 'restart at 80%';
      $('sand-tab').append(note);
    }
    canvas.setAttribute('aria-label', typing ? 'Blood Type. Drag through the letters to scatter the grains.' : description);
    canvas.style.cursor = 'auto';
    brush.hidden = true;
    audit.clearTest();
    sync();
    audit.update();
    resize();
  }
  $('sand-tab').disabled = true;
  const displayReady = document.fonts.load('400 400px Anton').catch(() => {});
  $('type-tab').onclick = async () => {
    if (typing) return;
    await displayReady;
    release();
    if (!writeWord()) return;
    setScene(true);
    $('type-count').textContent = value(33).toLocaleString('en-US') + ' grains';
    if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
      word.focus({ preventScroll: true });
      word.select();
    }
  };
  $('sand-tab').onclick = () => {
    if (value(31) !== 2) return;
    release();
    word.blur();
    $('sand-tab').disabled = true;
    $('type-ui').inert = true;
    body.classList.add('dropping');
    brush.hidden = true;
    e.sf_input(handle, 11, 0, 0);
  };
  word.oninput = (ev) => {
    if (ev.isComposing) return;
    const start = word.selectionStart;
    const end = word.selectionEnd;
    word.value = word.value.toUpperCase().slice(0, word.maxLength);
    word.setSelectionRange(start, end);
    if (word.value.trim() && !writeWord()) word.value = lastWord;
  };
  word.oncompositionend = () => word.oninput({});
  word.onblur = () => {
    if (!word.value.trim()) word.value = lastWord;
  };
  word.onkeydown = (ev) => {
    if (ev.key === 'Enter' && !ev.isComposing) word.blur();
  };
  $('reform').onclick = () => {
    release();
    e.sf_input(handle, 13, 0, 0);
  };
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
    if (typing || document.querySelector('dialog[open]') || ev.altKey || ev.metaKey || ev.ctrlKey) return;
    if (ev.target.matches('input') && ev.key.startsWith('Arrow')) return;
    if (ev.code === 'KeyB') {
      if (!ev.repeat) $('inspect').click();
    } else if (ev.code === 'Space' && !ev.target.matches('button')) {
      if (!ev.repeat) send(7);
    } else if (Object.hasOwn(keys, ev.key)) send(9, ...keys[ev.key]);
    else return;
    ev.preventDefault();
  });
  // Both drawing spaces map into the same canvas, which expands only for
  // Blood Type. Their relative transform also places the traveling grains.
  let layout;
  function resize() {
    release();
    const dpr = Math.min(3, Math.max(1.75, devicePixelRatio));
    const width = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const height = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    }
    if (!typing) {
      layout = { rig: [2 / 700, -2 / 1024, -768 / 700, 1] };
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const machine = $('rig').getBoundingClientRect();
    const letters = stage.getBoundingClientRect();
    const ms = machine.width / 700;
    const ts = letters.width / 1400;
    const x = machine.left - 34 * ms;
    const y = machine.top;
    function view(scale, left, top) {
      return [2 * scale / rect.width, -2 * scale / rect.height,
        2 * (left - rect.left) / rect.width - 1, 1 - 2 * (top - rect.top) / rect.height];
    }
    layout = {
      rig: view(ms, x, y),
      type: view(ts, letters.left, letters.top),
      transfer: [ms / ts, (x - letters.left) / ts, (y - letters.top) / ts],
    };
  }
  const observer = new ResizeObserver(resize);
  for (const element of [canvas, stage, $('rig')]) observer.observe(element);
  function batch(n, offset, view, opacity, hideGrains, isBlood) {
    if (data?.buffer !== e.memory.buffer) data = new Float32Array(e.memory.buffer, ptr, capacity * 2);
    gl.uniform4fv(projection, view);
    gl.uniform1i(blood, isBlood);
    gl.uniform1i(empty, hideGrains);
    gl.uniform1f(alpha, opacity);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW, offset, n * FLOATS_PER_INSTANCE);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  function draw(time) {
    const seconds = (time - previous) * 0.001;
    previous = time;
    try {
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1i(zones, !typing && body.classList.contains('zones'));
      if (typing) {
        let n = e.sf_stage(handle, seconds, ...layout.transfer, typePtr, capacity);
        if (reduced.matches) {
          for (let i = 0; i < 12 && n && value(31) !== 2; i++)
            n = e.sf_stage(handle, 0.12, ...layout.transfer, typePtr, capacity);
        }
        if (n) {
          const progress = value(34);
          if (progress < 1) batch(e.sf_frame(handle, 0, ptr, capacity), 0, layout.rig, 1 - progress, true, !classic);
          batch(n, capacity, layout.type, progress, false, true);
          if ($('sand-tab').disabled && value(31) === 2) $('sand-tab').disabled = false;
        } else {
          body.classList.remove('dropping');
          $('type-ui').inert = false;
          setScene(false);
        }
      }
      if (!typing) {
        batch(e.sf_frame(handle, seconds, ptr, capacity), 0, layout.rig, 1, false, !classic);
        audit.update(time);
      }
    } catch (error) {
      $('status').textContent = 'Stopped';
      $('problem').textContent = 'Simulation stopped on a WebAssembly error. Reload to restart.';
      $('problem').hidden = false;
      console.error(error);
      return;
    }
    requestAnimationFrame(draw);
  }
  resize();
  sync();
  previous = performance.now();
  requestAnimationFrame(draw);
}
launch().catch((error) => {
  console.error(error);
  $('problem').hidden = false;
  $('problem').textContent = error.message.includes('WebGL 2')
    ? error.message
    : 'Sandfall could not load. Reload the page to try again.';
});
