#!/usr/bin/env python3
"""Generates the pen drawings in this folder from the current CAD and board files.

    python3 generate.py               # all six sheets
    python3 generate.py omnimotion    # sheets 4 to 6, from the KiCad board
    python3 generate.py linart        # sheets 1 to 3, from the machine's CAD

Needs the linart and omnimotion projects next to bambuplot, linart's Python environment (build/venv) and kicad-cli.
Both projects are only read. The sheets are replaced only when all the requested ones were made.
"""

import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEV = HERE.parent.parent
LINART, OMNIMOTION = DEV / "linart", DEV / "omnimotion"
PYTHON = LINART / "build/venv/bin/python"
BOARD = OMNIMOTION / "hardware/kicad/omnimotion.kicad_pcb"
MODELS = OMNIMOTION / "hardware/build/3dmodels"
LAYERS = ["Edge.Cuts", "F.Silkscreen", "F.Fab", "F.Mask"]
SHEETS = {
    "linart": {"iso": "1_linart_general_view", "top": "2_linart_plan", "front": "3_linart_elevation"},
    "omnimotion": {"board": "4_omnimotion_board", "board_iso": "5_omnimotion_3d_view", "traces": "6_omnimotion_traces"},
}


def together(work, env, *commands):
    """Runs the commands at the same time; stops the program with the output of the first that fails."""
    running = []
    for command in commands:
        log = tempfile.TemporaryFile("w+", dir=work)  # noqa: SIM115 - closed when the program ends
        running.append(
            (command, log, subprocess.Popen(list(map(str, command)), cwd=work, env=env, stdout=log, stderr=log))
        )
    failed = [(command, log) for command, log, process in running if process.wait()]
    if failed:
        command, log = failed[0]
        log.seek(0)
        sys.exit(f"{log.read()[-3000:]}\nfailed: {' '.join(map(str, command))}\nNo sheet was changed.")


def main():
    wanted = sys.argv[1:] or list(SHEETS)
    if set(wanted) - set(SHEETS):
        sys.exit(__doc__)
    for path in (PYTHON, BOARD):
        if not path.exists():
            sys.exit(f"missing: {path}")
    models = MODELS if MODELS.exists() else Path("/usr/share/kicad/3dmodels")
    env = {
        **os.environ,
        "BOARD": str(BOARD),
        "KICAD10_3DMODEL_DIR": str(models),
        "PYTHONDONTWRITEBYTECODE": "1",
        "PYTHONPATH": f"{HERE / 'lib'}:{LINART / 'mechanics'}",
    }
    script = lambda name, *args: [PYTHON, HERE / "lib" / name, *args]
    with tempfile.TemporaryDirectory() as work:
        run = lambda *commands: together(work, env, *commands)
        if "omnimotion" in wanted:
            print("omnimotion: exporting the board", flush=True)
            run(
                ["kicad-cli", "pcb", "export", "step", "--force", "--no-dnp", "-o", "board.step", BOARD],
                *(
                    [
                        "kicad-cli",
                        "pcb",
                        "export",
                        "svg",
                        "--mode-single",
                        "--layers",
                        layer,
                        "--exclude-drawing-sheet",
                        "--page-size-mode",
                        "2",
                        "--black-and-white",
                        "-o",
                        f"{layer}.svg",
                        BOARD,
                    ]
                    for layer in LAYERS
                ),
            )
            print("omnimotion: finding visible edges, drawing", flush=True)
            run(script("board_edges.py"))
            run(script("board.py"), script("board_iso.py"), script("traces.py"))
        if "linart" in wanted:
            print("linart: finding visible edges (about a minute)", flush=True)
            run(script("hlr.py"))
            print("linart: drawing", flush=True)
            run(*(script("linart.py", view) for view in SHEETS["linart"]))
        for project in wanted:
            for sheet, name in SHEETS[project].items():
                shutil.copyfile(Path(work) / f"sheet_{sheet}.svg", HERE / f"{name}.svg")
                print(f"{name}.svg")


if __name__ == "__main__":
    main()
