# 🏁 Quiz Racer

A low-poly RC racing game that quizzes you at full speed. When a question pops up, you have about three seconds to steer into the **YES** lane or the **NO** lane. Get it right and you get a speed boost. Get it wrong and your car sputters.

Three tracks, three laps, nine questions, one best time to beat. It runs in your browser and is built with [Three.js](https://threejs.org/).

**[▶ Play it now: quiz-racer.netlify.app](https://quiz-racer.netlify.app)** on a computer or phone

![The RC car drifting into a corner past a "THINK FAST!" billboard](docs/screenshot.jpg)

## Run it on your computer

You need [Node.js](https://nodejs.org/) (version 22.12 or newer; the LTS download is fine) and [Git](https://git-scm.com/).

**1. Download the game** (first time only):

```powershell
git clone https://github.com/tolu-ainaa/quiz-racer.git
cd quiz-racer
npm install
```

**2. Start it:**

```powershell
npm run dev
```

**3. Open http://localhost:5173** and press **Enter** to pick a track and race.

To stop the game server, press **Ctrl+C** in the terminal.

### If you see "Found another Vite dev process for this project"

The game is already running, maybe in another terminal. Just open http://localhost:5173. To restart it, press Ctrl+C in the terminal that's running it, then run `npm run dev` again.

## Controls

| Key | Action |
|---|---|
| W / ↑ | Throttle |
| S / ↓ | Brake, then reverse |
| A D / ← → | Steer |
| Space | Handbrake (tap it to drift) |
| R | Back to the last checkpoint |
| Enter | Start, resume or race again |
| Esc / P | Pause (the game also pauses if you switch windows) |
| M | Sound on / off |
| N | Music on / off |
| R / Q while paused | Restart the race / quit to the title |

### On a phone or tablet

The car accelerates by itself, so your thumbs only steer. Turn your phone sideways for the best view.

| Touch | Action |
|---|---|
| Hold the left or right side | Steer |
| Hold both sides | Brake, then reverse |
| DRIFT (either corner) | Handbrake |
| ↺ | Back to the last checkpoint |
| ❚❚ | Pause |
| 🔊 | Sound on / off |
| 🎵 (in the menus) | Music on / off |

## Tracks

| Track | What it's like |
|---|---|
| **Sunny Loop** | A bit of everything |
| **Desert Speedway** | Wide bends you can take flat out |
| **Snow Twist** | Tight corners that reward a tidy line or a drift |

Pick one when you start a race. Each has its own best times, world leaderboard and fastest ghost. The mini-map shows you as a red arrow and your rival as a blue dot.

## How speed works

- Your top speed starts at **108 km/h**. Stay off the walls and it builds up to **156 km/h** in about 15 seconds.
- Touch a wall and it drops back to 108, then starts building again.
- A right answer boosts you to **170 km/h**.

## How the questions work

- Be in the **left lane for YES** or the **right lane for NO** when you leave the coloured zone.
- **Right answer:** a speed boost. After three in a row, your boosts last longer until you miss one.
- **Wrong answer, or sitting on the divider:** you slow down for a second.
- **Each lap is harder:** easy questions on lap 1, harder on lap 2 and the hardest on lap 3.
- **600 questions:** racing alone, you won't see one again until you've been through most of its level.

Your best race and best lap on each track are saved in the browser you play in.

## Race someone online

Choose **Race online** on the title screen:

- **Find an opponent** pairs you with anyone in the world who's looking for a race, on a random track.
- **Invite a friend** lets you pick the track and gives you a link to send. The race starts when they join.
- **Race the fastest ghost** replays the fastest saved race on a track, so there's always someone to chase.

Your rival is a see-through blue car with their name above it. You can drive through each other, so nobody gets knocked off. Both players start at the same moment and get the same questions. A live race can't be paused.

## Global leaderboard

Finish a race, pick a nickname, and you're on the board. See the best races and best laps on each track, for today or all time.

There's no account or email. Your nickname, country and best times are public. The country comes from your internet connection, and your exact location is never stored.

## Make it your own

| To change | Edit |
|---|---|
| Questions | `src/data/questions.json` (8 words or fewer; `level` 1 to 3 is the lap it appears on; keep YES and NO even) |
| Track layout, colours, scenery and billboards | `src/data/tracks/` (a new track also goes in `src/game/tracks.js` and `server/src/rules.js`) |
| Car handling | `CAR_TUNING` in `src/game/Car.js` |
| Boost, slowdown and question timing | `QUIZ_TUNING` in `src/game/QuizManager.js` |
| Sounds | `src/game/Sound.js` (all generated in code, no audio files) |
| Background music | `src/game/Music.js` (chords, melody and speed are lists at the top) |

The page reloads by itself when you save a file. Open http://localhost:5173/?debug for a test boost on **Shift**; best times aren't saved in that mode.

| Command | What it does |
|---|---|
| `npm run test:sim` | Tests the car physics, track, laps, quiz, menus, sound rules and touch controls |
| `npm run build` | Builds the game into `dist/` |
| `npm run test:server` | Tests the leaderboard, nicknames and live races between two players |
| `npm run server` | Runs the leaderboard and live races on your computer |

### Run the leaderboard on your computer

The game works without it. To try the leaderboard too, install its tools once with `npm --prefix server install`, then run `npm run server` in a second terminal next to `npm run dev`. Its times stay on your computer.

The online server is in the `server/` folder and runs on [Cloudflare Workers](https://developers.cloudflare.com/workers/). The live game finds it through `VITE_API_URL` in `netlify.toml`; without that setting, the leaderboard buttons are hidden. To publish server changes, run `npm --prefix server run deploy`.

### Publish an update

Push to the `main` branch on GitHub. Netlify builds the game and updates the [live site](https://quiz-racer.netlify.app) by itself, usually within a minute or so.

## Credits

Created by **Tolu Aina** ([@tolu-ainaa](https://github.com/tolu-ainaa)).

**Programming agent: [Claude](https://claude.com/claude-code), by Anthropic.** 🤖 Claude rode shotgun on this whole build: teaching the car to drift and turning raw math into engine noise. It never got to drive a full race itself, but it was an awesome pit crew.
