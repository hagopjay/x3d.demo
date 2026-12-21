#!/bin/sh
# Compress the baked GLBs in place: meshopt geometry + quantisation (EXT_meshopt_compression, KHR_mesh_quantization),
# Giza's baked textures to WebP (EXT_texture_webp; Safari 14+). three.js decodes both (MeshoptDecoder is in app.js).
# usage: tools/compress.sh /path/to/node_modules ["eiffel giza"]     (npm i @gltf-transform/cli)
set -e
NM="${1:-$HOME/build/node_modules}"; A="$(cd "$(dirname "$0")/.." && pwd)/assets"; GT="$NM/.bin/gltf-transform"
for f in ${2:-eiffel ferris giza geosphere bridge pantheon}; do
  if head -c 400000 "$A/$f.glb" | grep -q EXT_meshopt_compression; then echo "$f.glb already compressed"; continue; fi
  "$GT" meshopt "$A/$f.glb" "$A/$f.tmp.glb" --level medium >/dev/null
  if [ "$f" = giza ]; then "$GT" webp "$A/$f.tmp.glb" "$A/$f.tmp2.glb" --quality 86 >/dev/null; mv "$A/$f.tmp2.glb" "$A/$f.tmp.glb"; fi
  mv "$A/$f.tmp.glb" "$A/$f.glb"; echo "$f.glb $(wc -c < "$A/$f.glb") bytes"
done
