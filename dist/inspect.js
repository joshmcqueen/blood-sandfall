const $ = (id) => document.getElementById(id);
const number = new Intl.NumberFormat('en-US');
const labels = ['Hopper', 'Wheel', 'Streams', 'Bucket', 'Tray', 'Return belt'];

// A build artifact from Blood, independent of the live machine.
async function loadReport() {
  try {
    const r = await fetch('checks.json');
    if (!r.ok) throw Error(r.status);
    const report = await r.json();
    const sites = report.defs[0].sites;
    const names = { BufSlice: 'Slice bounds', Index: 'Index bounds', int_add: 'Addition', int_sub: 'Subtraction' };
    const rows = new Map();
    for (const site of sites) {
      const mark = document.createElement('i');
      mark.className = site.proved ? 'proved' : 'checked';
      $('sites').append(mark);
      if (!rows.has(site.what)) rows.set(site.what, [0, 0]);
      rows.get(site.what)[site.proved ? 0 : 1]++;
    }
    for (const [kind, counts] of rows) {
      const row = $('operations').insertRow();
      for (const text of [names[kind] ?? kind, ...counts]) row.insertCell().textContent = text;
    }
    for (const [key, description] of [['proved', 'proved'], ['checked', 'checked at runtime']]) {
      const entry = document.createElement('span');
      entry.className = key;
      entry.textContent = report[key] + ' ' + description;
      $('breakdown').append(entry);
    }
  } catch {
    $('breakdown').textContent = 'Compiler report unavailable';
    $('operations').closest('table').hidden = true;
  }
}

export function inspector(module, value, send, release) {
  const panel = $('inspector');
  const colors = $('colors');
  const phases = [...$('phases').children];
  const bins = labels.map((name, i) => {
    const row = document.createElement('li');
    const count = document.createElement('span');
    const bar = document.createElement('i');
    row.style.setProperty('--ink', 'var(--zone' + i + ')');
    bar.style.background = 'var(--zone' + i + ')';
    row.append(name, count);
    $('zones').append(row);
    $('bar').append(bar);
    return { bar, count };
  });
  const expected = value(28);
  $('expected').textContent = $('limit').textContent = number.format(expected);
  let next = 0, report;
  function update(time = 0) {
    if (panel.hidden || document.body.classList.contains('typing') || (time && time < next)) return;
    next = time + 66;
    bins.forEach(({ bar, count }, i) => {
      const n = value(21 + i);
      count.textContent = number.format(n);
      bar.style.flexGrow = n;
    });
    $('actual').textContent = number.format(value(27));
    $('checks').textContent = number.format(value(29)) + ' checks · 120 Hz';
    $('status').textContent = value(7) ? 'Paused' : 'Live';
    const phase = value(30);
    phases.forEach((label, i) => label.classList.toggle('active', i === phase));
  }
  function clearTest() {
    $('result').hidden = true;
    $('probe').hidden = false;
  }
  function show(enabled) {
    release();
    send(10, Number(enabled));
    panel.hidden = !enabled;
    $('inspect').setAttribute('aria-expanded', enabled);
    document.body.classList.toggle('inspect', enabled);
    document.body.classList.toggle('zones', enabled && colors.getAttribute('aria-pressed') === 'true');
    clearTest();
    if (enabled) {
      report ??= loadReport();
      update();
    }
  }
  $('inspect').onclick = () => show(panel.hidden);
  colors.onclick = () => {
    colors.setAttribute('aria-pressed', document.body.classList.toggle('zones'));
  };
  $('details').onclick = () => $('explain').showModal();
  $('result').onclick = () => {
    clearTest();
    $('probe').focus({ preventScroll: true });
  };
  $('probe').onclick = () => {
    const counts = bins.map((_, i) => BigInt(value(21 + i)));
    const result = $('result');
    let message = 'Test could not run';
    // Fresh memory and stack. First require a successful control run.
    // Only the second call, with one smaller positive bin, should trap.
    try {
      const copy = new WebAssembly.Instance(module).exports;
      copy.__wasm_call_ctors?.();
      if (copy.sf_total(...counts) === BigInt(expected)) {
        counts[counts.findIndex((n) => n > 0n)]--;
        try {
          copy.sf_total(...counts);
          message = 'Error · missing grain accepted';
        } catch (e) {
          // Blood 0.0.21 stores std.rt.TRAP_ENSURES_VIOLATION in word 0.
          const trap = new DataView(copy.memory.buffer, copy.__blood_last_trap_ptr() >>> 0);
          if (!(e instanceof WebAssembly.RuntimeError) || trap.getUint32(0, true) !== 6) throw e;
          message = number.format(expected - 1) + ' rejected · test copy';
        }
      }
    } catch (e) {
      console.error(e);
    }
    result.querySelector('span').textContent = message;
    $('probe').hidden = true;
    result.hidden = false;
    result.focus({ preventScroll: true });
  };
  // Set the initial view once. Rotating a phone or resizing a window must
  // leave the player's choice alone. A direct inspector link always opens it.
  const mobile = matchMedia('(max-width: 720px), (pointer: coarse) and (hover: none)').matches;
  if (!mobile || new URLSearchParams(location.search).has('blood')) show(true);
  return { update, clearTest };
}
