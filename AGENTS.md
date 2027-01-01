# BambuPlot: agent notes

BambuPlot turns a Bambu Lab A1 into a pen plotter. It is a web page, in TypeScript and React, that makes G-code.
`README.md` is for people and stays short; every detail is here. Keep only what is true now, in one place, and update it
in the same change as the code.

## Rules

- **Nothing may heat.** Plotting needs no heat, and a warm bed warps the paper. The A1 turns its heaters on by itself,
  so `gcode.ts` switches them off at the start, between homing steps, around each wait and while drawing. `assertNoHeat`
  refuses a file that asks for heat, and `tests/heat.test.ts` checks every command and temperature setting. Never weaken
  either.
- **One machine, no options.** The A1, the spring holder, A4 paper cut to 256 × 210 mm, homing at the start, a pause at
  each pen change and motors off at the end are fixed in the code. Do not add settings or other printers.
- **No arcs** (G2, G3), no plain G28 (it warms the nozzle), and no pause before the first pen: a pause may park the
  head.
- **Bobine** is the design system, `@millotp/bobine` on npm. Use its components and follow the `AGENTS.md` of the package;
  do not edit it from here.
- Do not commit the kit's five parts in `stl/` (see Printed parts), nor the generated `drawings/*.svg`.

## Commands

| Command | Use |
| --- | --- |
| `mise run dev` | Serves the page on <http://127.0.0.1:5300>, updated live |
| `mise run check` | Everything to run before a push: types, tests, build, Ruff |
| `ruff check --fix . && ruff format .` | Fixes and formats the scripts in `drawings/`, the only Python |

Most changes keep the sheet; one to `src/plot/drawing.ts`, which holds it,
clears it. The address must stay 127.0.0.1:5300, because the browser keeps the settings and the handwriting for that
address.

## Code

| Path | Content |
| --- | --- |
| `index.html`, `src/main.tsx`, `src/app/` | The start of the page and its frame, in React with Bobine |
| `src/pages/` | One folder per page, with the parts only that page uses |
| `src/components/`, `src/hooks/`, `src/lib/` | What several folders share |
| `src/shapes/` | What makes lines: text, shapes, fills, SVG, photo tracing, 3D models and the test drawings |
| `src/plot/` | The drawing's layers, the pens, the pen's route and the G-code |
| `server/` | The server that passes a file to Bambu Studio, and its systemd unit on the Raspberry Pi |
| `tests/` | Tests of the pens' route, lettering, pen mixing, times, magnets, heating and the server |
| `vite.config.ts` | The local server: the page, the code of `server/`, and the relay to `cutoff.millot.app` |
| `drawings/generate.py`, `drawings/lib/` | The scripts that make the drawing sheets |

Coordinates on the sheet are in mm: x as on the bed, y downwards from the back of the bed. The G-code holds nozzle
positions, and the pen is `PEN_OFFSET_Y` in front of the nozzle. `toCanvas` in `gcode.ts` turns a nozzle position into
where that pen draws.

The preview, the times and the magnet warning are read back from the G-code itself (`gcode-parse.ts`), so they show what
the printer will run.

### The G-code

- Pens are used lightest first (`lightestFirst`), so that a dark pen never drags wet ink into a light one.
- All layers of a pen are planned together. Items with `keepOrder` keep their order and direction: the tests need that.
  `Item.speeds` gives their paths a speed of their own.
- Lines closer than `joinGap` are linked without a lift. Hops under `HOP_MM` lift less, but at least 1 mm above the
  paper: lower hops smudged.
- The first pen has a timed wait of 30 seconds at a set height. Between pens, `M400 U1` waits for **Resume**; the
  printer beeps by itself.
- The A1 has no buzzer: `M1006` plays the notes on the motors. The screen can't show free text, so with several pens the
  file has a numbered pen list as its picture, and uses the layer number as the pen number.
- `G29.2 S1` follows the bed shape saved by the last bed levelling. To refresh it, run a normal print with **Bed
  leveling** ticked and the pen holder removed.
- The drawing acceleration is `usual` in `gcode.ts`; the drawing speed is a setting.
- Bambu Studio only treats a 3MF file as sliced if it holds no 3D model: `a1-template.ts` is a sliced plate without one.

### Times

`gcode-parse.ts` computes each move from the A1's jerk and acceleration limits. `BEFORE_FIRST_PEN` and `PEN_CHANGE` add
the waits. The total was fitted to one real plot, 7 min 36 s with 6 pens; how it divides between the two waits is a
guess.

### Magnets

A round 10 mm magnet, 2 mm thick or more, holds each corner of the paper. `magnets.ts` marks six areas: the four
magnets, and two in front of the back ones where the nozzle, about 2 mm above the bed, would hit them. The lifted pen
counts too: its tip is only about 1.5 mm above the paper. The page warns but still makes the file. It does not know the
moves the printer makes by itself, when it homes or parks for a pause.

### The local server

`vite.config.ts` runs the code of `server/` at `/studio`, without a login, and relays `/cutoff/` and `/_gate/` to
`cutoff.millot.app`, which removes backgrounds behind the login of the millot.app sites. Only requests from the page
itself are accepted.

### Open in Bambu Studio

Studio downloads the file itself, from the address in a `bambustudio://` link. The page sends it to `server/server.ts`,
which keeps the last 4 files, of 50 MB at most, in memory for 10 minutes. The hosted page uses
`https://bambuplot-api.millot.app`, on the Raspberry Pi, port 5310. Sending needs the login; downloading does not,
because Studio has no session, so the address has a random part. Caddy's rules for it are in
`../millotdotapp/gate/sites/bambuplot-api.caddy`. The server has no dependencies: GitHub tests it, then the Pi installs
it, and neither can count on the private `millotdotapp` packages.

### The hosted page

Vercel builds every push to `main` for <https://bambuplot.millot.app>, as `vercel.json` says.
The hosted page calls `cutoff.millot.app` and `bambuplot-api.millot.app` directly
(`import.meta.env.DEV` decides). A new outside address must be added to the Content-Security-Policy in `vercel.json`, which the local server does not send.

The page needs internet access: it loads Potrace and the fonts for filled text from the web.

## Smallest text

Make capitals **at least 2.5 mm high** with the 0.4 mm point 88 pens. On a real sheet, B and 8 closed up at 1.6 mm and 2
mm was only just readable. The 2.5 mm is an estimate from that sheet: check it with the precision test.

The pen trails its movement by about 0.1 mm. So that letters stand on one line, BambuPlot starts each stroke of the
single-line font at the end that takes its stems down, and never cuts it. It does the same for SVG shapes inside a group
of class `lettering`, as in the drawing sheets.

## Main settings

These are the defaults, in the **Pens** page. Settings saved before version 15 of the page are ignored.

| Setting | Default | Change it when |
| --- | --- | --- |
| Height, drawing | 2.2 mm | Lines are faint (lower by 0.1) or too heavy (raise by 0.1) |
| Height, lifted | 4 mm | The pen touches the paper between lines (raise) |
| Alignment | Measured, 5 pens | The alignment test shows a shift, or you change a holder |
| Speed, drawing | 6000 mm/min | Lines skip or corners wobble (lower) |
| Stay down across gaps up to | 0.3 mm | Small gaps fill with ink (lower), or the pen lifts too often (raise) |
| Acceleration, pen lifted | 1000 mm/s² | Pen-up moves jolt the printer (lower) |

The colours in `PENS` are measured from the caps in Stabilo's product photos, not from ink.

## Tests to plot

All three are on the **Pens** page. Do not resize or turn them.

- **Precision test:** its left half shows play in the holder. Its right half has the same words from 1.5 to 4 mm high,
  in three fonts.
- **Speed test:** 16 blocks with the same shapes and words, from 3000 to 12000 mm/min and from 2000 to 8000 mm/s².
  Everything in a block, its values too, is drawn at the values written above it. Look for wobbly lines after corners,
  rounded corners, faint lines and shapes that don't close. Letters and small shapes are too short to reach the higher
  speeds: judge those on the long lines.
- **Alignment test:** shows how far each pen lands from Black 46.

### Reading the alignment test

The test uses Orange 54, Green 36, Carmine 48, Ultramarine 32, Lilac 58 and Black 46. Each colour has one scale for X
(left block) and one for Y (right block), in the order above:

1. On a scale, find the coloured tick that lines up best with a black tick.
2. Count the ticks from the long middle tick to that one. Each tick is 0.1 mm, and the + or − at the end gives the
   direction. The middle tick means no shift.
3. If no tick lines up, the shift is over 1 mm: measure the gap between the two long middle ticks with a ruler.
4. In **Pens > Alignment**, add the result to the values of that pen. For example, +3 on the X scale adds 0.3 to X.

The test already includes the current values, so a second plot shows only what is left. If two plots with the same
values give different results, the holder doesn't seat the same way each time, and these values can't correct that.

## Drawings

`drawings/generate.py` makes six sheets of the Linart machine and the Omnimotion board, 240 × 170 mm, in Stabilo point
88 colours. At that size their frame takes the nozzle over the two back magnets: narrow them to 234 mm on the sheet, or
move the magnets. Text is at least 2.5 mm high, except the part names on the Omnimotion board: they are scaled with it,
and most are too small to read. The sheets are not in git. Make them once, and again after a change to the CAD or the
board:

```sh
python3 drawings/generate.py               # all six
python3 drawings/generate.py omnimotion    # the board only
```

It needs the `linart` and `omnimotion` projects next to this folder, linart's Python environment and `kicad-cli`. Sheets
1 to 3 show the board from `linart/mechanics/assets/omnimotion_pcb.step`, so export that first. Dimensions, notes and
specifications are typed in `drawings/lib/`: check them when the design changes.

## Printed parts

`stl/` holds the whole pen mount, plus a stand to set pens away from the printer: print one of each part. Print them the
way they load, with 0.2 mm layers. Only `skadis_pen_bar.stl` needs supports.

| File | Use |
| --- | --- |
| `calibration_block.stl` | 2.5 mm block that sets the pen height. From the kit, not in git |
| `nut.stl` | Nut that tightens the collet on the pen. From the kit, not in git |
| `collet_9mm.stl` | Collet for the Stabilo point 88. From the kit, not in git |
| `faceplate.stl` | Faceplate that the holder locks into tightly. From the kit, not in git |
| `holder_flex.stl` | Holder on leaf springs. Locks tightly into `faceplate.stl`; the pen presses about 60 g (calculated). Has an opening for the extruder shaft. From the kit, not in git |
| `pen_stand.stl` | Stand to set a pen to height without the printer |
| `skadis_pen_bar.stl` | IKEA SKÅDIS bar for three pens in their holders, in one piece. Print it as it loads, hooks up, **with supports on**, once per three pens |
| `pen_rack_portable.stl` | Rack for 12 pens in their holders, two steps of six, to stand on a table. Print it as it loads, on its back, without supports: about 4 hours and 110 g |

The holder prints without supports, but its upper springs cross a 14 mm gap in the air. Print the bridges with the part
fan at full speed. Use 6 walls and 40% infill: a hollow frame flexes sideways.

Hold the holder's tube while you tighten the nut, so that you don't twist the springs.

### Pen stand

The stand sets a pen to height without the printer. Its flat top is exactly 56.00 mm above its floor: the distance from
the underside of the holder to the pen tip.

1. Lay the holder flat on the stand, nut up, over the hole, with the collet and nut loose.
2. Lower the pen, without its cap, until the tip rests on the bare floor. Don't put paper under it.
3. Press the holder flat on the stand and tighten the nut.

### Portable pen rack

The pens stand upright, and the back row is 28 mm higher, so the front of every holder shows its label.

1. Hold the pen upright with the label towards you, and lower the pen through the hole.
2. Let the hook on the back of the holder drop into its slot. To take a pen, lift it straight up.

Carry the rack by the openings in its ends, and keep it upright: the holders are not locked in. Capped pens fit too.

### Wall rack

Each bar holds three pens, with copies of the faceplate's slots. The pens lean 14 degrees, so two rows fit into each
other. Four bars hold 6 x 2 pens on 304 x 290 mm. The hooks need 5 mm of free space behind the board.

1. With no pens in the bar, push its three hooks into the SKÅDIS slots until the bar lies flat on the board.
2. Press the bar down 8 mm. The narrow tab clicks into a slot, and the bar then can't lift.
3. Clip the holders on as on the printer: push in, then slide down along the pen. To take one, slide it up 7 mm and pull
   it towards you. Hold the holder or its nut, not the pen.

Hang the next bar 160 mm to the side (four slots further in the same row) or 120 mm lower. To remove a bar, take the
pens out, pull the top of the tab towards you with a fingernail, and lift the bar.

## Licences

See `LICENSE.md`. The five parts of `stl/` that come from Monz's kit are ignored by git.
