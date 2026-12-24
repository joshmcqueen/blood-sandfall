#!/bin/sh
set -eu
cd "$(dirname "$0")"
export BLOOD_CC="${BLOOD_CC:-$(brew --prefix llvm)/bin/clang}"
export BLOOD_WASM_LD="${BLOOD_WASM_LD:-$(brew --prefix lld)/bin/wasm-ld}"
# The inspector reports the graph sizes asserted in this test. Gate the
# build on exhausting the model, then ship Blood's own per-site report.
blood test --release -k 'every bucket transition'
checks=$(blood --json profile sandfall.step --prove --target wasm32-unknown-unknown)
blood build sandfall --target wasm32-unknown-unknown --emit cdylib -o dist/sandfall.wasm
printf '%s\n' "$checks" > dist/checks.json
