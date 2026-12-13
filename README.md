# The Cat Is Innocent

[![make.fun](https://make.fun/badge/u-ikancesi-one-image-the-cat-is-innocent-12088b7c.svg)](https://make.fun/bounty/u-ikancesi-one-image-the-cat-is-innocent-12088b7c?utm_source=github&utm_medium=readme&utm_campaign=u-ikancesi-one-image-the-cat-is-innocent-12088b7c)
[![rank](https://make.fun/badge/u-ikancesi-one-image-the-cat-is-innocent-12088b7c/cholick0/cat-is-innocent/rank.svg)](https://make.fun/bounty/u-ikancesi-one-image-the-cat-is-innocent-12088b7c/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-ikancesi-one-image-the-cat-is-innocent-12088b7c)
[![reward](https://make.fun/badge/u-ikancesi-one-image-the-cat-is-innocent-12088b7c/cholick0/cat-is-innocent/reward.svg)](https://make.fun/bounty/u-ikancesi-one-image-the-cat-is-innocent-12088b7c?utm_source=github&utm_medium=readme&utm_campaign=u-ikancesi-one-image-the-cat-is-innocent-12088b7c)

A make.fun bounty entry for
[One Image: The Cat Is Innocent](https://make.fun/bounty/u-ikancesi-one-image-the-cat-is-innocent-12088b7c).

One frame, one clue: a cat sits perfectly composed — eyes serenely
closed, chin up, paws pressed neatly together, tail curled just so —
while its head is still inside the goldfish bowl. The water is up to
its nose, the goldfish is swimming beside its cheek staring at it,
drips fall from the rim, and a trail of wet pawprints leads across
the floor to the puddle under the suspect. The cat, clearly, has
never done anything wrong in its life.

## How it works

`main.ts` draws the whole scene with flat signed-distance shapes
(circles, ellipses, capsules, triangles) painted in order with
one-pixel anti-aliasing taken from the distance field, then encodes a
1024×1024 PNG by hand. It uses only the Node standard library
(`node:fs`, `node:path`, `node:zlib`) — no image libraries — and is
fully deterministic: every run writes byte-identical output.

## Run

```sh
node main.ts            # writes /output/entry.png
MAKEFUN_OUTPUT_DIR=out node main.ts   # writes out/entry.png locally
```

Requires Node 22.18 or later (runs TypeScript as-is).
