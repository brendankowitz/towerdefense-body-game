<div align="center">

# Body Defense

**A tower defence played inside the human body.**
Cuts, flu, food poisoning — you place the cells and hold the region.

[**▶ Play it**](https://brendankowitz.github.io/towerdefense-body-game/) · Ionic React · PixiJS · Capacitor

</div>

---

<div align="center">
<img src="docs/screenshots/fever.png" width="24%" alt="A fever at its height: the board glows red, the thermometer says it is burning tissue, a phagocyte inhales a biofilm while another sleeps off a meal, and the big button offers energy for breaking the fever" />
<img src="docs/screenshots/mutation.png" width="24%" alt="Between waves, a choice of one mutation out of three" />
<img src="docs/screenshots/patients.png" width="24%" alt="Choosing whose body to defend: an ordinary body, a marathoner, a toddler or a grandparent, with the vaccines that come along" />
<img src="docs/screenshots/map-immune.png" width="24%" alt="The body map on day 6: three regions held, and a hand and a foot under attack" />
</div>

---

## The game

Pathogens walk a vessel. You have five junctions to defend it from, a budget you earn by killing
things, and five pips of tissue between the infection and the heart.

**Every kill raises the fever.** A hotter body fights faster, and past 41° it starts to burn its own
tissue. Break the fever and it pays you energy and slows every germ for a few seconds, more the
hotter you let it get. Your cells stay at full speed until the slow wears off; then most of the heat is
gone and has to be earned again. Each wave lets you break it twice, and what you do not use is saved
for the next. When to let go is the decision each wave asks for.

**Every wave you hold but the last offers three mutations, and you keep one** for the rest of the case: phagocytes
that hold twice as much, tagged germs that burst when they die, a broken fever that hurts everything
on the board. There are thirty, and you are only offered ones that suit the cells you have placed.
The germs get tougher each wave too.

**A run is one body.** Hold all ten regions and a first body is won; a later one may have one more fight, described below. Lose the heart and it is over. Each case
you clear lets you keep one of its mutations for the rest of that body, up to three, so a build
grows from case to case. You also choose whose body it is:

| | |
|---|---|
| **Ordinary body** | Nothing special, and nothing wrong with it. |
| **Marathoner** | Kills raise the fever 60% faster, and it fades twice as fast between them. |
| **Toddler** | Every clear teaches twice as much, but every case starts with one tissue already lost. |
| **Grandparent** | Remembers a little of every strain from the first day, but cells that attack are slower. |

Six cells, each of which targets differently — and that is the whole design, not a stat spread:

| | |
|---|---|
| **Engulf** | Holds one thing at a time, frozen, and digests it. Fills up on what it breaks down, then rests — one big body costs it as much as a crowd of small ones. |
| **Block** | Deals no damage at all. Slows everything, and a crowd tears it apart. |
| **Tag** | Kills little. Marks everything in reach: armour drops, damage burns, kills pay more. |
| **Execute** | One heavy hit on the *most wounded* thing in range. Finishes anything under a threshold. |
| **Burst** | Hits everything close at once, twice as hard on anything tagged. |
| **Learn** | Weak, then permanently stronger with every kill nearby. |

Each one is a character, and its face matches what it is doing: phagocytes inhale through an open
mouth and doze off when they are full, antibodies shut one eye to aim and zap from their antennae,
killer cells grit their teeth and fire from their eyes. The germs react to being tagged, caught and
eaten.

Five of them can be **grown** into a named form — a phagocyte into a macrophage — and each
is a trade rather than an upgrade. Killer, mast and memory cells grow into forms that hit twice as
hard but less often. Those three are dear, and are what energy is for once every junction is full. The macrophage bites harder, reaches further and has twice the
appetite, but rests twice as long, pauses three times as long between germs and costs more than twice
as much — so against a stream of small germs the plain phagocyte does more than twice as much per energy, and the macrophage earns its
place on the big armoured bodies. That is roughly what macrophages actually do.

Clearing a strain's cases teaches the body that strain, and at 3 of 3 it has the vaccine. That is
for good: every body after it starts with the vaccine, however the run ended.

The sickness learns too. A vaccine that came from an earlier body still works in fights, but no longer
keeps outbreaks away. A body that starts with two or more also has one fight left once every region
is held: the sickness gathers at the heart, tougher for each vaccine, and waits there until you are
ready. Lose that fight and the body is lost, but the vaccines are not.

**The daily is one fight, the same for everybody on the same version.** Each day brings one case, one
mutation that works from the start, and one rule that changes how you play: no phagocytes, three cells,
one of each, no growing, no take-backs, a fixed budget, or a fever that cannot be broken. The same rule
never comes two days running. It costs your own body nothing. Try as often as you like; a try is spent
when the first wave starts.

**A daily is played for a score.** A germ killed in a fever is worth double, and triple once the fever
burns, so the points are where the danger is. Tissue and energy left at the end count too. Win to keep a
streak going, then play again to beat your best, and share it without giving away how you did it. The
date is the seed, so there is no server and nothing about you is sent anywhere. The daily opens after
your first fight, or once you skip its tips.

<div align="center">
<img src="docs/screenshots/map.png" width="19%" alt="The body map on day 1: a figure with its regions marked, and the forearm under attack" />
<img src="docs/screenshots/brief.png" width="19%" alt="The case brief for a deep cut, listing what is coming and the ways to stop it" />
<img src="docs/screenshots/fight-build.png" width="19%" alt="The build phase, with a cell in place and the reach previewed at every open junction" />
<img src="docs/screenshots/fight-wave.png" width="19%" alt="A wave in progress: two phagocytes inhale tagged staph out of the vessel, and the button says what breaking the fever would pay and how many breaks are left" />
<img src="docs/screenshots/daily.png" width="19%" alt="A daily fight won on the second try: the rule of the day, a square for each wave, the best score to beat, and a streak of three" />
</div>
<div align="center">
<img src="docs/screenshots/grown.png" width="19%" alt="A placed phagocyte opened: ringed on a dimmed board beside two macrophages in gold collars, with what it gains and gives up by growing" />
<img src="docs/screenshots/keep.png" width="19%" alt="A case won, with a choice of which of its mutations to keep for this body" />
<img src="docs/screenshots/immunity.png" width="19%" alt="The immunity screen, tracking progress toward each vaccine" />
<img src="docs/screenshots/season.png" width="19%" alt="The season screen, a short timeline of ground won and cases under attack" />
<img src="docs/screenshots/last-stand.png" width="19%" alt="All ten regions held, and the sickness gathered at the heart for a last stand" />
</div>

## Running it

```bash
npm ci
npm run dev        # http://localhost:5173
```

```bash
npm run verify     # lint, both typechecks, unit tests, production build
npm run test:e2e   # Playwright against the built app, in Chromium and WebKit
npm run sweep      # plays every affordable board through the real simulation (~15 min)
npm run sweep:maturation   # the same boards again under three maturation policies (over an hour)

# the game as shipped, with the fever and the draft, on 200 random boards a case (~2 min)
npx vitest run --config tests/sweep/vitest.heat.config.ts heat.sweep
npx vitest run --config tests/sweep/vitest.heat.config.ts daily.sweep   # every daily rule on every case, and the scores

# whole runs of it, for one patient; RUN_PLAYER=weak plays them badly,
# and RUN_VACCINES=3 starts the body with that many vaccines
RUN_SEEDS=8 RUN_PATIENTS=toddler npx vitest run --config tests/sweep/vitest.heat.config.ts patients.sweep
```

The last two are the ones that say how hard the game is now. The `npm run sweep` scripts play without
the fever and the draft, so use them to compare boards and cases with each other.

## How it is built

**The simulation is pure TypeScript.** No DOM, no React, no Pixi, no browser globals — enforced
by an ESLint boundary *and* by a tsconfig that compiles it against a DOM-free lib. It cannot
reach for `Math.random`, `Math.hypot` or `Date.now` either: the first two make runs
irreproducible, and `hypot` is permitted by spec to be approximated, which would make results
differ between engines.

**It runs on a fixed 1/60s timestep** with a seeded PRNG carried in state, so a run reproduces
byte-for-byte and a 120 Hz phone plays the same game as a 60 Hz browser.

**React stops at the canvas.** Pixi owns the board and is driven imperatively, pooling display
objects per entity; the HUD subscribes to a throttled snapshot through `useSyncExternalStore`.
Nothing on the play surface round-trips through React state.

**Every drawing and sound is made in code.** The cells, germs and effects are painted once into a
single texture when a board opens, and the board is sprites cut from it, so a busy wave draws in a
handful of calls. `render/acting` compares each frame's state with the last to decide what everybody
is doing, and never writes to the simulation. The sound is synthesised with Web Audio. The faces on
the other screens are the one picture that is loaded, drawn ahead of time from the same figures.

**Content is tunable, and the tools assume it.** Every cost, range, rate and wave table is data.
A dev-only panel edits them against the *running* simulation and exports a diff against
`content/`. No test asserts a gameplay number — they assert relationships, so a balance pass can
move everything without turning the suite red.

**Balance is measured, not felt.** `npm run sweep` plays every affordable board of every case
through the real simulation, without the fever and the draft, and reports the clear rate. The first
two cases:

```
forearm  3 cells  |   34/243 clear (14.0%)  |  best: anti,anti,phago,phago,phago
throat   4 cells  |  88/1024 clear (8.6%)   |  best: anti,phago,anti,phago,phago
```

It fails if a tuning makes a case unwinnable, if a later case becomes easier than the one the
season opens with, or if the curve inverts. Not if one case is easier than the case before it:
a hard case followed by a breather is pacing, and one body moved between waves was measured to
be worth 0.8 points, so a staircase would have been asserting past the instrument's resolution.
`tests/sweep/curve.ts` has the arithmetic and the measurement behind it.

That player buys cells and never grows one. `npm run sweep:maturation` plays the same boards again
under policies that do. A matured form is a trade, not simply "playing better", so the gate on that
run is the band floor and not the ceiling: growing may make a case harder, and may not make it a
case nobody can win.

The heat sweep above plays the game as shipped, for a player who breaks every fever at 40.5° (on
sinus, as soon as it can be broken) and one who never breaks any. The share of 1,000 random boards that clear each case:

| | breaks | never | | breaks | never |
|---|---|---|---|---|---|
| forearm | 16.1% | 11.3% | sinus | 13.3% | 13.1% |
| throat | 12.1% | 1.7% | bronchitis | 7.1% | 3.7% |
| stomach | 7.9% | 1.3% | relapse | 14.8% | 6.8% |
| hand | 15.2% | 5.1% | vesper | 16.0% | 15.9% |
| blister | 4.9% | 2.0% | heart | 25.9% | 19.8% |
| measles | 3.5% | 1.5% | | | |

The target is 5–15% for the player who breaks fevers. The forearm is easier on purpose: a new body
starts there, and it is where a player learns the fever. Vesper and heart are over it too, hand is just
over, and blister and measles are under. Each wave brings two breaks, and that player never holds one
back for later. Waiting for 41°, where the fever starts to burn, was better still on vesper (21.8%) and
heart (28.7%) when it was last measured, before breaks were limited.

Sinus is the one case with an answer to find: tag the real germs, and let phagocytes eat those and
leave the pollen. None of 100 random boards without an antibody cleared it, and one antibody with two
phagocytes in their best spots won 57 fights of 60.

Neither player grows a cell. `SWEEP_GROW=1` plays somebody who does once the board is full, which adds
4 to 7 points on relapse, vesper and heart, measured before breaks were limited.

Whole runs are measured too, last before breaks were limited. In the patients sweep, a player who
brings a good board and breaks fevers wins every run, in 18 to 22 fights; one who places cells at
random and never breaks a fever wins one in five or fewer, depending on whose body it is. On a later
body that starts with three vaccines, the first wins about nine runs in ten and the second about one
in four.

## Layout

```
src/game/      the simulation — pure, deterministic, no DOM
  content/     defenders, pathogens, cases, patients, mutations, vaccines, maturation, rules — all tunable data
  systems/     spawn, movement, targeting, damage, hazards, economy, deaths, heat
src/render/    PixiJS board — pooled sprites cut from one sheet painted in code
  art/         every shape and colour the characters are made of
  acting/      who is doing what, worked out from how the state changed
src/app/       Ionic React shell, screens, HUD
  daily/       today's fight: its record, its button and its result to share
  audio/       synthesised sound
src/progress/  persistence port, localStorage and Capacitor adapters
src/theme/     role tokens for the screens, and the colours of the body's inside
tests/sweep/   the balance harness
docs/          design spec, implementation plan, holistic review
```

## Where it came from

This began as a Claude Design prototype: five screens, six cells, three cases, and a complete
art direction. It demonstrated every mechanic beautifully — and it could not be won. Before the
balance pass, an exhaustive sweep cleared forearm on 0 of 1024 affordable boards, throat on 0 of
3125, and stomach on 3 of 7776.

Several defects came across with it and are fixed here, each documented at the point of change:
a vaccine that could never be earned, a shield that silently broke on replaying a case, energy
that could settle at −1 behind a display clamp, an enemy that was not frozen until the step after
it was engulfed, and placement that was never gated to the build phase — so a destroyed clot
could be rebuilt mid-wave, turning the wound rule into a pay-as-you-bleed loop.

All seven rules and all ten regions are now authored: bleeding, multiplying, toxic, relapsing,
amnesia, overreaction and one case that tells you nothing at all. Day 9 is the first case played
under two rules at once.

Every day of the season adds something. Days 1–4 open the dock a cell at a time; days 5 to 7 open
the matured forms; the rest bring a rule or a strain. No two of the ten boards enter and leave
by the same pair of edges — a limb the vessel crosses, a sac that goes in and comes back out, a
coil, a climb. Both of those were findings before they were features:
`docs/superpowers/reviews/2026-07-31-season-shape-review.md` measured a season that had neither.

`docs/superpowers/` carries the design spec, the implementation plan, a holistic review of the
finished codebase, the case-rules design the ten cases were built from, and a review of what the
first seven boards had in common.

## Known and open

- **Poison stacks per enemy in range**, and that was never a decision — it is emergent from a
  loop rather than chosen.
- **The last cases are easier than the target.** Vesper and heart clear on 16 and 26% of
  boards for a player who breaks fevers, and on more for one who also grows cells.
- **On vesper, when to break decides whether it pays.** At 40.5° it is no better than never breaking.
- **Vaccines hardly change a weak player's odds.** With three of them the germs at the last stand cancel
  most of what they give, and a good player still wins nine later bodies in ten.
- **The throat still leaves energy over.** On day 2 no cell can be grown yet, and its winners finish
  with about 1,300. Winners of the other virus cases who grow their cells finish with 740 to 790.
- **The iPhone app is on TestFlight** and runs on a real iPhone. Its frame rate, heat and battery have not
  been measured.

## Prerequisites

Node 24 or later. No other toolchain is required for the web target.

## iOS

The native project lives in `ios/` and is committed. Capacitor is configured in
`capacitor.config.ts`: app id `com.brendankowitz.bodydefense`, `dist` as the web directory,
no WKWebView content inset since the app handles safe areas itself, and the paper background
colour for the launch screen. The Xcode project is iPhone only, portrait only, and targets
iOS 16. Safe-area insets use `env(safe-area-inset-top)` / `env(safe-area-inset-bottom)` (see
`src/theme/variables.css`, `--safe-top` / `--safe-bottom`) rather than a hardcoded status-bar
height, and `index.html` already declares `viewport-fit=cover`, which is required for those
`env()` values to resolve to anything other than `0px`.

`ios/App/App/public`, `capacitor.config.json`, `config.xml`, and the Cordova plugin folder
are generated by `cap sync` and stay out of git. After a web change:

```bash
npm ci
npm run cap:sync      # npm run build && npx cap sync ios
npx cap open ios      # opens the project in Xcode
```

A simulator build that does not need signing:

```bash
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug \
  -destination 'platform=iOS Simulator,name=iPhone 18 Pro' \
  -derivedDataPath ios/DerivedData \
  CODE_SIGNING_ALLOWED=NO
```

### TestFlight

The **TestFlight** workflow runs only from `main`, and only when started by hand from the Actions
tab. It uses the `testflight` environment. Store these secrets in that environment, not as
repository secrets:

- `APPLE_TEAM_ID`
- `APP_STORE_CONNECT_API_KEY`
- `APP_STORE_CONNECT_API_KEY_ID`
- `APP_STORE_CONNECT_ISSUER_ID`
- `BUILD_CERTIFICATE_BASE64`
- `BUILD_PROVISION_PROFILE_BASE64`
- `KEYCHAIN_PASSWORD`
- `P12_PASSWORD`

The workflow archives a Release build, exports a signed IPA, and uploads it with the App Store
Connect API key. The build number is the workflow run number and the attempt number, so re-running
a run does not repeat a build number. Local Xcode signing stays automatic.

### What has and has not been verified here

Verified:
- `npm run build` succeeds and produces the `dist/` directory Capacitor's `webDir` points at.
- The `--safe-top` / `--safe-bottom` custom properties survive the production build unmangled
  (the built CSS still contains the literal `env(safe-area-inset-top, 0px)` expressions) and
  resolve correctly: in a built, served copy of the app, overriding
  `:root { --safe-top: 59px; --safe-bottom: 34px; }` (simulating a notch and a home indicator)
  changed a test element's computed padding from `0px`/`0px` to `59px`/`34px`. This is a
  substitute for a device test, not equivalent to one.

The simulator run for this project is recorded on the pull request that adds `ios/`. The app
also runs on a real iPhone, from TestFlight. Its performance there under real gameplay load is unmeasured,
and so is whether progress survives an update.

## Deploying

The web target deploys to GitHub Pages from `main` via `.github/workflows/pages.yml`. The build
runs the same gate CI does before publishing, sets a base path for the project site, and copies
`index.html` to `404.html` so a deep link survives a hard refresh — Pages has no rewrite rules of
its own.

### On a Home Screen

Added to a phone's Home Screen, the site opens full screen with its own icon, always on the map.
`public/manifest.webmanifest` and the links in `index.html` do that. There is no service worker, so it
still needs a connection to open. iOS keeps its storage apart from Safari's, so a game begun in Safari
does not come along.

The icon is the game's own phagocyte. `npm run icons` draws it again from the same code as the
board, for the web and for the iPhone app; commit what it writes to `public/` and `ios/`. `npm run
portraits` does the same for the faces on the screens outside the board: run it when a character
changes. Set `CHROMIUM_PATH` to use a browser other than Playwright's own.
