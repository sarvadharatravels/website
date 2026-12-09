# Soundtrack quality pass (measured; no outside music)
Clips analysed: intro, new-0505 (flights), hotels, holidays, car-rentals, visa, courier, import-export, brand-v2 (older flights, flights-v2 and brand.mp4 were superseded).
Measured: loudness (EBU R128 LUFS/LRA/true peak), clipped samples, hard clicks (max sample jump), dropouts, spectrum/tonality, start/end levels, speech check (Whisper-tiny: no voice-over found).

| clip | LUFS | peak | verdict |
|---|---|---|---|
| flights (new-0505, cut at 11.58 s before the garbled end text) | -21.5 | -7.9 | KEEP - quiet but clean; +5.5 dB, faded out into the next clip |
| intro | -11.9 | -0.5 | KEEP - opening cue, fades out cleanly |
| car-rentals | -14.4 | -2.8 | KEEP - tonal, stable |
| import-export | -19.4 | -5.5 | KEEP (needs +4.5 dB; silent first 1.2 s trimmed) |
| visa | -20.7 | -6.9 | KEEP (needs +6 dB; last 1.5 s tail trimmed) |
| brand-v2 | -14.1 | -0.3 | KEEP - lounge/portal swell, no clipping |
| hotels | -17.6 | -3.6 | PARTIAL - four 20 dB dropouts; only the clean 3.4-9.8 s stretch used |
| holidays | -11.0 | +0.1 | REPLACED - 300 clipped samples, 20 dB swings, percussive spikes |
| courier | -15.7 | -0.2 | REPLACED - loud transient spikes (max jump 0.32), 18 dB pulses |
Result: one 61.7 s seamless loop (equal-power crossfades, loop-point crossfade folded in, wrap jump = median sample step) = kept clips + our own synthesised D-drone pad (sine, licence-free) at -14 dB under them. Cleanup per clip: de-click, de-clip, 70 Hz high-pass, -2 dB @250 Hz, -1.5 dB @3.5 kHz, 12 kHz low-pass, normalise to -16 LUFS, then glue compressor + limiter. Final -15 LUFS, 96 kbps AAC (~0.75 MB), loaded only after the visitor taps Sound on.
Rebuild: python3 make-soundtrack.py
