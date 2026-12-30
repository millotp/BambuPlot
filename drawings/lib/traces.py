import os
import pickle
import re
from pathlib import Path

import numpy as np
from sheet import *

s = Path(os.environ["BOARD"]).read_text()
m = next(p for n, _, p in pickle.loads(Path("board3d.pkl").read_bytes()) if n == "PCB")[0]
x0, x1 = m[:, 0].min(), m[:, 0].max()
y0, y1 = -m[:, 1].max(), -m[:, 1].min()
print("board", (x1 - x0).round(2), (y1 - y0).round(2))
xy = lambda k, t: np.array([float(v) for v in re.search(rf"\({k} ([-\d.]+) ([-\d.]+)", t).groups()])
seg = [
    (
        re.search(r'layer "([^"]+)"', t)[1],
        float(re.search(r"width ([\d.]+)", t)[1]),
        re.search(r'net "([^"]*)"', t)[1],
        xy("start", t),
        xy("end", t),
    )
    for t in re.findall(r"\n\t\(segment\n(.*?)\n\t\)", s, re.DOTALL)
]
via = [
    (xy("at", t), float(re.search(r"size ([\d.]+)", t)[1])) for t in re.findall(r"\n\t\(via\n(.*?)\n\t\)", s, re.DOTALL)
]
K = 1.44
TIP = 0.4
W0 = (x1 - x0) * K
H0 = (y1 - y0) * K
S = Sheet()
for layer, pen, ox, flip, title in (
    ("F.Cu", "Carmine", 10, False, "FRONT COPPER"),
    ("B.Cu", "Ultramarine", 240 - 10 - W0, True, "BACK COPPER, SEEN FROM BELOW"),
):
    oy = 17
    T = lambda p, ox=ox, oy=oy, flip=flip: np.array(
        [ox + ((x1 - p[0]) if flip else (p[0] - x0)) * K, oy + (p[1] - y0) * K]
    )
    rings = []
    a = np.linspace(0, 2 * np.pi, 21)
    for p, z in via:
        c = T(p)
        rings.append(("Black", np.c_[c[0] + z / 2 * K * np.cos(a), c[1] + z / 2 * K * np.sin(a)]))
    thin, wide = [], []
    for l, w, n, p, q in seg:
        if l != layer:
            continue
        p, q = T(p), T(q)
        L = np.linalg.norm(q - p)
        if L < 1e-6:
            continue
        if w * K < 0.62:
            thin.append((n, np.array([p, q])))
            continue
        k = int(np.ceil((w * K - TIP) / TIP)) + 1
        nrm = np.array([-(q - p)[1], (q - p)[0]]) / L  # wide track: side-by-side pen lines
        wide += [
            (pen, np.array([p + nrm * o, q + nrm * o])) for o in np.linspace(-(w * K - TIP) / 2, (w * K - TIP) / 2, k)
        ]
    st = wide + [(pen, q) for _, q in chain(thin)]
    S.st += rings + sub(declutter(st, gap=0.19, minlen=0.3, bridge=0.5, grow=0.15), rings)
    r = 1 * K
    c = [(ox + W0 - r, oy + r, -90), (ox + W0 - r, oy + H0 - r, 0), (ox + r, oy + H0 - r, 90), (ox + r, oy + r, 180)]
    o = [
        (cx + r * np.cos(np.radians(g + b)), cy + r * np.sin(np.radians(g + b)))
        for cx, cy, g in c
        for b in range(0, 91, 15)
    ]
    S.line("Black", *o, o[0])
    S.text(ox + W0 / 2, 13.6, title, 2.6, "Black", "m")
    print(layer, sum(l == layer for l, *_ in seg), "tracks", len(via), "vias")
S.frame("OMNIMOTION", "PCB TRACES AND VIAS, REV B", "1.44:1", "6/6")
S.text(9, 146, "NOTES", 3)
for i, t in enumerate(
    [
        "1. FRONT AND BACK TRACKS OF A 4-LAYER BOARD",
        f"2. CIRCLES: {len(via)} VIAS",
        "3. COPPER POURS, PADS AND INNER LAYERS NOT SHOWN",
    ]
):
    S.text(9, 151 + i * 4.5, t)
S.save("sheet_traces.svg")
