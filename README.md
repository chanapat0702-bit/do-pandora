# DOMATRIX Holographic Sound System

DOMATRIX is a browser instrument with camera-based hand tracking, a stage mixer,
an audio and visual patch bay, and a separate projection window.

[Play Pandora in your browser](https://film-dna-kinetic-hand-synth.a-film-by-je-1306.chatgpt.site/) — no account required.

## Sketch

Choose Sketch, pinch or drag to draw, then press Play. Horizontal position is time across a four-second loop and height selects the note. Inspired by [stereo.drift’s gesture instrument](https://www.instagram.com/reel/DfATeu2RC8u/).

## Run locally

Fork this repository and clone your fork, or extract the source ZIP. Open a terminal in the source folder and run
`python3 -m http.server 8000`. Open `http://localhost:8000/` in a browser.
For a public deployment, serve these files on a static HTTPS host.
Camera tracking downloads the MediaPipe Tasks Vision runtime and hand model
on first use. Camera frames are processed in the browser.

## License

DOMATRIX's original code is MIT-licensed. See [LICENSE](LICENSE). The included jsfxr and
ZzFX libraries keep the terms in vendor/jsfxr.UNLICENSE and
vendor/zzfx.LICENSE. MediaPipe is loaded separately at runtime and is not
included in this archive.
