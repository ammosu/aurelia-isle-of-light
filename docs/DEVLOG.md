# Aurelia · Isle of Light

- 23:31 — Started from an empty project. Planned a walkable coastal island and a quest to relight its beacon.
- 23:35 — Deterministic island height field and first standalone Three.js build. Verified Vite serves the game modules on Windows. Local npm cache in .work, native config loader for this shell.
- 23:40 — Modeled the traveler, beacon and animated collectibles. Integrated the reflective sea, sky, procedural soundscape and chart.
- 23:46 — First playable build. Added movement, camera, touch controls, pause menu and win sequence. Offscreen WebGL2 rendered the title and gameplay with no GL errors. Dev modules return HTTP 200.
- Git note — The environment makes .git read-only. Milestones after the supplied partial commit are stored in .work/milestones and exported as a local Git bundle.
- 23:49 — Checked the standalone HTML with a simulated DOM, Web Audio and an offscreen WebGL2 context. Exercised the title, map, swimming physics, sound, night, pause and win/replay flow.
- 23:54 — Added coastal landmarks, wildlife, particles and water trails. Tuned separate landscape and portrait framing. All six npm tests pass, including one continuous run along the trails through all seven collectibles.
- 00:00 — Added clinker boats, lanterns, interactive chart pins, a clean HUD toggle, and a bloom and color pass with a direct-render fallback.
- 00:05 — Lit the beacon with a seven-light finale. Added gliding, updated camera collision and tested deployment, release, water entry and map selection. Nine tests pass.
- 00:10 — Added in-session continuation and a performance setting. Verified the final single-file build, all 25 development resources, nine tests, bundled UI and audio simulation, and offscreen WebGL2 previews in out/. Browser UI access was unavailable.
- 00:11 — Verified the no-audio playthrough with the graphics effects disabled. Git bundle verified against the supplied repository.

## Keyboard and mouse playtest · 2026-12-13

- 21:42 — Rebuilt from the hand-adjusted right-button camera. Nine baseline tests passed. This session still has a read-only Git index.
- 21:48 — Added adjustable, resolution-independent sensitivity and tested pointer lock, fallback drag, inversion and touch in a simulated DOM. All 35 checks passed against the standalone build.
- 21:53 — Smoothed terrain clearance and water entry, faded scenery between the camera and traveler, and opened the fence gap beyond Sunward Hill. The largest opening walk camera step fell from 1.93 m to 0.13 m at 60 Hz.
- 22:00 — Tuned braking, bank and flare controls, jump tolerance and rock heights. Rebuilt after adding 19 input, collision and camera tests.
- 22:06 — Added a named route, manual pin cycling, a G shortcut and a projected guide mark. Opened three tight gaps along the route and checked continuous runs across the bay.
- 22:09 — Added a controlled stop, delayed replay controls and a journey recap. All 32 tests passed, including a dry crossing. The bundled simulation reached the ending, continued and restarted.
- 22:12 — Added a separate music switch, surface-dependent steps, sail wind, directional shard chimes and a horn timed to ignition.
- 22:21 — Added banking, wingtip trails, a pack light and a lighthouse lookout after victory. Checked the stairs, deck and launch in daylight and moonlight with offscreen WebGL2.
- 22:29 — Refined downhill framing, map controls and keyboard help. The five simulated production routes passed. All 35 permanent tests passed.
- 22:34 — Covered right drags beginning over the HUD and with another button down. Added saved graphics preferences, faster reflection updates during turns and a clean animation reset after a glide.
- 22:37 — Kept actual horizontal and vertical camera angles equal at spawn through 250% sensitivity. All 38 tests and four sets of 35 simulated input checks passed. Checked five routes at 30 and 60 Hz, sprint at 15 Hz, offline stereo and the no-audio fallback.
- 22:40 — Rebuilt dist/index.html as one 1,681,634-byte file. Rechecked all 38 tests, all 29 dev resources, sprint at 120 Hz and the production playthroughs with and without audio. Saved out/Lookout.png. Native browser pointer lock remains unverified because browser UI access was unavailable.
