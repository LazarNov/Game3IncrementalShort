# State of the project

Read this first.

## Where we stand (9 Dec 2026): put aside

The owners are making a short, paid incremental game (2 to 4 hours, no shop, a real ending). Two
hand actions were built as toys to find out which one is fun: this wrecking ball, and a cut that
splits crystals and sets off chains of shards. The owner played both and chose the cut. About
the ball, in their words:

> "I would move the wrecking ball one to game 3 repo and save until a later date since it doesnt
> seem like there is a logical way to end the round or something. The cutting one is much better."

So the ball is not rejected, it is waiting. The cut game is built in the repo
`LazarNov/Game2IncrementalShort`.

## What would have to be solved before a game is built on it

- **How a round ends.** This is the owner's reason for putting it aside. A site that is knocked
  down is over, but nothing in the toy says when the hand must stop or why the next round
  starts. Nothing was designed for it; any idea (a number of swings, a clock, a chain that
  wears out) is a proposal to put to the owners first.
- **The owner likes runs where you watch a lot and act little, and chain reactions.** The ball
  asks for more work of the hand than the cut does.
- **Next to other games.** Debt Demolition (Steam app 5619240, announced for 2027) is a
  demolition incremental where a wrecking ball is a late tool. No incremental was found where a
  weighted tool is the hand itself (checked 9 Dec 2026).

## The toy

The mouse is a hook; a heavy ball hangs from it on a chain and swings with real weight. It
breaks wood, brick, stone and glass by how hard it hits; blocks split into pieces or turn to
dust. Chain reactions: dynamite crates light with a short fuse and light each other, a row of
dominoes falls one after another, a chimney falls on the next house, a glass tower drops its
floors. The number on screen is how many things broke without a pause ("in one go").

Three stages stand in for upgrades (keys 1, 2, 3). Start: a small ball on a 3 m chain, low
sheds. Middle: a bigger ball, towers, a few crates. Late: a 1 m ball on a 5.8 m chain, a street
of towers with a dozen crates. New (R) makes another site; Sound and Calm are switches.

## Measured (rerun after any change: `npm run feel`)

9 Dec 2026, without a screen, one slow pass of the hand across each site.

| Stage | Still standing | Breaks | Blasts | Quiet after |
| --- | --- | --- | --- | --- |
| Start | 33–48% | 10–20 | 0–1 | about 4 s |
| Middle | 22–36% | about 50 | 3–4 | about 5 s |
| Late | 10–11% | 144–166 | 10–12 | about 6 s |

- The hand (`npm run feel -- hand`): the hook follows the mouse at up to 24 m/s; the ball loses
  0.4 of its speed per second to the air and much more while it is above the hook, so a quick
  move of the mouse never leaves it looping over the hook. A hard left-right swing for three
  seconds can still throw it over once: that is meant.
- Speed: the slowest physics step was about 3 ms. In a headless browser at 1600 × 900 the late
  stage held 60 frames a second.

## Open threads

- **Sound was never heard by a person.** It is made in code and was only checked for errors.
- **The start stage may be too weak to be fun.**
- **Touch.** Pointer events work with a finger; never tried on a phone.
- **Not published.** There is no Pages workflow here. To put it online, the owner turns on
  GitHub Pages for the repo and a workflow like the one in Game2IncrementalShort is added.
