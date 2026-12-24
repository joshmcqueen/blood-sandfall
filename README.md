# Sandfall

Sandfall is a kinetic sand machine you can play with in a browser. Guide two streams into the same tipping bucket, one directly and one off a bounce pad. Miss the bucket and a motorized belt scoops up the spill and carries it back to the hopper.

[Blood](https://github.com/anomalyco/blood) runs the simulation, interprets input and prepares the drawing instructions. It compiles to WebAssembly. WebGL 2 draws the brass, steel, walnut and 2,400 grains in a single instanced draw call.

![Sandfall running with the splitter and bounce pad fitted](docs/sandfall.png)

## Run locally

The compiled Wasm module is checked in. With Python 3 and a WebGL 2 browser, you can play without installing Blood or Node.js.

```sh
git clone https://github.com/joshmcqueen/blood-sandfall.git
cd blood-sandfall
python3 -m http.server 8157 --bind 127.0.0.1 --directory dist
```

Open [localhost on port 8157](http://127.0.0.1:8157/). Use an HTTP server because the browser fetches the shaders and Wasm module at startup. Any static host can serve the contents of [dist/](dist/).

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
blood test
blood check
blood lint
./build.sh
```

[build.sh](build.sh) compiles the `sandfall` package for `wasm32-unknown-unknown` with `--emit cdylib`, replacing `dist/sandfall.wasm`. To use an existing toolchain, set `BLOOD_CC` to the path to Clang and `BLOOD_WASM_LD` to the path to `wasm-ld`.

## Test

The [Blood tests](src/machine_tests.blood) check grain conservation, starting with every grain in the tray, moving a tipping bucket, removing supports midstream and recovering from spills.

With Node.js 20 or newer, test the compiled module directly.

```sh
node qa/wasm.mjs
```

This checks the Wasm exports, memory growth, five simulated minutes of full flow and repeated restarts.

For desktop and emulated touch tests, install Chrome and pnpm. Leave the local server running and use a second terminal.

```sh
pnpm --dir qa install --frozen-lockfile
node qa/browser.mjs http://127.0.0.1:8157 qa/captures
```

The browser suite checks both streams, all four accessory configurations, pause, drag cancellation and rotation. It saves screenshots in `qa/captures/` and reports intervals between WebGL submissions while dragging the bucket at full flow. Touch emulation measures the host computer's performance. Physical phone performance remains unverified.

## Inside the machine

- [State and timing](src/sandfall.blood) keep the entire machine in Wasm memory. A 120 Hz simulation clock and fixed world coordinates keep window size independent of the sand paths.
- [Physics](src/physics.blood) uses incoming impacts and the weight of loaded paddles to drive the wheel. A separate motor drives the belt. The bucket cycles through filling, tipping and returning.
- [Grain contacts](src/contacts.blood) use a spatial grid for the dense piles in the bucket and tray. The model is planar. Free streams can cross without colliding, and the visible hopper heap represents the stored grain count.
- [Controls](src/controls.blood) handle hit testing, travel limits and input. Cancelling a drag leaves the part at its last valid setting.
- [Drawing](src/draw.blood) packs the [frame](src/frame.blood), [attachments](src/attachments.blood) and grains into an ordered array of 12 floats per instance. [The browser host](dist/host.js) forwards events and elapsed time, then uploads that array. [The fragment shader](dist/metal.frag) computes bevels, material textures, highlights and shadows.
