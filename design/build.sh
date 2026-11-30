#!/bin/sh
# Rebuild the flyer and business card PDFs from flyer.html and card.html.
# Needs Google Chrome plus the Lora and Inter fonts installed locally.
cd "$(dirname "$0")"
for f in flyer card; do
  google-chrome --headless=new --no-sandbox --disable-gpu --no-pdf-header-footer \
    --print-to-pdf="../dashboard/downloads/$( [ $f = flyer ] && echo RON-flyer || echo RON-business-card ).pdf" "$f.html"
done
