"""Exact edges and meshes of the board's parts, from a fresh STEP export, for one isometric view."""

import multiprocessing as mp
import pickle
import time
from pathlib import Path

import hlr
from build123d import Axis, Box, Pos, fillet, import_step

hlr.VIEWS = {"biso": (38, -62)}
J = []


def work(i):
    from cad.common import tessellate_np

    n, s = J[i]
    e = hlr.guarded(s, "biso", 10)
    m = tessellate_np(s, 0.02, 0.2, relative=False)
    fb = e is None
    return n, {"biso": hlr.mesh_edges(m, "biso") if fb else e}, m, fb


if __name__ == "__main__":
    t = time.time()
    a = import_step("board.step")
    for c in a.children:
        if "soldermask" in c.label:
            continue
        if c.label.endswith("_PCB"):  # its 400 drilled holes are specks at this scale: a plain board
            b = c.bounding_box()
            p = b.center()
            q = Pos(p.X, p.Y, p.Z) * Box(b.size.X, b.size.Y, b.size.Z)
            J.append(("PCB", fillet(q.edges().filter_by(Axis.Z), 1)))
            continue
        J += [(c.label, s) for s in c.solids()]
    print(len(J), "solids", round(time.time() - t), "s", flush=True)
    with mp.get_context("fork").Pool(max(1, mp.cpu_count() - 4)) as p:
        R = p.map(work, range(len(J)), chunksize=1)
    print("fallback:", [r[0] for r in R if r[3]], "empty:", [r[0] for r in R if not r[1]["biso"]])
    Path("board3d.pkl").write_bytes(pickle.dumps([r[:3] for r in R]))
    print(round(time.time() - t), "s")
