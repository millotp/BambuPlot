"""Per-part exact hidden-line edges (3D polylines) and meshes, for several views of the linart CAD."""

import pickle
import time
from pathlib import Path

import numpy as np

VIEWS = {"iso": (26, -58), "top": (90, -90), "front": (0, -90)}  # elevation, azimuth of the camera


def basis(el, az):
    e, a = np.radians(el), np.radians(az)
    d = np.array([np.cos(e) * np.cos(a), np.cos(e) * np.sin(a), np.sin(e)])
    r = np.array([-np.sin(a), np.cos(a), 0.0])
    return r, np.cross(d, r), d


def edges(shape, view):
    from OCP.BRepAdaptor import BRepAdaptor_Curve
    from OCP.BRepLib import BRepLib
    from OCP.GCPnts import GCPnts_QuasiUniformDeflection
    from OCP.gp import gp_Ax2, gp_Dir, gp_Pnt
    from OCP.HLRAlgo import HLRAlgo_Projector
    from OCP.HLRBRep import HLRBRep_Algo, HLRBRep_HLRToShape
    from OCP.HLRBRep import HLRBRep_TypeOfResultingEdge as T
    from OCP.TopAbs import TopAbs_EDGE
    from OCP.TopExp import TopExp_Explorer
    from OCP.TopoDS import TopoDS

    r, _, d = basis(*VIEWS[view])
    algo = HLRBRep_Algo()
    algo.Add(shape.wrapped)
    algo.Projector(HLRAlgo_Projector(gp_Ax2(gp_Pnt(0, 0, 0), gp_Dir(*map(float, d)), gp_Dir(*map(float, r)))))
    algo.Update()
    algo.Hide()
    to = HLRBRep_HLRToShape(algo)
    out = []
    bad = 0
    for kind in (T.HLRBRep_Sharp, T.HLRBRep_OutLine):
        c = to.CompoundOfEdges(kind, True, True)
        if c is None or c.IsNull():
            continue
        BRepLib.BuildCurves3d_s(c)
        ex = TopExp_Explorer(c, TopAbs_EDGE)
        while ex.More():
            try:
                q = GCPnts_QuasiUniformDeflection(BRepAdaptor_Curve(TopoDS.Edge(ex.Current())), 0.05)
                p = np.array([[q.Value(i).X(), q.Value(i).Y(), q.Value(i).Z()] for i in range(1, q.NbPoints() + 1)])
                if len(p) > 1:
                    out.append(p)
            except Exception:  # noqa: BLE001 - OCCT raises many kinds; the count is printed
                bad += 1
            ex.Next()
    if bad:
        print("bad edges", bad, "of", bad + len(out), view, flush=True)
    return out


def guarded(shape, view, limit=12):
    """edges() in a child process that is killed after `limit` s: OCCT can loop forever on some solids."""
    import os
    import select
    import signal

    r, w = os.pipe()
    pid = os.fork()
    if pid == 0:
        try:
            os.close(r)
            data = pickle.dumps(edges(shape, view))
            with os.fdopen(w, "wb") as f:
                f.write(data)
        finally:
            os._exit(0)
    os.close(w)
    buf = b""
    end = time.time() + limit
    while True:
        left = end - time.time()
        if left <= 0 or not select.select([r], [], [], left)[0]:
            os.kill(pid, signal.SIGKILL)
            buf = None
            break
        c = os.read(r, 1 << 20)
        if not c:
            break
        buf += c
    os.close(r)
    os.waitpid(pid, 0)
    return pickle.loads(buf) if buf else None


def mesh_edges(m, view):
    """Creases, borders and silhouettes of a mesh, as segments."""
    p, t = np.asarray(m[0], float), np.asarray(m[1])
    _, ix = np.unique(np.round(p, 3), axis=0, return_inverse=True)
    ix = ix.ravel()
    q = np.zeros((ix.max() + 1, 3))
    q[ix] = p
    t = ix[t]
    n = np.cross(q[t[:, 1]] - q[t[:, 0]], q[t[:, 2]] - q[t[:, 0]])
    l = np.linalg.norm(n, axis=1)
    ok = l > 1e-9
    t, n = t[ok], n[ok] / l[ok, None]
    d = basis(*VIEWS[view])[2]
    e = {}
    for i, f in enumerate(t):
        for j in range(3):
            e.setdefault(tuple(sorted((f[j], f[(j + 1) % 3]))), []).append(i)
    return [
        q[list(k)]
        for k, f in e.items()
        if len(f) != 2 or n[f[0]] @ n[f[1]] < 0.85 or (n[f[0]] @ d > 0) != (n[f[1]] @ d > 0)
    ]


def job(a):
    name, shape, views = a
    from cad.common import tessellate_np

    res = {v: guarded(shape, v) for v in views}
    m = tessellate_np(shape, 0.08, 0.2, relative=False)
    for v in views:
        if res[v] is None:
            print("fallback", name, v, flush=True)
            res[v] = mesh_edges(m, v)
    return name, res, m


def main():
    from cad.bought import fasteners, hardware
    from cad.build import assembly_bodies, collect
    from cad.common import pimap

    t = time.time()
    bodies = assembly_bodies(collect(None))
    hw = hardware.models() + fasteners.models()
    jobs = []
    from build123d import Cylinder, Pos, Rot

    for n, s in bodies + [(h.name, h.shape) for h in hw]:
        if n == "leadscrew_t8":
            s = Pos(285, 34, 231) * Rot(0, 90, 0) * Cylinder(4, 98)  # its modelled thread hangs OCCT's HLR
        parts = list(s.solids()) if n == "nails" or "omnimotion" in n else [s]
        jobs += [(n, p, list(VIEWS)) for p in parts]
    print(len(jobs), "jobs", round(time.time() - t), "s", flush=True)
    out = []
    for i, r in enumerate(pimap(job, jobs)):
        out.append(r)
        if i % 200 == 0:
            print(i, round(time.time() - t), "s", flush=True)
    runs = [
        np.array([[p.X, p.Y, p.Z] if hasattr(p, "X") else list(p) for p in r]) if not isinstance(r, np.ndarray) else r
        for r in hardware.string_runs()
    ]
    Path("linart.pkl").write_bytes(pickle.dumps((out, runs)))
    print("done", round(time.time() - t), "s")


if __name__ == "__main__":
    import hlr

    hlr.main()
