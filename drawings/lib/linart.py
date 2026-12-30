import pickle
import re
import sys
from pathlib import Path

import numpy as np
from hlr import VIEWS, basis
from sheet import *

view = sys.argv[1]
parts, runs3 = pickle.loads(Path("linart.pkl").read_bytes())
r, u, d = basis(*VIEWS[view])


def pen(n):
    if re.match(r"(rim_|spoke(?!l)|hub$|nails|axle|shaft_collar)", n):
        return "Ultramarine"
    if re.match(r"(guide_needle|spool$|tension_|felt)", n):
        return "Carmine"
    if re.search(r"(motor|belt|pulley_|leadscrew|leadnut|mgn12|coupler|slide_plate|needle_)", n) and not n.startswith(
        "festoon"
    ):
        return "Orange"
    if re.match(r"(cable_|omnimotion|fan_|nail_fork|zero_fork|wire_fork|home_switch)", n):
        return "Green"
    return "Black"


P = [(n.split("#")[0], e[view], m) for n, e, m in parts]
V = visible(P, r, u, d, 0.25)
cfg = {"iso": (4, (16, 8)), "top": (5, (22, 22)), "front": (5, (22, 17))}[view]
k = 1 / cfg[0]
off = cfg[1]
al = np.vstack([q for _, q in V])
lo, hi = al.min(0), al.max(0)
pt = lambda x, y: (off[0] + (x - lo[0]) * k, off[1] + (hi[1] - y) * k)
p3 = lambda *p: pt(np.dot(p, r), np.dot(p, u))
S = Sheet()
C = chain([(n, np.c_[pt(q[:, 0], q[:, 1])]) for n, q in V])
th = [("Carmine", np.array([p3(*q) for q in run])) for run in runs3]
S.st = declutter(
    th + [(pen(n), q) for n, q in C], first={id(q) for n, q in C if view == "front" and n == "board_motor"}
)
D = "Lilac"
if view == "iso":
    S.frame("LINART", "STRING ART MACHINE - GENERAL VIEW", "NTS", "1/6")
    vis = lambda rx: [
        q for n, q in C if re.match(rx, n) and len(q) > 1 and np.linalg.norm(np.diff(q, axis=0), axis=1).sum() > 2
    ]
    callouts(
        S,
        [
            ("WHEEL Ø600, 2-LAYER RIM", vis("rim_")),
            ("300 STEEL NAILS", vis("nails")),
            ("2040 ALUMINIUM Y FRAME", vis("leg_2040_240")),
            ("NEMA 17 WHEEL DRIVE 5:1", vis("board_motor$")),
            ("CABLE TRUNK", vis("cable_m0")),
            ("THREAD", [dense(th[-1][1], 1)[12:32]]),
            ("NEEDLE SLIDE, 27 TRAVEL", vis("(slide_plate|needle_holder)")),
            ("THREAD ARM", [a for q in vis("festoon_arm") for a in [q[q[:, 0] > 165]] if len(a) > 1]),
            ("THREAD SPOOL", vis("spool$")),
            ("OMNIMOTION BOARD + FAN", vis("(omnimotion|fan_7025)")),
        ],
        legend=(9, 142.5, 73, 4.7),
    )
elif view == "top":
    S.frame("LINART", "PLAN - WHEEL AND FRAME", "1:5", "2/6")
    c = pt(0, 0)
    R = 290 * k
    S.centre(D, (c[0] - 66, c[1]), (c[0] + 66, c[1]))
    S.centre(D, (c[0], c[1] - 66), (c[0], c[1] + 66))
    S.dimh(pt(-299.8, 0)[0], pt(511.2, 0)[0], 14, "811", c[1], pt(0, 113)[1])
    S.dimv(pt(0, 321.3)[1], pt(0, -319.5)[1], 14, "641", pt(-150, 0)[0], pt(-150, 0)[0])
    S.dimh(pt(-299.8, 0)[0], pt(299.8, 0)[0], 161, "Ø600 OVER V RIDGE", c[1], c[1])
    a = np.radians(-40)
    q = (c[0] + R * np.cos(a), c[1] - R * np.sin(a))
    e = (q[0] + 9, q[1] + 8)
    S.line(D, q, e, (e[0] + 46, e[1]))
    S.arrow(D, q, e)
    S.text(e[0] + 8.5, e[1] - 1, "Ø580 NAIL CIRCLE", pen=D)
    x = 176
    for i, t in enumerate(
        [
            "NOTES",
            "1. 300 NAILS, PITCH 6.07",
            "2. 8 SPOKES, 2 x 608 HUB",
            "3. LEGS AT 120°",
            "4. 3 SPRUNG V-WHEELS",
            "   HOLD THE RIM",
            "5. BELT GT2, 5:1",
        ]
    ):
        S.text(x, 96.5 + i * 4.6 + (1 if i else 0), t.replace("x", "×"), TEXT if i else 3)
else:
    S.frame("LINART", "ELEVATION - DRIVE AND THREAD PATH", "1:5", "3/6")
    x = lambda v: pt(v, 0)[0]
    y = lambda v: pt(0, v)[1]
    S.dimh(x(-299.8), x(511.2), 11.5, "811", y(172), y(536))
    S.dimv(y(536.1), y(0), 196, "536", x(465), x(511.2))
    S.dimv(y(172), y(0), 14, "172 RIM TOP", x(-299.8), x(-200))
    S.centre(D, (x(0), y(205)), (x(0), y(40)))
    S.text(x(0) - 1.5, 86, "WHEEL AXIS", pen=D, a="r")
    S.dimh(x(0), x(276.1), y(0) + 6.5, "276 NEEDLE IN", y(35), y(35))
    S.dimh(x(0), x(468), y(0) + 13, "468 SPOOL AXIS", y(35), y(0))
    S.line(D, (x(-330), y(0) + 0.6), (x(530), y(0) + 0.6))
    for tip, t in [
        ((134.6, 46.7), "THREAD ARM, STORES 643"),
        ((138.7, 60.7), "THREAD"),
        ((135.5, 72.5), "CANTILEVER 2040"),
        ((134.9, 83), "NEEDLE TRAVEL 27"),
    ]:
        e = 125 if "NEEDLE" in t else 119
        S.text(e, tip[1] + 1, t, a="r")
        S.line(D, (e + 1.5, tip[1]), tip)
        S.arrow(D, tip, (e + 1.5, tip[1]))
S.save(f"sheet_{view}.svg")
