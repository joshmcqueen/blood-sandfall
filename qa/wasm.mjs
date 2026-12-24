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
const start = [key(12), key(14), key(15), key(16)]
for (let i = 0; i < 400; i++) frame(1 / 60)
assert(key(12) > start[0] && key(14) > start[1] && key(15) > start[2] && key(16) > start[3])
const previous = buffer
e.memory.grow(1)
frame(0)
assert.notEqual(previous.buffer, buffer.buffer)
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
})
assert(key(16) > 30000)
assert(e.memory.buffer.byteLength / 65536 <= pages + 2)
for (let i = 0; i < 5; i++) {
  send(8)
  frame(0)
  assert(key(5) === 1 && key(6) === 1 && key(1) === 0.8)
  assert.equal(key(12), start[0])
}
e.sf_stop(handle)
e.blood_free(ptr, floats * 4)
