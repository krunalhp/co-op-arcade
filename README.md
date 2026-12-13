# Co-op Arcade

Download `docs/index.html` and open it in a desktop browser. Three games are inside the file. Choose with the D-pad and A, arrow keys and Enter, or a click. Use browser Back to leave a game. Turf Rush requires WebGL 2. If the browser blocks controllers on local files, use HTTPS.

To update the single-file release, run `npm ci` and `npm run build:arcade` with Node 22.12+ and commit `docs/index.html` with the source. For GitHub Pages, select Settings → Pages → Deploy from a branch → main → /docs and save.

# Sudoku Duo

Run `npm ci` and `npm run sudoku` to play on one device. Use `npm run build:sudoku` to create `sudoku/dist/index.html`, which opens offline. The original Turf Rush game below keeps its own commands.

Press a button on each standard controller, then use the D-pad to move and the bumpers to select a digit. A places, B erases, X toggles notes and Y suggests a move. Press Y again to reveal it. Press Start for the team menu, including New game. The question mark shows keyboard and touch controls. Both players share one puzzle, pencil marks, progress and undo history. The browser saves the current game locally.

# Face-Off

Two players face off at air hockey on one screen. Each striker stays in its own half of the rink. Play first to 5, 7 or 10 goals, a timed match of 2, 3 or 5 minutes with overtime if the score is level, or sudden death. After a goal the puck waits in the half of the player who conceded. Before the match or from the pause menu, set striker speed from 100% to 200% and ice friction from 0% to 100% with sliders, switch power-ups on or off, and add a spinning stick that travels up and down the centre line and bats the puck away.

Connect two standard controllers, or use W A S D for player 1 and the arrow keys for player 2. Move with the left stick or D-pad. A or Enter chooses in menus, Start or Esc pauses and resumes, and M or the Back button mutes. With power-ups on, an orb appears on centre ice every 10 to 15 seconds. The puck gives it to the player who last touched it: a giant striker, a shrunken rival, a turbo puck, a frozen rival or a shield that stops one shot. Each lasts eight seconds.

Run `npm ci` and `npm run hockey` to play on one device. Use `npm run build:hockey` to create `hockey/dist/index.html`, which opens offline. In `hockey/`, `game.js` is the 240 Hz simulation, `input.js` the controllers and keys, `render.js` the canvas and `audio.js` the synthesised sound.

# Turf Rush

Two people share one muscle car and one screen. The Wheelman lines up rivals and keeps the car moving. The Enforcer aims independently, clears the doors and steals melee gear with a timed parry. The team wins together when the war rig goes down. Losing the car or running out of overtime ends the run.

Run `npm ci` and `npm run dev` with Node 22.12+ and open the Vite page in a WebGL 2 browser. Use localhost or HTTPS for gamepads. Run `npm run build` and open `dist/index.html` directly to play offline with the built-in art, or serve `dist/` at the site root to use custom models. `npm test` runs the simulation and controller contracts, including a full accelerated run.

## How to play

Connect two standard-layout pads and press a button on each. The footer shows assignments. A disconnected pad pauses play without moving the other player. Keyboard controls stay active, so one pad plus a keyboard works too. Click the page to enable sound if the browser blocks autoplay.

| Wheelman | Pad 1 | Keyboard | Enforcer | Pad 2 | Keyboard |
|---|---|---|---|---|---|
| Steer | Left stick | A / D | Aim | Right stick | Arrows |
| Gas | RT | W | Fire | RT | J |
| Brake / reverse | LT | S | Swing / parry | LT or LB | K |
| Drift | A | Space | Change gun | X | U |
| Boost | Y | Left Shift | Change melee | Y | I |
| Sideswipe | LB / RB | Q / E | Pause | Either Start | Esc |

On PlayStation pads, A/X/Y mean Cross/Square/Triangle. Release aim to track the nearest visible rival. A red ring warns of a strike. Tap melee in the final 180 ms, when the ring turns white, to parry and refill 15 nitro. Holding melee repeats swings without repeated parries. A sideswipe stuns a rival so the Enforcer can follow up. Green, yellow, cyan and white arcs show hull, nitro, magazine and melee readiness. Green crosses repair the car. Fruit carts give boost, hydrants and ramps launch cars, and yellow-edged alleys cut through blocks.

## Four milestones

1. **Shared driving and pursuit.** Fixed 1/60 s simulation, two independent gamepads, roof aiming and landmark-relative steering. In street units, forward is `(sin θ, −cos θ)` on the XZ plane. Top speeds are 22 normally, 36 boosted and 10 in reverse. Lateral velocity decays by `exp(−k dt)` with k = 14 normally, 3.3 drifting or 4 during a swipe. Turning with the handbrake above 5 units/s charges nitro.
2. **Door-to-door combat.** Fists are fastest, the bat pushes rivals back, the chain sweeps a wide arc and the crowbar strips armor. The gun cycle is pistol, SMG, nailgun, sawed-off. Magazines reload automatically.
3. **Run director.** Survive Downtown, destroy six trucks at the docks, hold a shrinking Night Market zone, then break the rig's armor across three passes on the overpass. Acts target three minutes each. Convoy and rig objectives get one minute of overtime each. Between districts, combat pauses for up to ten seconds. Use each D-pad and A, or A/D + Space and ←/→ + J, to draft one upgrade each. Both locks end the break early. Each pit stop repairs and refuels the car.
4. **Presentation and tuning.** A fixed north-up orthographic camera sits 80 units from its target at 47° elevation. Its target follows position plus 0.32 seconds of velocity with blend `1 − exp(−6 dt)`. Its vertical span follows `29 + min(10, 0.36 × |speed|)` with blend `1 − exp(−3 dt)`. Pixels per unit are `max(width/100, min(height/span, width/32))`. Rendering uses merged meshes, baked city colors, blob shadows, 160 instanced skid planes and 180 recycled effects. The WebGL buffer caps at 1600 × 1000. The simulation rate does not guarantee 60 rendered frames per second on every GPU.

## Project layout

```text
index.html               Menu, HUD and overlay host
public/
  models/manifest.json   Optional GLB file mapping
src/
  cover.webp             Original title artwork
  main.js, style.css     Screen flow, fixed-step loop and presentation
  input.js, audio.js     Pad assignment, keyboard and synthesized feedback
  game.js, streets.js    Physics, encounters, shared alley layout and upgrades
  render.js              Camera, model pools and projected indicators
  city.js, models.js     Procedural blocks, vehicles, props and GLB imports
test/                    Node regression tests
```

To replace models, put static Y-up, −Z-forward `.glb` files in `public/models/` and map names in `manifest.json`, for example `{"player":"coupe.glb","building":"shop.glb"}`. Other keys are `bike`, `escort`, `convoy`, `boss`, `cart`, `barrel`, `barrier`, `hydrant`, `ramp` and `repair`. Keep each model below 2,500 triangles and use a single palette material where possible. A named `gunner` pivot can replace the default roof rider. The loader centers and fits each model to its footprint once before the first race. Visible vehicles and props reuse clones sharing geometry and materials. Buildings replace selected shops in the 16 recycled city blocks. Missing assets fall back to procedural models.
