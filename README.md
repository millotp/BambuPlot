# BambuPlot for the Bambu Lab A1

Turns a Bambu Lab A1 into a pen plotter. The original
[BambuPlot](https://github.com/Joep648/BambuPlot) is by [Joep648](https://github.com/Joep648), who shares it for free on
[MakerWorld](https://makerworld.com/en/models/2993044-bambuplot-free-pen-plotter-g-code-generator). This is a modified copy of
[version 1.1.0](https://joep648.github.io/BambuPlot/bambuplot-v1.1.0.html), set up for
[Monz's pen plotter conversion kit](https://makerworld.com/fr/models/3875604-bambu-lab-a1-a1-mini-pen-plotter-conversion-kit).

## Start

```sh
mise run dev
```

Then open <http://127.0.0.1:5300>.

This runs the page with Vite, on the Node.js and Yarn that [mise](https://mise.jdx.dev) installs. The page follows each change to the code.
Most changes keep the sheet; one to `src/plot/drawing.ts`, which holds it, clears it.

**Remove the background** sends the photo to `cutoff.millot.app`, the background removal of the millot.app sites, and needs their login.

The page is made with Bobine, the design system in the `millotdotapp` project: that project must be next to this folder.
The page needs internet access, because it loads Potrace and the fonts for filled text from the web.

## Plot

> **Warning:** always start a file with no pen in the holder. The printer homes by pushing the nozzle onto the bed, and
> a fitted pen would be pushed into it.

1. Cut an A4 sheet to 256 mm wide and lay it on its side (256 × 210 mm), lined up with the front edge of the bed. The page
   only accepts drawings that fit on this sheet. Hold it with a round 10 mm magnet on each corner, against both edges. The page marks where
   the pen must not go in red, and warns when a move crosses it: the magnets, and two areas in front of the back ones, where
   the nozzle, 28.5 mm behind the pen and about 2 mm above the bed, would hit them.
2. In BambuPlot, add your drawing. The page writes the G-code again after each change, then shows the lines as the pen will
   draw them, 0.4 mm wide. The bar under the sheet plays the plot.
3. Click **Open in Bambu Studio**. In Studio, choose **Send** from the menu next to **Print plate**. You can also
   download the `.gcode.3mf` file from **Download** and copy it to the SD card.
4. Start the file from the printer's screen, with no pen in the holder.
5. Wait until the head stops low over the middle of the bed and plays three rising notes (sound must be
   on in the printer's settings).
6. Put the 2.5 mm calibration block on the paper, rest the pen tip on it, and tighten the nut.
7. Take the block and your hands away before the 30 seconds end. A second sound comes 5 seconds before the head moves.

For several colours, select each layer in **Layers** and choose its pen. One file draws them all, lightest pen first, and
**Pen changes** lists when each change is due. At each change:

1. The printer pauses, beeps by itself, and waits for as long as you need.
2. Swap the holder for the one with the next pen. That pen must already be set to height, for example with the pen stand.
3. Take your hands away, then press **Resume**. The printer starts drawing at once.

With several pens, the `.gcode.3mf` file has a numbered pen list as its picture, and uses the layer number as the pen number:
during a change, layer 2 of 3 means fit pen 2. The printer has no known command to show free text.

To redo one colour, hide the other layers and generate again.

The pen follows the bed shape that the printer saved at its last bed levelling. To refresh it, run a normal print
with **Bed leveling** ticked, with the pen holder removed.

To check for play in the holder and the smallest text you can read, plot **Pens > Add the precision test**. Its left half
shows play. Its right half has the same words from 1.5 to 4 mm high, in three fonts.

To find how fast you can draw, plot **Pens > Add the speed test**: 16 blocks with the same shapes and words, from 3000 to 12000 mm/min
and from 2000 to 8000 mm/s², with the values written above each block. Look for wobbly lines after corners, rounded corners, faint lines
and shapes that don't close. The drawing speed is a setting; the drawing acceleration is 4000 mm/s², `usual` in `src/plot/gcode.ts`.

To check that the pens line up with each other, plot **Pens > Add the alignment test**. It uses Orange 54, Green 36,
Carmine 48, Ultramarine 32, Lilac 58 and Black 46. Each colour has one scale for X (left block) and one for Y (right block),
in the order above:

1. On a scale, find the coloured tick that lines up best with a black tick.
2. Count the ticks from the long middle tick to that one. Each tick is 0.1 mm, and the + or − at the end gives the direction.
   The middle tick means no shift.
3. If no tick lines up, the shift is over 1 mm: measure the gap between the two long middle ticks with a ruler.
4. In **Pens > Alignment**, add the result to the values of that pen. For example, +3 on the X scale adds 0.3 to X.

The test already includes the current values, so a second plot shows only what is left. If two plots with the same values give
different results, the holder doesn't seat the same way each time, and these values can't correct that.

### Smallest text

Make capitals **at least 2.5 mm high** with the 0.4 mm point 88 pens. On a real sheet, B and 8 closed up at 1.6 mm and 2 mm
was only just readable. The 2.5 mm is an estimate from that sheet: check it with the precision test.

The pen trails its movement by about 0.1 mm. So that letters stand on one line, BambuPlot starts each stroke of the
single-line font at the end that takes its stems down, and never cuts it. It does the same for SVG shapes inside a group of
class `lettering`, as in the drawing sheets.

## Drawings

`drawings/generate.py` makes six sheets of the Linart machine and the Omnimotion board, 240 × 170 mm, in Stabilo point 88 colours.
Text is at least 2.5 mm high, except the part names on the Omnimotion board: they are scaled with it, and most are too small to read.
The sheets are not in git. Make them once, and again after a change to the CAD or the board:

```sh
python3 drawings/generate.py               # all six
python3 drawings/generate.py omnimotion    # the board only
```

It needs the `linart` and `omnimotion` projects next to this folder, linart's Python environment and `kicad-cli`. Sheets 1
to 3 show the board from `linart/mechanics/assets/omnimotion_pcb.step`, so export that first. Dimensions, notes and
specifications are typed in `drawings/lib/`: check them when the design changes.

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

## Printed parts

`stl/` holds the whole pen mount, plus a stand to set pens away from the printer: print one of each part. Print them the way they load, with 0.2 mm
layers. Only `skadis_pen_bar.stl` needs supports.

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

The holder prints without supports, but its upper springs cross a 14 mm gap in the air. Print the bridges with the
part fan at full speed. Use 6 walls and 40% infill: a hollow frame flexes sideways.

Hold the holder's tube while you tighten the nut, so that you don't twist the springs.

### Pen stand

The stand sets a pen to height without the printer. Its flat top is exactly 56.00 mm above its floor: the distance from the
underside of the holder to the pen tip.

1. Lay the holder flat on the stand, nut up, over the hole, with the collet and nut loose.
2. Lower the pen, without its cap, until the tip rests on the bare floor. Don't put paper under it.
3. Press the holder flat on the stand and tighten the nut.

### Portable pen rack

The pens stand upright, and the back row is 28 mm higher, so the front of every holder shows its label.

1. Hold the pen upright with the label towards you, and lower the pen through the hole.
2. Let the hook on the back of the holder drop into its slot. To take a pen, lift it straight up.

Carry the rack by the openings in its ends, and keep it upright: the holders are not locked in. Capped pens fit too.

### Wall rack

Each bar holds three pens, with copies of the faceplate's slots. The pens lean 14 degrees, so two rows fit into each other.
Four bars hold 6 x 2 pens on 304 x 290 mm. The hooks need 5 mm of free space behind the board.

1. With no pens in the bar, push its three hooks into the SKÅDIS slots until the bar lies flat on the board.
2. Press the bar down 8 mm. The narrow tab clicks into a slot, and the bar then can't lift.
3. Clip the holders on as on the printer: push in, then slide down along the pen. To take one, slide it up 7 mm and pull it
   towards you. Hold the holder or its nut, not the pen.

Hang the next bar 160 mm to the side (four slots further in the same row) or 120 mm lower. To remove a bar, take the pens out,
pull the top of the tab towards you with a fingernail, and lift the bar.

## Changes from BambuPlot 1.1.0

- Only for the A1 with Monz's kit: every file homes without heating, waits 30 seconds for the first pen, pauses at each pen
  change until **Resume**, and turns the motors off at the end
- Homing without heating, and heaters switched off again after homing, around pauses and while drawing. No file can ask for heat: the page refuses to make it
- Pen calibration routine and values for the kit
- `.gcode.3mf` export and **Open in Bambu Studio**
- Photo tracing with Potrace and background removal
- Cartoon photos: flat colours mixed from 2 to 6 pens with spaced lines, and black outlines
- One file for all pen colours, with stops to change pens
- 3MF files saved by Bambu Studio, with a 3D preview you can turn to choose the view
- Fewer pen lifts and shorter pen-up travel: connected lines are drawn in one go, and all layers of a pen are planned together
- Fills that follow the shape, and more fill styles
- Pen precision test, speed test and pen alignment test, with a correction for each pen
- A new page, made with Bobine
- Drawing area limited to an A4 sheet at the front of the bed

## Code

| Path | Content |
| --- | --- |
| `index.html`, `src/main.tsx`, `src/app/` | The start of the page and its frame, in React with Bobine |
| `src/pages/` | One folder per page, with the parts only that page uses |
| `src/components/`, `src/hooks/`, `src/lib/` | What several folders share |
| `src/shapes/` | What makes lines: text, shapes, fills, SVG, photo tracing, 3D models and the test drawings |
| `src/plot/` | The drawing's layers, the pens, the pen's route and the G-code |
| `tests/` | Tests of the line order and of the files' temperatures |
| `vite.config.ts` | The local server: the page, the file for Bambu Studio, and the relay to `cutoff.millot.app` |
| `drawings/generate.py`, `drawings/lib/` | The scripts that make the drawing sheets |

Check and format the scripts in `drawings/` with [Ruff](https://docs.astral.sh/ruff/):

```sh
ruff check --fix .
ruff format .
```

After a change, run the tests, check the types and run Ruff:

```sh
mise run check
```

`tests/heat.test.ts` checks every command and setting in the files for anything that would heat the bed or the nozzle.

## Licences

BambuPlot and the kit belong to their authors. The kit is under a Standard Digital File License, for personal use only, so the
five parts of `stl/` that come from it are not in git: get the kit from
[Monz's page](https://makerworld.com/fr/models/3875604-bambu-lab-a1-a1-mini-pen-plotter-conversion-kit).
