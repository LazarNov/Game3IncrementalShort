# Wrecking ball (a toy, put aside) — notes for agents

One hand action as a toy: the mouse is a hook, a heavy ball swings from it on a chain and knocks
down what stands on a site; dynamite lights dynamite. There is no game around it, on purpose.
**It was put aside on 9 Dec 2026** by the owners (the makers of Everharvest Idle), who chose
another toy (a cut) to turn into their short incremental game. This repo keeps the ball for a
later date. TypeScript, Vue 3 (a thin shell), Vite, canvas 2D, Rapier 2D physics.

## What is current

- **Start with `docs/STATE.md`**: why it was put aside, in the owner's words, what was measured,
  and what would have to be solved before a game is built on it.
- **Do not build a game here unless the owners ask.** Their rule for this family of games: a plan
  first, a yes, then small steps.
- **The code is the only reference for how the toy works.**
  - `src/kit/`: `stage.ts` (canvas, frame loop, pointer, shake and slow motion), `audio.ts` (all
    sound is made in code, there are no sound files), `particles.ts`, `rng.ts`.
  - `src/toys/ball/`: `sim.ts` (rules and every number), `sites.ts` (what stands on a site),
    `view.ts` (drawing and sound).
  - `src/App.vue`: the start page and the strip of buttons. Nothing else is Vue.
- It came from the repo `LazarNov/Game2IncrementalShort` (commit `bf0048f`), where it sat next
  to the cut toy. The research behind both is in that repo, under `docs/research/`.

## Commands

```bash
npm run dev         # play locally
npm run typecheck
npm test            # Vitest
npm run build       # type-check and build to dist/
npm run feel        # every site without a screen: does it stand, what one pass knocks down
npm run feel -- hand   # how the ball answers a quick move, a hard swing and a steady sweep
npm run shots       # plays it in a real browser, saves pictures to shots/ (needs a built page
                    # served: npm run build && npx vite preview --port 4173)
```

Run typecheck, test and build before every commit. There is no automatic publishing here.

## Rules of the house

- **Rules know nothing of the screen.** `sim.ts` never touches the DOM, the clock, the sound or
  `Math.random` (chance comes from `makeRng(seed)`). It moves only through `step()` and leaves a
  list of events; `view.ts` turns events into particles, shake, slow motion and sound. That is
  what lets the tests and `npm run feel` play the very same toy as the hand.
- **Numbers in one place**: the top of `sim.ts` (`BALL_POWER`, `MATS`, `HAND`, …) and `sites.ts`.
- **Measure, do not guess.** After changing a number or a rule run `npm run feel` and compare
  with the table in `docs/STATE.md`. Then look at it and play it.
- **Check all three stages** (Start, Middle, Late: keys 1, 2, 3).
- **Limits that keep the frame rate**: at most `BODY_CAP` blocks; small pieces turn to dust
  instead of new bodies. Blocks start asleep so a big site costs nothing until it is hit.
- **Calm mode must stay whole**: the Calm button turns off shake, slow motion and the white
  flash (`feel.calm`). Any new effect of that kind must obey it.
- **Sound starts only after a click** (`getKit()?.resume()`); voices are gated (`kit.gate`).
- **Text diet.** Player text is a draft the owners rewrite by hand: short and plain.
- **Its own look.** Nothing the player sees or hears comes from Everharvest.
- **Do not copy a specific existing game** (its name, art, levels or look).
