"""Drawing sheet: frame, lettering, dimensions, numbered callouts, and clean-up of lines a 0.4 mm tip cannot separate."""

import datetime
import json
from pathlib import Path

import numpy as np

FONT = json.loads(
    Path(__file__).with_name("font.json").read_text()
)  # EMS Readability, single-stroke, SIL Open Font License (OFL.txt)
PENS = {
    "Black": "#2d2f2e",
    "Ultramarine": "#1064a8",
    "Carmine": "#d72b2b",
    "Orange": "#ed8b1b",
    "Green": "#068543",
    "Lilac": "#923d8a",
}
TEXT = 2.5  # height of small text: below it, a 0.4 mm tip closes the holes in B and 8
W, HT = 240, 170  # mm: leaves room for magnets on A4 cut to 256 x 210


class Sheet:
    def __init__(s):
        s.st = []
        s.words = []  # lettering: BambuPlot draws its stems downwards, so that they stand on one line

    def line(s, pen, *p):
        s.st.append((pen, np.array(p, float)))

    def rect(s, pen, x, y, w, h):
        s.line(pen, (x, y), (x + w, y), (x + w, y + h), (x, y + h), (x, y))

    def circle(s, pen, x, y, r, n=48):
        a = np.linspace(0, 2 * np.pi, n + 1)
        s.st.append((pen, np.c_[x + r * np.cos(a), y + r * np.sin(a)]))

    def width(s, t, h):
        return sum(FONT[c]["w"] + 0.5 for c in t.upper()) * h / 7

    def text(s, x, y, t, h=TEXT, pen="Black", a="l"):  # y = baseline
        k = h / 7
        w = s.width(t, h)
        x -= {"l": 0, "m": w / 2, "r": w}[a]
        for c in t.upper():
            if c != " ":
                for q in FONT[c]["strokes"]:
                    if len(q) > 1:
                        s.words.append((pen, np.array([[x + p["x"] * k, y + (p["y"] - 7) * k] for p in q])))
            x += (FONT[c]["w"] + 0.5) * k

    def arrow(s, pen, tip, frm, l=2.2):
        t, f = np.array(tip, float), np.array(frm, float)
        d = (f - t) / np.linalg.norm(f - t)
        n = np.array([-d[1], d[0]])
        s.line(pen, t + d * l + n * l * 0.17, t, t + d * l - n * l * 0.17)

    def dimh(s, x0, x1, y, t, y0, y1, pen="Lilac"):
        for x, yy in ((x0, y0), (x1, y1)):
            s.line(pen, (x, yy), (x, y + (1.2 if y > yy else -1.2)))
        s.line(pen, (x0, y), (x1, y))
        s.arrow(pen, (x0, y), (x1, y))
        s.arrow(pen, (x1, y), (x0, y))
        s.text((x0 + x1) / 2, y - 1, t, pen=pen, a="m")

    def dimv(s, y0, y1, x, t, x0, x1, pen="Lilac"):
        for y, xx in ((y0, x0), (y1, x1)):
            s.line(pen, (xx, y), (x + (1.2 if x > xx else -1.2), y))
        m = (y0 + y1) / 2
        s.arrow(pen, (x, y0), (x, y1))
        s.arrow(pen, (x, y1), (x, y0))
        n = len(s.words)
        s.text(0, -1, t, pen=pen, a="m")
        s.words[n:] = [(p, np.c_[x + q[:, 1], m - q[:, 0]]) for p, q in s.words[n:]]
        s.line(pen, (x, y0), (x, y1))

    def centre(s, pen, a, b, on=6, off=1.2, dot=0.8):
        a, b = np.array(a, float), np.array(b, float)
        L = np.linalg.norm(b - a)
        d = (b - a) / L
        t = 0
        while t < L:
            s.line(pen, a + d * t, a + d * min(L, t + on))
            t += on + off
            if t < L:
                s.line(pen, a + d * t, a + d * min(L, t + dot))
                t += dot + off

    def balloon(s, n, at, tip, pen="Lilac", r=3.1):
        at, tip = np.array(at, float), np.array(tip, float)
        d = (tip - at) / np.linalg.norm(tip - at)
        s.circle(pen, *at, r, 32)
        s.line(pen, at + d * r, tip)
        s.circle(pen, *tip, 0.35, 10)
        s.text(at[0] + 0.15, at[1] + TEXT / 2, str(n), pen=pen, a="m")

    def frame(s, title, sub, scale, no, zones=(6, 4)):
        s.rect("Black", 0, 0, W, HT)
        s.rect("Black", 5, 5, W - 10, HT - 10)
        for i in range(zones[0]):
            x = 5 + (W - 10) * (i + 0.5) / zones[0]
            s.text(x, 3.75, str(i + 1), a="m")
            s.text(x, HT - 1.25, str(i + 1), a="m")
            if i:
                x = 5 + (W - 10) * i / zones[0]
                s.line("Black", (x, 0), (x, 5))
                s.line("Black", (x, HT - 5), (x, HT))
        for i in range(zones[1]):
            y = 5 + (HT - 10) * (i + 0.5) / zones[1]
            s.text(2.6, y + TEXT / 2, "ABCD"[i], a="m")
            s.text(W - 2.4, y + TEXT / 2, "ABCD"[i], a="m")
            if i:
                y = 5 + (HT - 10) * i / zones[1]
                s.line("Black", (0, y), (5, y))
                s.line("Black", (W - 5, y), (W, y))
        x, y, w, h = W - 5 - 82, HT - 5 - 25, 82, 25
        s.rect("Black", x, y, w, h)
        s.line("Black", (x, y + 14), (x + w, y + 14))
        s.line("Black", (x, y + 19.5), (x + w, y + 19.5))
        s.text(x + 3, y + 7.2, title, 4.6)
        s.text(x + 3, y + 12, sub)
        for i, (k, v) in enumerate(
            [("SCALE", scale), ("UNITS", "MM"), ("DATE", datetime.date.today().isoformat()), ("SHEET", no)]
        ):
            cx = x + w * [0, 0.24, 0.45, 0.78][i]
            if i:
                s.line("Black", (cx, y + 14), (cx, y + h))
            s.text(cx + 2, y + 18, k)
            s.text(cx + 2, y + 23.5, v)

    def save(s, path):
        g, words = {}, {}
        for strokes, by in ((s.st, g), (s.words, words)):
            for p, q in strokes:
                by.setdefault(p, []).append(q)
        o = [
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{W:.2f}mm" height="{HT:.2f}mm" viewBox="0 0 {W:.2f} {HT:.2f}" fill="none" stroke-width="0.4" stroke-linecap="round" stroke-linejoin="round">'
        ]
        for p, colour in PENS.items():
            for kind, strokes in (("", g.get(p)), (' class="lettering"', words.get(p))):
                if strokes:
                    o.append(f'<g stroke="{colour}"{kind}>')
                    o += ['<path d="M' + "L".join(f"{a:.2f} {b:.2f}" for a, b in q) + '"/>' for q in strokes]
                    o.append("</g>")
        Path(path).write_text("\n".join(o) + "\n</svg>\n")
        print(
            path,
            {
                p: (len(v), round(sum(np.linalg.norm(np.diff(q, axis=0), axis=1).sum() for q in v) / 1000, 1))
                for p, v in g.items()
            },
            "(strokes, metres)",
        )


def dense(q, step):
    l = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
    if l[-1] < 1e-6:
        return q[:1]
    t = np.unique(np.r_[np.linspace(0, l[-1], max(2, int(l[-1] / step) + 1)), l])
    return np.c_[tuple(np.interp(t, l, q[:, i]) for i in range(q.shape[1]))]


def rdp(q, e):
    if len(q) < 3:
        return q
    a, b = q[0], q[-1]
    d = b - a
    L = np.linalg.norm(d)
    h = np.linalg.norm(q - a, axis=1) if L < 1e-9 else abs(d[0] * (q[:, 1] - a[1]) - d[1] * (q[:, 0] - a[0])) / L
    i = int(h.argmax())
    return np.array([a, b]) if h[i] < e else np.vstack([rdp(q[: i + 1], e)[:-1], rdp(q[i:], e)])


def runs(ok, bridge):
    """index ranges that are ok, joining gaps of up to `bridge` samples"""
    i = np.flatnonzero(ok)
    if not len(i):
        return []
    c = np.flatnonzero(np.diff(i) > bridge + 1)
    return [(i[a], i[b]) for a, b in zip(np.r_[0, c + 1], np.r_[c, len(i) - 1], strict=True)]


def visible(parts, r, u, d, px, tol=0.5):
    """[(name, Nx2 view-plane polyline)] of the edges no part hides. px = depth pixel, model mm."""
    import pyvista as pv
    from vtkmodules.util.numpy_support import vtk_to_numpy
    from vtkmodules.vtkRenderingCore import vtkWindowToImageFilter

    B = np.array([r, u, d]).T
    P = []
    T = []
    n = 0
    for _, _, m in parts:
        P.append(np.asarray(m[0]) @ B)
        T.append(np.asarray(m[1]) + n)
        n += len(m[0])
    P, T = np.vstack(P), np.vstack(T)
    lo, hi = P.min(0) - 5, P.max(0) + 5
    c = (lo + hi) / 2
    w, h = [int((hi - lo)[i] / px) for i in (0, 1)]
    pl = pv.Plotter(off_screen=True, window_size=(w, h), border=False)
    pl.add_mesh(pv.PolyData(P.astype(float), np.c_[np.full(len(T), 3), T].ravel()))
    pl.enable_parallel_projection()
    pl.camera_position = [(c[0], c[1], hi[2] + 10), (c[0], c[1], lo[2]), (0, 1, 0)]
    pl.camera.parallel_scale = h * px / 2
    near, far = 5.0, hi[2] - lo[2] + 20
    pl.camera.clipping_range = (near, far)
    pl.render()
    pl.camera.clipping_range = (near, far)
    pl.render_window.Render()
    f = vtkWindowToImageFilter()
    f.SetInput(pl.render_window)
    f.SetInputBufferTypeToZBuffer()
    f.ShouldRerenderOff()
    f.Update()
    im = f.GetOutput()
    sw, sh, _ = im.GetDimensions()
    assert (sw, sh) == (w, h), (sw, sh, w, h)
    z = vtk_to_numpy(im.GetPointData().GetScalars()).reshape(h, w)
    D = hi[2] + 10 - (near + z * (far - near))
    pl.close()
    M = np.pad(D, 1, constant_values=-1e9)
    M = np.min([M[1 + j : h + 1 + j, 1 + i : w + 1 + i] for i in (-1, 0, 1) for j in (-1, 0, 1)], axis=0)
    out = []
    x0, y0 = c[0] - w * px / 2, c[1] - h * px / 2
    for name, E, _ in parts:
        for e in E:
            q = dense(np.asarray(e) @ B, px)
            i = ((q[:, 0] - x0) / px).astype(int).clip(0, w - 1)
            j = ((q[:, 1] - y0) / px).astype(int).clip(0, h - 1)
            for a, b in runs(q[:, 2] >= M[j, i] - tol, 2):
                if b - a >= 3 or b - a == len(q) - 1:
                    out.append((name, q[a : b + 1, :2]))
    return out


def chain(strokes, eps=0.06):
    """Joins strokes of one key that meet end to end (key, Nx2): fewer pen lifts, whole corners."""
    from collections import defaultdict

    by = defaultdict(list)
    out = []
    for k, q in strokes:
        by[k].append(q)
    for k, L in by.items():
        ends = defaultdict(set)
        key = lambda p: (round(p[0] / eps), round(p[1] / eps))
        for i, q in enumerate(L):
            ends[key(q[0])].add(i)
            ends[key(q[-1])].add(i)
        used = set()
        for i, q in enumerate(L):
            if i in used:
                continue
            used.add(i)
            for _ in (0, 1):
                while True:
                    c = [
                        j
                        for dx in (-1, 0, 1)
                        for dy in (-1, 0, 1)
                        for j in ends.get((key(q[-1])[0] + dx, key(q[-1])[1] + dy), ())
                        if j not in used
                    ]
                    if not c:
                        break
                    j = c[0]
                    used.add(j)
                    n = L[j]
                    n = n if np.linalg.norm(n[0] - q[-1]) <= np.linalg.norm(n[-1] - q[-1]) else n[::-1]
                    q = np.vstack([q, n])
                q = q[::-1]
            out.append((k, q))
    return out


def declutter(strokes, gap=0.33, minlen=0.5, bridge=0.9, grow=0.4, first=()):
    """Longest first, drop what would land on ink already drawn: a 0.4 mm tip cannot separate it. Sizes are in mm."""
    R = 0.05
    g = np.zeros((int(HT / R) + 40, int(W / R) + 40), bool)
    k = int(gap / R)
    yy, xx = np.mgrid[-k : k + 1, -k : k + 1]
    m = yy**2 + xx**2 <= (gap / R) ** 2
    yy, xx = yy[m], xx[m]
    L = lambda q: np.linalg.norm(np.diff(q, axis=0), axis=1).sum()
    out = []
    for pen, q in sorted(strokes, key=lambda s: (id(s[1]) not in first, -L(s[1]))):
        if L(q) < minlen:
            continue
        q = dense(q, 0.1)
        i = (q[:, 0] / R).astype(int)
        j = (q[:, 1] / R).astype(int)
        ok = (i > k) & (j > k) & (i < g.shape[1] - k) & (j < g.shape[0] - k)
        if not ok.all():
            q, i, j = q[ok], i[ok], j[ok]
        if len(q) < 2:
            continue
        for a, b in runs(~g[j, i], int(bridge / 0.1)):
            if (b - a) * 0.1 < minlen - 0.2:
                continue
            a, b = max(0, a - int(grow / 0.1)), min(len(q) - 1, b + int(grow / 0.1))  # back to the line it was cut at
            s = q[a : b + 1]
            if len(s) < 2 or L(s) < minlen:
                continue
            out.append((pen, rdp(s, 0.03)))
            g[(j[a : b + 1, None] + yy).ravel(), (i[a : b + 1, None] + xx).ravel()] = True
    return out


def sub(strokes, taken):
    R = 0.05
    g = np.zeros((int(HT / R), int(W / R)), bool)
    k = 5
    for _, q in taken:
        d = dense(q, 0.08)
        i = (d[:, 0] / R).astype(int)
        j = (d[:, 1] / R).astype(int)
        for dx in range(-k, k + 1):
            for dy in range(-k, k + 1):
                if dx * dx + dy * dy <= k * k:
                    g[(j + dy).clip(0, g.shape[0] - 1), (i + dx).clip(0, g.shape[1] - 1)] = True
    out = []
    for p, q in strokes:
        d = dense(q, 0.1)
        i = (d[:, 0] / R).astype(int).clip(0, g.shape[1] - 1)
        j = (d[:, 1] / R).astype(int).clip(0, g.shape[0] - 1)
        out += [(p, rdp(d[a : b + 1], 0.02)) for a, b in runs(~g[j, i], 1) if (b - a) * 0.1 > 0.5]
    return out


def callouts(S, parts, pen="Lilac", r=3.1, legend=(9, 143.5, 73, 4.6), area=(9, 9, 231, 137), bodies=()):
    """Numbers each (label, [visible polylines on the sheet]): balloon in the nearest blank spot, leader to the part's
    own outline, no leader over another. Numbered clockwise from the top left; writes the legend."""
    R = 0.25
    g = np.zeros((int(HT / R) + 2, int(W / R) + 2), bool)
    for _, q in S.st + S.words:
        d = dense(q, 0.1)
        g[(d[:, 1] / R).astype(int).clip(0, g.shape[0] - 1), (d[:, 0] / R).astype(int).clip(0, g.shape[1] - 1)] = True
    ii = np.pad(np.cumsum(np.cumsum(g, 0), 1), ((1, 0), (1, 0)))

    def box(x0, y0, x1, y1):
        a, b = [(np.asarray(v) / R).astype(int).clip(0, g.shape[1]) for v in (x0, x1)]
        c, e = [(np.asarray(v) / R).astype(int).clip(0, g.shape[0]) for v in (y0, y1)]
        return ii[e, b] - ii[c, b] - ii[e, a] + ii[c, a]

    X, Y = [
        v.ravel()
        for v in np.meshgrid(np.arange(area[0] + r, area[2] - r, 1.0), np.arange(area[1] + r, area[3] - r, 1.0))
    ]
    m = r + 0.9
    free = box(X - m, Y - m, X + m, Y + m) == 0
    X, Y = X[free], Y[free]
    # the frame counts in no direction: test against ink inside it
    f = 5.6
    inside = sum(
        (box(*b) > 0).astype(int)
        for b in (
            (X * 0 + f, Y - 0.3, X, Y + 0.3),
            (X, Y - 0.3, X * 0 + W - f, Y + 0.3),
            (X - 0.3, Y * 0 + f, X + 0.3, Y),
            (X - 0.3, Y, X + 0.3, Y * 0 + area[3]),
        )
    )
    C = []

    def hull(L):
        p = sorted(map(tuple, np.vstack(L).round(2)))
        h = []
        for s in (p, p[::-1]):
            c = []
            for q in s:
                while (
                    len(c) > 1
                    and (c[-1][0] - c[-2][0]) * (q[1] - c[-2][1]) - (c[-1][1] - c[-2][1]) * (q[0] - c[-2][0]) <= 0
                ):
                    c.pop()
                c.append(q)
            h += c[:-1]
        return np.array(h)

    def on(h, x, y):  # balloon touches the convex outline h
        e = np.roll(h, -1, 0) - h
        n = np.hypot(*e.T)
        k = n > 1e-6
        h, e, n = h[k], e[k], n[k]
        return (
            ((e[:, 0] * (y[:, None] - h[:, 1]) - e[:, 1] * (x[:, None] - h[:, 0])) / n > -r).all(1)
            if len(h) > 2
            else np.zeros(len(x), bool)
        )

    H = [(id(L[0]), on(hull(L), X, Y)) for L in bodies if L]
    for label, L in parts:
        own = {id(q) for q in L}
        bad = np.zeros(len(X), bool)
        for i, o in H:
            if i not in own:
                bad |= o
        P = np.vstack([dense(q, 1.0) for q in L])
        P = P[:: max(1, len(P) // 150)]
        best = []
        for p in P:
            d = np.hypot(X - p[0], Y - p[1])
            ok = np.flatnonzero((d > r + 3.5) & (d < 45) & ~bad)
            if not len(ok):
                continue
            t = np.linspace(0, 1, 60)[None]
            bx, by = X[ok], Y[ok]
            s = r / d[ok]
            sx, sy = bx + (p[0] - bx) * s, by + (p[1] - by) * s
            e = 1 - 0.9 / np.maximum(d[ok] - r, 1)
            lx = sx[:, None] + (p[0] - sx)[:, None] * t * e[:, None]
            ly = sy[:, None] + (p[1] - sy)[:, None] * t * e[:, None]
            h = g[(ly / R).astype(int), (lx / R).astype(int)]
            hits = (h[:, 1:] & ~h[:, :-1]).sum(1) + h[:, 0]
            c = d[ok] + 5 * hits + 6 * (inside[ok] == 4)
            for k in np.argsort(c)[:12]:
                best.append((c[k], (bx[k], by[k]), tuple(p), int(hits[k])))
        assert best, label
        best.sort(key=lambda b: b[0])
        C.append(best[:900])

    def dseg(p, a, b):
        a, b, p = map(np.array, (a, b, p))
        t = np.clip((p - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
        return np.linalg.norm(p - a - t * (b - a))

    def cross(a, b, c, d):
        o = lambda p, q, s: (q[0] - p[0]) * (s[1] - p[1]) - (q[1] - p[1]) * (s[0] - p[0])
        return o(a, b, c) * o(a, b, d) < 0 and o(c, d, a) * o(c, d, b) < 0

    def clash(u, v):
        return (
            np.hypot(u[1][0] - v[1][0], u[1][1] - v[1][1]) < 2 * r + 2.5
            or cross(u[1], u[2], v[1], v[2])
            or dseg(u[1], v[1], v[2]) < r + 1
            or dseg(v[1], u[1], u[2]) < r + 1
        )

    best = None
    rng = np.random.default_rng(1)
    for _ in range(25):
        ch = {}
        for i in rng.permutation(len(C)):
            c = next((c for c in C[i] if not any(clash(c, o) for o in ch.values())), None)
            if c is None:
                break
            ch[i] = c
        if len(ch) == len(C) and (best is None or sum(c[0] for c in ch.values()) < best[0]):
            best = (sum(c[0] for c in ch.values()), ch)
    assert best, "no layout"
    ch = best[1]
    mx, my = (area[0] + area[2]) / 2, (area[1] + area[3]) / 2
    order = sorted(
        ch, key=lambda i: (np.arctan2(ch[i][1][1] - my, ch[i][1][0] - mx) + np.pi * 0.999 - 0.35) % (2 * np.pi)
    )
    half = (len(order) + 1) // 2
    for n, i in enumerate(order, 1):
        _, at, tip, hits = ch[i]
        S.balloon(n, at, tip)
        x = legend[0] + (n > half) * legend[2]
        y = legend[1] + ((n - 1) % half) * legend[3]
        S.text(x + 2, y, str(n), pen=pen, a="m")
        S.text(x + 6, y, parts[i][0])
        print(
            n, parts[i][0], "leader", round(float(np.hypot(at[0] - tip[0], at[1] - tip[1]) - r), 1), "mm, crosses", hits
        )
