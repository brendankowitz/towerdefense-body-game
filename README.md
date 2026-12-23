<div align="center">

# Body Defense

**A tower defence played inside the human body.**
Cuts, flu, food poisoning — you place the cells and hold the region.

[**▶ Play it**](https://brendankowitz.github.io/towerdefense-body-game/) · Ionic React · PixiJS · Capacitor

</div>

---

<div align="center">
<img src="docs/screenshots/fever.png" width="24%" alt="A fever at its height: the board glows orange, phagocytes inhale germs, and the big button offers energy for breaking the fever" />
<img src="docs/screenshots/mutation.png" width="24%" alt="Between waves, a choice of one mutation out of three" />
<img src="docs/screenshots/patients.png" width="24%" alt="Choosing whose body to defend: an ordinary body, a marathoner, a toddler or a grandparent" />
<img src="docs/screenshots/map-immune.png" width="24%" alt="The body map on day 6: three regions held, and a hand and a foot under attack" />
</div>

---

## The game

Pathogens walk a vessel. You have five junctions to defend it from, a budget you earn by killing
things, and five pips of tissue between the infection and the heart.

**Every kill raises the fever.** A hotter body fights faster, and past 41° it starts to burn its own
tissue. Break the fever and it pays you energy and slows every germ for a few seconds, more the
hotter you let it get, but your cells go back to their normal pace. When to let go is the
decision each wave asks for.

**Every wave you hold but the last offers three mutations, and you keep one** for the rest of the case: phagocytes
that hold twice as much, tagged germs that burst when they die, a broken fever that hurts everything
on the board. There are thirty, and you are only offered ones that suit the cells you have placed.
The germs get tougher each wave too.

**A run is one body.** Hold all ten regions and it is won; lose the heart and it is over. Each case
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

Two of them can be **grown** into a named form — a phagocyte into a macrophage — and each
is a trade rather than an upgrade. The macrophage bites harder, reaches further and has twice the
appetite, but rests more than twice as long and costs more than twice as much — so per energy
the plain phagocyte is nearly twice as efficient against a stream, and the macrophage earns its
place on the big armoured bodies. That is roughly what macrophages actually do.

Clearing a strain's cases teaches the body that strain, and at 3 of 3 it has the vaccine for the rest
of the run. The next body starts without it.

<div align="center">
<img src="docs/screenshots/map.png" width="24%" alt="The body map on day 1: a figure with its regions marked, and the forearm under attack" />
<img src="docs/screenshots/brief.png" width="24%" alt="The case brief for a deep cut, listing what is coming and the ways to stop it" />
<img src="docs/screenshots/fight-build.png" width="24%" alt="The build phase, with a cell in place and the reach previewed at every open junction" />
<img src="docs/screenshots/fight-wave.png" width="24%" alt="A wave in progress, with antibodies aiming at staph in the vessel" />
</div>
<div align="center">
<img src="docs/screenshots/keep.png" width="24%" alt="A case won, with a choice of which of its mutations to keep for this body" />
<img src="docs/screenshots/immunity.png" width="24%" alt="The immunity screen, tracking progress toward each vaccine" />
<img src="docs/screenshots/season.png" width="24%" alt="The season screen, with the cases under attack and the vaccination schedule" />
</div>

## Running it

```bash
npm ci
npm run dev        # http://localhost:5173
```

```bash
npm run verify     # lint, both typechecks, 1,203 unit tests, production build
npm run test:e2e   # 57 Playwright specs against the built app, in Chromium and WebKit
npm run sweep      # plays every affordable board through the real simulation (~15 min)
npm run sweep:maturation   # the same boards again under three maturation policies (over an hour)

# the game as shipped, with the fever and the draft, on 200 random boards a case (~2 min)
npx vitest run --config tests/sweep/vitest.heat.config.ts heat.sweep

# whole runs of it, for one patient; RUN_PLAYER=weak plays them badly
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
is doing, and never writes to the simulation. The dock's portraits are printed from the same figures,
and the sound is synthesised with Web Audio. There are no image or audio files to load.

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
| forearm | 18.1% | 12.4% | sinus | 33.9% | 11.9% |
| throat | 10.2% | 3.3% | bronchitis | 10.7% | 4.8% |
| stomach | 6.5% | 1.8% | relapse | 15.8% | 8.5% |
| hand | 11.6% | 6.1% | vesper | 14.0% | 19.8% |
| blister | 4.7% | 3.4% | heart | 19.6% | 24.5% |
| measles | 5.8% | 2.3% | | | |

The target is 5–15%. The forearm is easier on purpose: a new body starts there, and it is where a
player learns the fever. Sinus is easier than it should be for a player who breaks fevers, because
breaking one also calms its allergy.

Whole runs are measured too. In the patients sweep, a player who brings a good board and breaks
fevers wins every run, in 17 to 20 fights; one who places cells at random and never breaks a fever
wins about a quarter of them.

## Layout

```
src/game/      the simulation — pure, deterministic, no DOM
  content/     defenders, pathogens, cases, patients, mutations, vaccines, maturation, rules — all tunable data
  systems/     spawn, movement, targeting, damage, hazards, economy, deaths, heat
src/render/    PixiJS board — pooled sprites cut from one sheet painted in code
  art/         every shape and colour the characters are made of
  acting/      who is doing what, worked out from how the state changed
src/app/       Ionic React shell, six screens, HUD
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

Every day of the season adds something. Days 1–4 open the dock a cell at a time; days 5 and 7 open
the two matured forms; the rest bring a rule or a strain. No two of the ten boards enter and leave
by the same pair of edges — a limb the vessel crosses, a sac that goes in and comes back out, a
coil, a climb. Both of those were findings before they were features:
`docs/superpowers/reviews/2026-07-31-season-shape-review.md` measured a season that had neither.

`docs/superpowers/` carries the design spec, the implementation plan, a holistic review of the
finished codebase, the case-rules design the ten cases were built from, and a review of what the
first seven boards had in common.

## Known and open

- **Poison stacks per enemy in range**, and that was never a decision — it is emergent from a
  loop rather than chosen.
- **Maturing has not been measured with the fever on.** `npm run sweep:maturation` plays without it,
  and the main gate still measures a player who never grows.
- **Breaking a fever is not worth it on vesper and heart.** The player above who never breaks one
  clears both more often.
- **Sinus is too easy for a player who breaks fevers**, at about twice the top of the target.
- **Late energy has too little to buy.** Once five junctions are full, winners of the virus cases
  finish with 1,200 to 1,400 unspent.
- **iOS is configured but unverified** — see below.

## Prerequisites

Node 24 or later. No other toolchain is required for the web target.

## iOS

Capacitor is configured (`capacitor.config.ts`: app id, name, `dist` as the web directory,
portrait orientation via Xcode's Info.plist setting below, no WKWebView content inset since the
app handles safe areas itself, and the paper background colour for the launch screen). Safe-area
insets use `env(safe-area-inset-top)` / `env(safe-area-inset-bottom)` (see
`src/theme/variables.css`, `--safe-top` / `--safe-bottom`) rather than a hardcoded status-bar
height, and `index.html` already declares `viewport-fit=cover`, which is required for those
`env()` values to resolve to anything other than `0px`.

**This repository was developed on Windows. `npx cap add ios` requires macOS and Xcode, so the
native iOS project has never been generated, opened, built, or run here.** On a Mac:

```bash
npm ci
npm run build
npx cap add ios       # once, generates ios/ — requires Xcode
npm run cap:sync      # npm run build && npx cap sync ios, repeat after any web change
npx cap open ios      # opens the generated project in Xcode
```

Then, in Xcode: set the deployment target to iOS 16 or later, and add to
`ios/App/App/Info.plist`:

```xml
<key>UISupportedInterfaceOrientations</key>
<array>
  <string>UIInterfaceOrientationPortrait</string>
</array>
```

`ios/` (and `android/`) are gitignored — they are generated output, not source of truth, and are
regenerated by `npx cap add ios` on whichever machine builds them.

### What has and has not been verified here

Verified on Windows:
- `npm run build` succeeds and produces the `dist/` directory Capacitor's `webDir` points at.
- `npx cap sync ios` correctly refuses to run without a native project (`ios platform has not
  been added yet`), which is expected — there is no `ios/` directory on this machine.
- The `--safe-top` / `--safe-bottom` custom properties survive the production build unmangled
  (the built CSS still contains the literal `env(safe-area-inset-top, 0px)` expressions) and
  resolve correctly: in a built, served copy of the app, overriding
  `:root { --safe-top: 59px; --safe-bottom: 34px; }` (simulating a notch and a home indicator)
  changed a test element's computed padding from `0px`/`0px` to `59px`/`34px`. This is a
  substitute for a device test, not equivalent to one.

Not verified, and not verifiable without a Mac:
- The Xcode project has never been generated, opened, or built.
- No simulator or physical device has run this app.
- WKWebView rendering performance under real gameplay load is unmeasured.
- Capacitor `Preferences` persistence has only been exercised through its web (`localStorage`)
  fallback; the native bridge is untested.

## Deploying

The web target deploys to GitHub Pages from `main` via `.github/workflows/pages.yml`. The build
runs the same gate CI does before publishing, sets a base path for the project site, and copies
`index.html` to `404.html` so a deep link survives a hard refresh — Pages has no rewrite rules of
its own.
