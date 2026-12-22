#!/bin/sh
# Bundle src/*.js (+ three.js, qrcode-generator) into app.js.   usage: tools/build.sh /path/to/node_modules
# Needs: npm i three@0.188 esbuild qrcode-generator  (in any folder)
set -e
NM="${1:-$HOME/build/node_modules}"; HERE="$(cd "$(dirname "$0")/.." && pwd)"
NODE_PATH="$NM" "$NM/.bin/esbuild" "$HERE/src/main.js" --bundle --minify --format=iife --target=es2020,safari15 --legal-comments=none --outfile="$HERE/app.js"
