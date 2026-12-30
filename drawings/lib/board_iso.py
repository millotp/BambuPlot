import pickle
import re
from pathlib import Path

import numpy as np
from hlr import basis
from sheet import *

r, u, d = basis(38, -62)
raw = pickle.loads(Path("board3d.pkl").read_bytes())
parts = [(f"{n}#{i}", e["biso"], m) for i, (n, e, m) in enumerate(raw)]
mid = [(np.min(m[0], 0) + np.max(m[0], 0)) / 2 for _, _, m in raw]


def pen(n):
    if n.startswith("PCB"):
        return "Black"
    if re.match(r"(PinHeader|Terminal|BarrelJack|USB)", n):
        return "Green"
    if re.match(r"(CP_|L_B)", n):
        return "Ultramarine"
    if re.match(r"(SW_|LED_|Fuse)", n):
        return "Carmine"
    if re.match(r"(R_|C_)", n):
        return "Orange"
    return "Black"


V = visible(parts, r, u, d, 0.03, tol=0.06)
al = np.vstack([q for _, q in V])
lo, hi = al.min(0), al.max(0)
K = 1.78
ox, oy = (240 - (hi - lo)[0] * K) / 2 + 3, 9
print("on sheet", ((hi - lo) * K).round(1))
pt = lambda x, y: (ox + (x - lo[0]) * K, oy + (hi[1] - y) * K)
p3 = lambda *p: pt(np.dot(p, r), np.dot(p, u))
D = "Lilac"
S = Sheet()
C = chain([(n, np.c_[pt(q[:, 0], q[:, 1])]) for n, q in V])
S.st = declutter([(pen(n), q) for n, q in C], gap=0.3)
S.frame("OMNIMOTION", "STEPPER CONTROLLER - 3D VIEW", "NTS", "5/6")


def vis(rx, ok=lambda c: True):
    return [
        q
        for n, q in C
        if re.match(rx, n) and ok(mid[int(n.split("#")[1])]) and np.linalg.norm(np.diff(q, axis=0), axis=1).sum() > 1.5
    ]


byp = {}
for n, q in C:
    byp.setdefault(n, []).append(q)
callouts(
    S,
    [
        ("ESP32-S3 MODULE", vis("ESP32")),
        ("5 V BUCK INDUCTOR", vis("L_B")),
        ("OUTPUTS, RGB STRIP", vis("Terminal", lambda c: c[0] < 60 and c[1] < -80)),
        ("AUX POWER", vis("Terminal", lambda c: c[0] < 60 and c[1] > -70)),
        ("MOTORS M0-M2", vis("PinHeader_1x04", lambda c: c[1] > -56)),
        ("3 x TMC2209 DRIVERS", vis("QFN")),
        ("BULK CAPACITORS", vis("CP_Elec")),
        ("12-24 V DC INPUT", vis("BarrelJack")),
        ("USB-C", vis("USB")),
        ("ENDSTOPS E0-E5", vis("PinHeader_1x03", lambda c: c[0] < 97)),
    ],
    bodies=[L for n, L in byp.items() if not n.startswith("PCB")],
)
S.save("sheet_board_iso.svg")
