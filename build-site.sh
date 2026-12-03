#!/bin/bash
# Sestavi dist-site/ = samo javna lupina aplikacije za objavo (Freebuff Sites / Cloudflare Workers).
# Izvor so datoteke v korenu repozitorija; app.js mora biti sestavljen iz oštevilčenih modulov (glej build-prod.py).
set -e
cd "$(dirname "$0")"
rm -rf dist-site
mkdir -p dist-site/icons dist-site/logos dist-site/ocr
cp index.html app.js style.css config.js boot.js sw.js manifest.webmanifest dist-site/
cp icon-32.png icon-192.png icon-512.png icon-maskable-512.png apple-touch-icon.png dist-site/icons/
cp zd-brezice.png nmp.png dist-site/logos/
cp ocr.html ocr.js dist-site/ocr/
if [ -f naslovi.json ]; then cp naslovi.json dist-site/; fi
if [ -f gurs.json ]; then cp gurs.json dist-site/; fi
find dist-site -type f | sort
