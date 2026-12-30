import re
from pathlib import Path

import numpy as np
from sheet import *

K = 1.62
OX, OY = 20, 14
T = lambda q: np.c_[OX + q[:, 0] * K, OY + q[:, 1] * K]


def load(layer):
    """(kind, points, closed) of a KiCad SVG layer; text strokes are tagged 'text'"""
    s = Path(layer + ".svg").read_text()
    out = []
    txt = [m.span() for m in re.finditer(r'<g class="stroked-text">.*?</g>', s, re.DOTALL)]
    import bisect

    st = [a for a, _ in txt]

    def intext(i):
        j = bisect.bisect(st, i) - 1
        return j + 1 if j >= 0 and i < txt[j][1] else 0

    for m in re.finditer(r'<path[^>]*?\bd="([^"]+)"', s):
        tag = f"text{intext(m.start())}" if intext(m.start()) else "line"
        for sub in re.split(r"(?=M)", m[1]):
            tok = re.findall(r"[MLAHVCZz]|-?\d+\.?\d*(?:e-?\d+)?", sub)
            pts = []
            i = 0
            c = None
            while i < len(tok):
                if tok[i].isalpha():
                    c = tok[i]
                    i += 1
                if c in "Zz":
                    pts.append(pts[0]) if pts else None
                    c = None if i >= len(tok) else c
                    continue
                if i >= len(tok):
                    break
                if c in "ML":
                    pts.append((float(tok[i]), float(tok[i + 1])))
                    i += 2
                elif c == "A":
                    rx, _, _, la, sw, x, y = map(float, tok[i : i + 7])
                    i += 7
                    p0 = np.array(pts[-1])
                    p1 = np.array([x, y])
                    h = (p1 - p0) / 2
                    d = np.linalg.norm(h)
                    if d < 1e-6:
                        continue
                    rr = max(rx, d)
                    n = np.array([-h[1], h[0]]) / d * np.sqrt(max(0, rr * rr - d * d))
                    cc = p0 + h + (n if la != sw else -n)
                    a0 = np.arctan2(*(p0 - cc)[::-1])
                    a1 = np.arctan2(*(p1 - cc)[::-1])
                    if sw and a1 < a0:
                        a1 += 2 * np.pi
                    if not sw and a1 > a0:
                        a1 -= 2 * np.pi
                    pts += [tuple(cc + rr * np.array([np.cos(a), np.sin(a)])) for a in np.linspace(a0, a1, 14)[1:]]
                else:
                    raise SystemExit("path command " + str(c))
            if len(pts) > 1:
                out.append((tag, np.array(pts)))
    a = np.linspace(0, 2 * np.pi, 25)
    for m in re.finditer(r'<circle cx="([\d.-]+)" cy="([\d.-]+)" r="([\d.-]+)"', s):
        x, y, r = map(float, m.groups())
        out.append(("circle", np.c_[x + r * np.cos(a), y + r * np.sin(a)]))
    return out


S = Sheet()
L = lambda q: np.linalg.norm(np.diff(q, axis=0), axis=1).sum()
edge = [("Black", q) for _, q in chain([("e", T(q)) for _, q in load("Edge.Cuts")])]
silk = [(t, T(q)) for t, q in load("F.Silkscreen")]
fab = [(t, T(q)) for t, q in load("F.Fab")]
mask = [(t, T(q)) for t, q in load("F.Mask")]
print({n: len(v) for n, v in {"edge": edge, "silk": silk, "fab": fab, "mask": mask}.items()})
words = {}
for t, q in silk:
    if t.startswith("text"):
        words.setdefault(t, []).append(q)
boxes = {t: (np.vstack(w).min(0), np.vstack(w).max(0)) for t, w in words.items()}
txt = []
gap = 0.75  # tip width plus a visible space
for t, w in words.items():  # small lettering grows for the tip, as far as its neighbours allow
    lo, hi = boxes[t]
    c = (lo + hi) / 2
    k = 1
    if 0.5 < (hi - lo).min() < 0.9:
        for k in (1.18, 1.12, 1.06, 1):
            l, h = c + (lo - c) * k, c + (hi - c) * k
            if k == 1 or not any(n != t and (l - gap < b).all() and (a < h + gap).all() for n, (a, b) in boxes.items()):
                break
        boxes[t] = (c + (lo - c) * k, c + (hi - c) * k)
    txt += [("Black", c + (q - c) * k) for _, q in chain([("t", q) for q in w], 0.02)]
body = [("Ultramarine", q) for _, q in chain([("b", q) for t, q in fab if not t.startswith("text")])]
marks = [("Black", q) for _, q in chain([("s", q) for t, q in silk if not t.startswith("text")])]
pads = [("Orange", q) for _, q in chain([("p", q) for _, q in mask])]
S.st = edge
S.words = txt
# lettering first: bodies and pads keep clear of it
S.st += declutter(sub(body + pads + marks, txt), gap=0.3)
S.frame("OMNIMOTION", "3-AXIS STEPPER CONTROLLER, REV B", "1.62:1", "4/6")
x0, x1, y0, y1 = OX, OX + 73 * K, OY, OY + 84 * K
S.dimh(x0, x1, 11, "73", y0, y0)
S.dimv(y0, y1, 14, "84", x0, x0)
D = "Lilac"
x = 156
for i, (t, v) in enumerate(
    [
        ("MCU", "ESP32-S3, 16 MB FLASH"),
        ("DRIVERS", "3 × TMC2209"),
        ("MOTORS", "1.4 A RMS PER AXIS"),
        ("INPUT", "12-24 V DC, FUSE 6.3 A"),
        ("5 V RAIL", "3 A BUCK"),
        ("ENDSTOPS", "6 INPUTS"),
        ("OUTPUTS", "2 × 1 A LOW SIDE"),
        ("PCB", "4 LAYERS, 1.6 MM FR-4"),
    ]
):
    y = 30 + i * 11.5
    S.text(x, y, t, pen=D)
    S.text(x, y + 4.6, v)
S.text(x, 20, "SPECIFICATION", 3)
S.line("Black", (x, 22.5), (x + 70, 22.5))
S.save("sheet_board.svg")
