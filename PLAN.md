# Quiz Racer — Game Plan (working title)

A small, low-poly, browser-based time-trial racer in Three.js — in the same genre as PolyTrack (simple car, snappy tracks, chase the best lap), but with a twist of its own: **answer quick questions mid-race to earn speed boosts**.

---

## 1. Core idea in one sentence

You race a small RC-style car around a short track. On certain straight stretches a **Quiz Zone** appears: a yes/no question pops up and you have about **2 seconds** to answer. Get it right and you get a boost. Get it wrong (or don't answer) and you get a small slowdown.

---

## 2. The big design question: how do you answer?

The arrow keys / WASD already drive the car, so "press up for yes" would clash with "press up to accelerate." Three ways to fix that:

| Option | How it works | Pros | Cons |
|---|---|---|---|
| **A. Drive-through gates** *(recommended)* | The Quiz Zone road splits into two lanes: **left = YES**, **right = NO** (or ✔/✘). You answer by steering into one lane. | Feels like racing, not a pop quiz. No extra keys. Looks great. | Answers are limited to two choices per zone. |
| B. Dedicated answer keys | `Q` = yes, `E` = no (or `1` / `2`) while you keep driving. | Easy to build. | Hand juggling; less fun on a keyboard. |
| C. Thumbs up/down on the mouse | Left click = yes, right click = no. | Simple. | Awkward if steering with the mouse. |

**Recommendation:** build **A** as the main mode, and add **B** as a setting. Both use the same quiz system under the hood.

### Making 2 seconds fair
- The question shows **a little before** the zone starts (a sign on the road ahead plus a HUD banner), so reading time isn't eaten by the answer window.
- Questions are **short**: about 8 words max. "Is 7 × 8 = 56?" "Is the sun a star?" "Spiders have 6 legs?"
- A shrinking timer bar shows the window.
- The window scales with speed: the zone is a fixed **length**, so it lasts about 2 s at normal speed.

---

## 3. Gameplay loop

1. **Countdown:** 3-2-1-GO.
2. **Drive:** accelerate, brake, steer, and hit the checkpoints in order.
3. **Quiz Zone:** a question appears, you choose a lane, you get the result.
   - ✅ Correct: **boost** (e.g. +40% top speed for 1.5 s, blue flames, FOV kick, sound).
   - ❌ Wrong: **sputter** (−25% speed for 1 s, smoke puff).
   - ⏱ No answer: same as wrong, or just neutral (decide during playtesting).
   - 🔥 **Streak bonus:** 3 right in a row makes the next boost bigger.
4. **Finish:** show the lap time, questions right/wrong, and best streak.
5. **Retry instantly** (press `R`) to beat your time. Save the best time locally.

Your time depends on **both driving skill and quick thinking**, which is the hook.

---

## 4. Scope: what "smaller scale" means

### MVP (version 1): build this first
- 1 car, simple arcade physics (no full physics engine).
- **1 hand-made track** with 3–4 Quiz Zones and 3 checkpoints.
- Drive-through YES/NO gates.
- One question bank (about 50 general-knowledge/math yes/no questions in a JSON file).
- HUD: speed, lap timer, question banner, timer bar, streak.
- Chase camera.
- Start screen, finish screen, best time saved in `localStorage`.
- Low-poly look: flat colors, simple lighting, no textures needed.

### Version 2 (nice to have)
- 2–3 more tracks, plus a **pit/garage** menu to pick a track and car color.
- Question **categories** (Math, Science, Geography, or "your own quiz").
- Difficulty settings: answer window of 3 s / 2 s / 1.5 s.
- **Ghost car** replaying your best run.
- Sound effects and music.
- Particles: boost flames, tire smoke.

### Version 3 (stretch)
- Simple **track editor** using tile pieces (straight, curve, ramp, Quiz Zone tile).
- Custom question packs: paste a list, and a teacher or parent makes a study game.
- Multiple-choice zones (3 lanes).
- Mobile touch controls.

> Possible angle: Version 3's custom question packs make this a **study tool disguised as a racer**. That could be the thing that makes it stand out.

---

## 5. Tech plan

| Piece | Choice | Why |
|---|---|---|
| Build tool | **Vite** | Instant dev server, zero config. |
| 3D | **Three.js** | As planned. |
| Language | JavaScript (or TypeScript if you prefer) | Keep it simple. |
| Physics | **Custom arcade car controller** | A real physics engine is overkill. Speed + steering + friction + a ground check feels better and is easier to tune. Can add Rapier later if ramps/jumps need it. |
| Track | Built from **tile pieces** (straight / curve / quiz-zone) on a grid | Easy to make tracks, and it leads straight into a track editor later. |
| Models | Built from Three.js primitives at first (boxes and cylinders make a cute RC car) | No asset pipeline needed for the MVP. Swap in `.glb` models later. |
| UI / HUD | Plain HTML/CSS over the canvas | Much easier than 3D text. |
| Questions | `questions.json` → `{ "q": "Is 7×8 = 56?", "a": true, "cat": "math" }` | Easy to add more. |
| Saving | `localStorage` | No server needed. |

### Folder layout
```
RC racing/
├─ index.html
├─ package.json
├─ src/
│  ├─ main.js            # boot, game loop
│  ├─ game/
│  │  ├─ Game.js         # state machine: menu → countdown → racing → finished
│  │  ├─ Car.js          # mesh + arcade physics + input
│  │  ├─ CameraRig.js    # smooth chase cam, FOV kick on boost
│  │  ├─ Track.js        # builds track from tile layout, checkpoints
│  │  ├─ QuizZone.js     # trigger volume, YES/NO lanes, gate signs
│  │  └─ QuizManager.js  # picks questions, timing, scoring, boosts
│  ├─ data/
│  │  ├─ questions.json
│  │  └─ tracks/track1.json
│  └─ ui/
│     ├─ hud.js
│     └─ screens.js      # start / finish / pit menu
└─ public/sounds/
```

### How a Quiz Zone works technically
1. The track layout marks some straight tiles as `quiz`.
2. Each one makes an **approach trigger** (about 1 s before the zone) and a **decision line** at the end of the zone.
3. On the approach trigger, `QuizManager` picks an unused question, shows it on the HUD, and writes it on a road sign.
4. At the decision line, check which half of the road the car is on (the car's local X compared with the lane centers). That's the answer.
5. Apply the boost or penalty to the car's `maxSpeed` / `acceleration` for N seconds.

---

## 6. Build order (milestones)

1. **Setup:** Vite + Three.js, a scene with ground, light and sky color. *(~1 session)*
2. **Car feel:** a box car you can drive, plus a chase camera. **Spend time here**: if driving isn't fun, nothing else matters. *(1–2 sessions)*
3. **Track:** tile-based track from JSON, walls/edges, checkpoints, start/finish line, lap timer. *(1–2 sessions)*
4. **Quiz Zones:** lanes, triggers, HUD banner + timer bar, boost/penalty. *(1–2 sessions)*
5. **Game flow:** menu → countdown → race → results → retry, with best time saved. *(1 session)*
6. **Juice:** boost flames, screen effects, sounds, a nicer car model. *(1+ sessions)*
7. **Playtest and tune:** zone length, boost strength, question difficulty.

After step 4 you already have a playable prototype of the core idea.

---

## 7. Open questions for you

1. **Answer method:** drive-through lanes (recommended) or answer keys?
2. **Question theme:** general trivia, math, school subjects, or your own content?
3. **Wrong answers:** slow down, or just no boost?
4. **Who's it for?** Just a fun game, a study tool, or a game jam / portfolio piece? This changes how much to invest in the custom-question feature.
5. **Laps:** single lap time trial, or 3 laps?
