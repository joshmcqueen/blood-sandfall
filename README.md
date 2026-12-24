# Sandfall

A browser toy built with Blood 0.0.21, WebAssembly and WebGL 2. The seven files in `dist/` are the whole runtime. There are no runtime packages, network services, external images or audio.

## Play

Drag the hopper gate horizontally to set flow. Move the chute or pad handle vertically to aim. Drag the bucket horizontally, even during a pour. Toggle the two accessories independently. The return belt runs with the gate closed. Pause freezes the simulation, and reset restores the running opening setup.

Use Q/W for flow, A/S for the chute, Z/X for pad tilt, and the left/right arrows for bucket position. Space pauses or resumes when focus is on the scene. The slider and buttons also accept native keyboard input.

## Build and check

From this directory, with Blood 0.0.21 and Homebrew LLVM and LLD installed, run

```sh
blood test
blood check
blood lint
./build.sh
node qa/wasm.mjs
python3 -m http.server 8157 --bind 127.0.0.1 --directory dist
```

The script sets BLOOD_CC and BLOOD_WASM_LD from Homebrew unless supplied. The cdylib target exports memory by default. A common linker flag for exporting memory would also be passed to the native test linker.

For automated desktop and emulated touch checks, leave the server running and use a second terminal with Chrome installed.

```sh
pnpm --dir qa install --frozen-lockfile
node qa/browser.mjs http://127.0.0.1:8157 qa/captures
```

## How it works

- `src/sandfall.blood` owns an opaque machine handle, the fixed 120 Hz clock, 2,400 grain records and the filling, tipping and returning states. Startup advances the same physics to a running configuration.
- `src/physics.blood` updates gravity, guide contact, pad impulses, wheel torque, cup loading and return. The wheel load and incoming impacts drive gear speed. The lift has a separate motor.
- `src/contacts.blood` resolves particle contacts in the two dense beds with a linked spatial grid. This is a planar model. Free streams can cross without grain-to-grain contact. The hopper stores a count backed by individual grain records. The visible heap is packed according to stored volume. Cups constrain their loads until they tip.
- `src/controls.blood` interprets input and owns all settings and hit testing. A cancellation drops the active drag without rewinding anything.
- `src/draw.blood`, `src/frame.blood` and `src/attachments.blood` emit one ordered batch. Twelve floats specify each instance's center, size, rotation, profile, material, bevel, corner, inner dimension, brightness and relief. The fragment shader evaluates the local profile, bevel normals, studio lighting, shadows and material texture. Depth is drawn in layers with a separate back and front rim.
- `dist/host.js` bridges DOM input and frame time to Wasm, synchronizes accessible controls, and uploads the instance buffer. The drawing surface spans x from 34 to 734 and y from 0 to 1024 regardless of viewport or pixel ratio.

Tests cover a cold start with all sand spilled, an empty wheel, full recovery with the gate shut, drag cancellation, moving a tipping bucket, all accessory combinations, intentional misses, valve closure, speed changes and the drawing buffer. The Wasm check exercises memory growth, five simulated minutes of changes at full flow and repeated restarts. The browser timings measure intervals between WebGL submissions on the host, including during touch emulation. Physical phone GPU performance requires a device test.
