// Exercise the same ABI as the browser, including a change to the backing
// buffer. No simulated events are inserted through test-only Wasm exports.
import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
const bytes = await readFile(new URL('../dist/sandfall.wasm', import.meta.url))
const mod = await WebAssembly.compile(bytes)
assert.deepEqual(WebAssembly.Module.imports(mod), [])
const { exports: e } = await WebAssembly.instantiate(mod)
console.log(bytes.length, 'bytes', Object.keys(e))
e.__wasm_call_ctors?.()
const floats = 8192 * 12
const ptr = e.blood_alloc(floats * 4, 16) >>> 0
const handle = e.sf_start()
assert(ptr && handle)
const key = (k) => e.sf_value(handle, k)
const send = (k, x = 0, y = 0) => e.sf_input(handle, k, x, y)
let buffer
function frame(time) {
  const n = e.sf_frame(handle, time, ptr, floats)
  if (buffer?.buffer !== e.memory.buffer) buffer = new Float32Array(e.memory.buffer, ptr, floats)
  assert(n > 250 && n * 12 <= floats)
  return n
}
function census() {
  const counts = [21, 22, 23, 24, 25, 26].map(key)
  assert(counts.every((v) => Number.isInteger(v) && v >= 0))
  assert.equal(counts.reduce((a, b) => a + b), key(27))
  assert.equal(key(27), key(28))
  assert.equal(key(28), 2400)
  assert.equal(counts[0], key(10)) // hopper
  assert.equal(counts[3], key(18)) // bucket
  assert.equal(counts[5], key(17) - key(16)) // belt and its discharge
  assert([0, 1, 2].includes(key(30)))
  return counts
}
const start = [key(12), key(14), key(15), key(16)]
for (let i = 0; i < 400; i++) frame(1 / 60)
assert(key(12) > start[0] && key(14) > start[1] && key(15) > start[2] && key(16) > start[3])
const previous = buffer
e.memory.grow(1)
frame(0)
assert.notEqual(previous.buffer, buffer.buffer)
assert.equal(key(29), 0)
send(7) // Pause before enabling the inspector.
send(10, 1)
const paused = census()
const probe = new WebAssembly.Instance(mod).exports
probe.__wasm_call_ctors?.()
const copy = paused.map(BigInt)
assert.equal(probe.sf_total(...copy), 2400n)
copy[copy.findIndex((n) => n > 0n)] -= 1n
assert.throws(() => probe.sf_total(...copy), WebAssembly.RuntimeError)
// Blood 0.0.21 stores the trap kind in the first word of its Wasm trap record.
const trap = new DataView(probe.memory.buffer, probe.__blood_last_trap_ptr() >>> 0)
assert.equal(trap.getUint32(0, true), 6) // std.rt.TRAP_ENSURES_VIOLATION
frame(0.1)
assert.deepEqual(census(), paused)
assert.equal(key(29), 1)
send(7)
send(4, 100)
const pages = e.memory.buffer.byteLength / 65536
for (let i = 0; i < 3000; i++) {
  if (i % 127 === 0) send(5)
  if (i % 239 === 0) send(6)
  if (i % 43 === 0) send(9, 2, (i % 2 ? -1 : 1) * 19)
  if (i % 73 === 0) send(9, 3, (i % 2 ? -1 : 1) * 11)
  if (i % 31 === 0) send(9, 4, (i % 2 ? -1 : 1) * 24)
  const n = frame(0.1)
  if (i % 10 === 0) {
    census()
    assert(buffer.subarray(0, n * 12).every(Number.isFinite))
    assert(key(10) >= 0 && key(10) <= 2400)
    assert(key(18) >= 0 && key(18) < 260)
  }
}
console.log('300 s at full flow', {
  pages,
  finishPages: e.memory.buffer.byteLength / 65536,
  returns: key(16),
  tips: key(15),
  checks: key(29),
})
assert.equal(key(29), 1 + 300 * 120)
assert(key(16) > 30000)
assert(e.memory.buffer.byteLength / 65536 <= pages + 2)
for (let i = 0; i < 5; i++) {
  send(8)
  frame(0)
  assert(key(5) === 1 && key(6) === 1 && key(1) === 0.8)
  assert.equal(key(12), start[0])
  assert.equal(key(29), 1)
  census()
}

// Reuse the frame allocation for targets. Move a 2,400-point block
// from left to right, so the second scatter can only hit the new targets.
function word(left) {
  const points = new Float32Array(e.memory.buffer, ptr, 4800)
  for (let i = 0; i < 2400; i++) {
    points[i * 2] = left + (i % 80) * 10
    points[i * 2 + 1] = 80 + Math.floor(i / 80) * 10
  }
  return e.sf_word(handle, ptr, points.length, 10)
}
function stage() {
  const n = e.sf_stage(handle, 0.1, 0.6, 110, 15, ptr, floats)
  if (key(31) === 0) {
    assert.equal(n, 0)
    assert.equal(key(33), 0)
    return
  }
  assert(n >= 2400 && n * 12 <= floats)
  const records = new Float32Array(e.memory.buffer, ptr, n * 12)
  assert(records.every(Number.isFinite))
  let grains = 0
  for (let i = 5; i < records.length; i += 12) if (records[i] === 5) grains++
  assert.equal(grains, 2400)
  assert.equal(key(33), grains)
}
send(7)
send(4, 0)
assert.equal(e.sf_word(handle, ptr, 4799, 10), 0)
assert.equal(key(31), 0)
assert.equal(word(50), 1)
assert.equal(key(31), 1)
for (let i = 0; i < 15; i++) stage()
assert.equal(key(31), 2)
send(12, 160, 200)
assert(key(32) > 0)
stage()
send(13)
assert.equal(key(32), 0)
e.memory.grow(1)
assert.equal(word(510), 1)
for (let i = 0; i < 15; i++) stage()
send(12, 1150, 200)
stage()
assert(key(32) > 0 && key(32) < 2400)
send(11) // Interrupt the falling grains and return with the full word.
assert.equal(key(31), 3)
assert.equal(word(50), 0)
for (let i = 0; i < 16 && key(31) === 3; i++) stage()
assert.equal(key(31), 0)
assert.deepEqual(census(), [0, 0, 0, 0, 2400, 0])
assert.equal(key(11), 0)
assert.equal(key(7), 0)
assert.equal(key(1), 0.8)
for (let i = 0; i < 220; i++) {
  frame(0.1)
  census()
}
assert(key(16) > 0 && key(20) > 0 && key(15) > 0)
console.log('Blood Type cold start', { returns: key(16), impacts: key(20), tips: key(15) })
send(10, 0)
frame(0.1)
assert.equal(key(29), 0)
e.sf_stop(handle)
e.blood_free(ptr, floats * 4)
