#!/usr/bin/env bash
# Host-render the device Orbit scenes (RaBbLE-Pocket/sim/orbit_scenes.c, nebula_lite) into <outdir>/out/orbit_*.png.
# Reads the Pocket tree only; builds and writes nothing there. A second set without text (orbit_*.png in <outdir>/notext/out)
# is made from a patched copy of the scene file so geometry can be compared apart from the 5x7 scene font.
# Usage: test/orbit-host-render.sh <outdir>
set -euo pipefail
OUT="$(mkdir -p "${1:?outdir}" && cd "$1" && pwd)"
SIM="$(cd "$(dirname "$0")/../../RaBbLE-Pocket/sim" && pwd)"
SRC="$SIM/../firmware/entities/RaBbLE/nebula_lite"
SCENE="$SIM/../firmware/entities/RaBbLE/src/scene.c"
build() {  # build <dir> <scene.c>
  mkdir -p "$1/out"
  gcc -O2 -w -I"$SRC/include" -I"$(dirname "$SCENE")/../include" -I"$SRC/src" "$SRC"/src/*.c "$SCENE" "$2" -lm -o "$1/orbit_scenes"
  (cd "$1" && ./orbit_scenes >/dev/null)
  python3 -c "
import glob
from PIL import Image
for f in glob.glob('$1/out/orbit_*.ppm'): Image.open(f).save(f[:-4]+'.png')"
}
build "$OUT" "$SIM/orbit_scenes.c"
mkdir -p "$OUT/notext"
sed 's/int n = (int)strlen(s), w = n \* 6 \* k - k, h = 7 \* k;/int n = 0, w = k, h = 7 * k;/' "$SIM/orbit_scenes.c" > "$OUT/notext/orbit_scenes_notext.c"
grep -q 'int n = 0, w = k' "$OUT/notext/orbit_scenes_notext.c"
build "$OUT/notext" "$OUT/notext/orbit_scenes_notext.c"
echo "$OUT/out  $OUT/notext/out"
