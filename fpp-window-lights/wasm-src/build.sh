#!/bin/sh
# Rebuilds app/effects.wasm. Usage: build.sh <path to FPP 10.6 source> [zig command]
# Not needed on the player: the built file ships with the plugin.
set -e
FPP="$1"; ZIG="${2:-zig}"; HERE="$(cd "$(dirname "$0")" && pwd)"; OUT="$(mktemp -d)"
S="$FPP/src"; O="$S/overlays"; W="$O/wled"
FLAGS="-target wasm32-wasi -std=c++20 -O2 -w -include $HERE/shim.h -I$S -I$O -I$W"
for f in FX FX_fcn FX_2Dfcn FXparticleSystem colors util wled_math colorpalettes colorutils crgb hsv2rgb lib8tion noise; do
    src="$(find "$O" -name "$f.cpp" | head -1)"
    $ZIG c++ $FLAGS -c "$src" -o "$OUT/$f.o" &
done
$ZIG c++ $FLAGS -c "$HERE/host.cpp" -o "$OUT/host.o" &
$ZIG cc -target wasm32-wasi -O2 -c "$HERE/eh.c" -o "$OUT/eh.o" &
wait
$ZIG c++ -target wasm32-wasi -mexec-model=reactor -O2 -s "$OUT"/*.o -o "$HERE/../app/effects.wasm"
rm -rf "$OUT"
