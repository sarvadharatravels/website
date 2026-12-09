# Scroll-film home page
- `index.html` (new home), `old-home.html` (previous live home, noindex backup).
- `assets/scroll/home.css`, `home.js`; frames in `assets/scroll/<section>/frames` (desktop) and `m/` (phone); counts in `config.json`.
- Add or replace a film: `tools/scroll-film/make-frames.sh <video> <section> [frames]` (env CROP=w:h:x:y removes the watermark, TRIM_END=secs trims).
- Soundtrack: `tools/scroll-film/make-soundtrack.py` builds `assets/scroll/audio/soundtrack.m4a` (see SOUNDTRACK-REPORT.md).
- `tools/scroll-film/build_index.py` regenerates index.html (service content, forms, links).
- Deep links: /#flights /#hotels /#holidays /#car-rentals /#visa /#courier /#export-import /#brand /#options
