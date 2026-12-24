#!/bin/sh
set -eu
cd "$(dirname "$0")"
export BLOOD_CC="${BLOOD_CC:-$(brew --prefix llvm)/bin/clang}"
export BLOOD_WASM_LD="${BLOOD_WASM_LD:-$(brew --prefix lld)/bin/wasm-ld}"
blood build sandfall --target wasm32-unknown-unknown --emit cdylib -o dist/sandfall.wasm
