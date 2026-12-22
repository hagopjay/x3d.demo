#!/bin/sh
# Bundle src/main.js (+ three.js, qrcode-generator) into app.js. Needs: npm i three esbuild qrcode-generator (in any folder).
# usage: NODE_PATH=/path/to/node_modules ./build.sh /path/to/node_modules
set -e
NM="${1:-$HOME/build/node_modules}"; HERE="$(cd "$(dirname "$0")/.." && pwd)"
NODE_PATH="$NM" "$NM/.bin/esbuild" "$HERE/src/main.js" --bundle --minify --format=iife --target=es2020,safari15 --legal-comments=none --outfile="$HERE/app.js"
