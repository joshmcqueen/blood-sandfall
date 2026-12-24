# Sandfall

Sandfall is a kinetic sand machine you can play with in a browser. Guide two streams into the same tipping bucket, one directly and one off a bounce pad. Miss the bucket and a motorized belt scoops up the spill and carries it back to the hopper.

The default finish pairs a halftone silver machine with 2,400 red grains, inspired by the [Blood language site](https://blood-lang.org/). Select **Classic** to switch to [brass, steel and walnut](docs/sandfall.png) while the machine runs. On a phone, use the half-filled circle.

![Sandfall with the grain inspector open](docs/blood-mode.png)

## Blood Type

Select **Blood Type** to draw the grains out of the running machine and into the word **BLOOD**. Enter up to 12 characters to build a new word. Drag through a letter to knock grains onto the belt. **Reform** pulls them back into place.

![All 2,400 grains forming the word BLOOD above the belt](docs/blood-type.png)

Choose **Sandfall** to drop every grain into the tray, including any still falling. The belt fills the empty hopper and the first stream sets the wheel turning. This cold start restores 80% flow, both attachments and the original aim, even if you paused or closed the gate. Your theme and inspector settings stay in place.

## Run locally

The compiled Wasm module is checked in. With Python 3 and a WebGL 2 browser, you can play without installing Blood or Node.js.

```sh
git clone https://github.com/joshmcqueen/blood-sandfall.git
cd blood-sandfall
python3 -m http.server 8157 --bind 127.0.0.1 --directory dist
```

Open [localhost on port 8157](http://127.0.0.1:8157/). Use an HTTP server because the browser fetches the shaders and Wasm module at startup. Any static host can serve the contents of [dist/](dist/).

## Show the Blood checks

The inspector opens on desktop and starts closed on mobile. Select **Inspect**, press **B**, or open [the inspector directly](http://127.0.0.1:8157/?blood). Turn on **Zone colors** and switch off the bounce pad while the bucket tips. Follow the stream down to the tray and watch the belt carry the spill home. The six counts change while their sum stays at 2,400. Blood Type shows a single count while the machine is idle.

Choose **Test a missing grain**. A second instance of the same Wasm module accepts the live counts, then runs the same Blood function with one count reduced by one. The inspector reports a rejection only when Blood raises `EnsuresViolation`. The live machine keeps all its grains. Select the result to dismiss it.

| Evidence | What it covers |
| --- | --- |
| [Runtime contract](src/audit.blood) | Opening the inspector recounts all grain locations once, then once per physics step. An exhaustive match groups the ten locations into six colors. The `ensures` clause checks the total. A separate assertion compares the recount with the hopper, wheel, bucket and belt counters. The belt count includes grains in flight back to the hopper. |
| [Bucket model](src/bucket_tests.blood) | Blood’s [verify library](https://github.com/anomalyco/blood/blob/v0.0.21/pkg/verify/README.md) explores the actual phase update with both possible load signals at every modeled state. One waiting state, 119 tipping ticks and 77 return ticks give 197 states and 394 transitions. The test checks timing, tilt direction and limits, and when the turn count advances. |
| [Compiler report](dist/checks.json) | Open **Details** for the count of bounds and integer operations in `sandfall.step` that Blood proved safe or kept checked at runtime before LLVM optimization. |

The model treats the load threshold as an input and ignores elapsed time while waiting because the decision only reads the load signal. The physics tests exercise the actual threshold, collisions, spills and user input. Grain conservation is checked on observed runs. There is no Lean proof of the whole simulation.

## Play

The machine starts at 80% flow. Drag the red handles with a mouse or finger. Try lowering the pad handle until the grains miss, then ease it back up to find the bucket again.

| Control | Mouse or touch | Keyboard |
| --- | --- | --- |
| Flow | Slide the hopper gate or use the slider | Q / W |
| Chute | Raise or lower its handle | A / S |
| Bounce angle | Raise or lower the pad handle | Z / X |
| Bucket | Drag horizontally, even while tipping | Left / Right |
| Splitter and bounce pad | Toggle each accessory separately | Tab to the switch, then Space |
| Pause or resume | Use the playback button | Space with the scene focused |

Close the gate to watch the wheel coast to a stop. The belt keeps running. Reset restores the opening setup.

## Build from source

Run these commands from the repository root. [workspace.blood](workspace.blood) pins Blood 0.0.21 and limits the package to [src/](src/), keeping the browser test dependencies outside Blood's source scan.

On macOS, install [Blood 0.0.21](https://github.com/anomalyco/blood/releases/tag/v0.0.21) and the LLVM tools.

```sh
brew install llvm lld
blood pkg fetch
blood test
blood check
blood lint src
./build.sh
```

[build.sh](build.sh) requires the bucket model test to pass, generates the report with `blood --json profile sandfall.step --prove --target wasm32-unknown-unknown`, and compiles the `sandfall` package for that target with `--emit cdylib`. Serve the resulting `dist/sandfall.wasm` and `dist/checks.json` together. The pinned `verify` dependency is test-only. To use an existing toolchain, set `BLOOD_CC` to the path to Clang and `BLOOD_WASM_LD` to the path to `wasm-ld`.

## Test

The [machine tests](src/machine_tests.blood) check grain conservation, starting with every grain in the tray, moving a tipping bucket, removing supports midstream and recovering from spills. The [letter tests](src/letters_tests.blood) cover scattering, collisions, settling and interrupting a reform. Both sets of physics loops have a budget of zero heap allocations and zero buffer copies. Setup and drawing are outside that budget.

With Node.js 20 or newer, test the compiled module directly.

```sh
node qa/wasm.mjs
```

This checks the Wasm exports, the isolated contract failure, memory growth, five simulated minutes of full flow with the inspector running, transfers in both directions and recovery from a cold start.

For desktop and emulated touch tests, install Chrome and pnpm. Leave the local server running and use a second terminal.

```sh
pnpm --dir qa install --frozen-lockfile
node qa/browser.mjs http://127.0.0.1:8157 qa/captures
```

The browser suite checks both themes, inspector defaults, both streams, all four accessory configurations, pause, drag cancellation and rotation. It types, scatters and reforms a word, then returns to the machine with grains still loose. It saves screenshots in `qa/captures/` and reports intervals between WebGL submissions while dragging the bucket at full flow. Touch emulation measures the host computer's performance. Physical phone performance remains unverified.

## Inside the machine

- [State and timing](src/sandfall.blood) keep the entire machine in Wasm memory. A 120 Hz simulation clock and fixed world coordinates keep window size independent of the sand paths.
- [Physics](src/physics.blood) uses incoming impacts and the weight of loaded paddles to drive the wheel. A separate motor drives the belt. The bucket cycles through filling, tipping and returning.
- [Grain contacts](src/contacts.blood) use a spatial grid for the dense piles in the bucket and tray. The model is planar. Free streams can cross without colliding, and the visible hopper heap represents the stored grain count.
- [Controls](src/controls.blood) handle hit testing, travel limits and input. Cancelling a drag leaves the part at its last valid setting.
- [Text entry](dist/word.js) samples the outline of a word to place one target per grain. The browser loads [Anton and IBM Plex Mono](dist/fonts/) locally.
- [Transitions](src/show.blood) preserve each grain's seed and spin as it travels between the machine and the word. [Letter physics](src/letters.blood) handles brush strokes, collisions and reforming. Blood compiles both scenes to a single WebAssembly module.
- [Drawing](src/draw.blood) packs the [frame](src/frame.blood), [attachments](src/attachments.blood) and grains into an ordered array of 12 floats per instance. [The browser host](dist/host.js) forwards events and elapsed time, then uploads that array to WebGL 2. Both scenes share a canvas and draw together during transitions. [The fragment shader](dist/metal.frag) computes bevels, material textures, highlights and shadows.
