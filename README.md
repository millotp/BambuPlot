# BambuPlot for the Bambu Lab A1

Turns a Bambu Lab A1 into a pen plotter: add text, shapes, photos, SVG files or 3D models, choose the pens, and send the
drawing to the printer with Bambu Studio.

![The Drawing page with a six-colour drawing of a string art machine](docs/screenshot.png)

- One file for all the pens: the printer pauses while you swap them
- Photos traced, shaded or turned into cartoons, with the background removed
- A preview of the real pen path, with the time each pen takes
- Nothing heats: neither the bed nor the nozzle
- Tests for the precision, speed and alignment of the pens

## Start

Use it at <https://bambuplot.millot.app>, or run it on your computer, which adds **Open in Bambu Studio**. Running it
needs [mise](https://mise.jdx.dev), and the `millotdotapp` project next to this folder for its design system, Bobine.

```sh
mise run dev
```

Then open <http://127.0.0.1:5300>.

## Plot

> **Warning:** always start a file with no pen in the holder. The printer homes by pushing the nozzle onto the bed,
> and a fitted pen would be pushed into it.

1. Cut an A4 sheet to 256 × 210 mm. Lay it against the front edge of the bed, with a round 10 mm magnet on each corner.
2. Add your drawing, and keep it out of the red areas: the pen or the nozzle would hit a magnet there.
3. Click **Open in Bambu Studio**, then choose **Send** in the menu next to **Print plate**. Or download the `.gcode.3mf`
   file and copy it to the SD card.
4. Turn the printer's sound on, and start the file on its screen. When the head stops low over the paper and plays three
   notes, put the 2.5 mm block on the paper, rest the pen tip on it and tighten the nut. Take the block and your hands
   away within 30 seconds: a second sound comes 5 seconds before the head moves.
5. At each pause, swap the pen for the next one, already set to height, and press **Resume**. It draws at once. The layer
   number on the screen is the number of the pen to fit, and the file's picture lists them.

To redo one colour, hide the other layers and send the file again.

Make text at least 2.5 mm high. [AGENTS.md](AGENTS.md) has all the details: settings, tests, printed parts and code.

## Credits

The original [BambuPlot](https://github.com/Joep648/BambuPlot) is by [Joep648](https://github.com/Joep648), who shares
it for free on [MakerWorld](https://makerworld.com/en/models/2993044-bambuplot-free-pen-plotter-g-code-generator). This
is a modified copy of version 1.1.0.

The pen holder is based on [Monz's pen plotter conversion
kit](https://makerworld.com/fr/models/3875604-bambu-lab-a1-a1-mini-pen-plotter-conversion-kit). Its licence is for
personal use only, so the parts that come from it are not in this repository. [LICENSE.md](LICENSE.md) says what covers
each part.
