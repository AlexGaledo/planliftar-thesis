"""Ground truth for one CubiCasa5k plan: wall mask and room instances from model.svg.

Parsing reuses CubiCasa's own svg_utils.get_polygon (pinned commit c344402), so the
rasterisation is the one the dataset authors train and evaluate with. Rooms are
drawn first and walls over them, as in floortrans.loaders.house.House.
"""
from __future__ import annotations

import sys
from pathlib import Path
from xml.dom import minidom

import cv2
import numpy as np

EXCLUDED_ROOM_CLASSES = {"Outdoor", "Railing"}


def _svg_utils(src_dir: Path):
    import importlib.util
    spec = importlib.util.spec_from_file_location("cc_svg_utils", src_dir / "floortrans" / "loaders" / "svg_utils.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)  # file only: the package __init__ needs lmdb, which GT parsing does not
    return mod


def load_gt(plan_dir: Path, src_dir: Path):
    """-> dict(image (H0,W0,3 uint8 BGR), walls (H0,W0 bool), rooms (H0,W0 int32, -1 = none), names list)"""
    su = _svg_utils(src_dir)
    orig = cv2.imread(str(plan_dir / "F1_original.png"), cv2.IMREAD_COLOR)
    scaled = cv2.imread(str(plan_dir / "F1_scaled.png"), cv2.IMREAD_COLOR)
    h, w = scaled.shape[:2]
    svg = minidom.parse(str(plan_dir / "model.svg"))
    rooms = np.full((h, w), -1, np.int32)
    walls = np.zeros((h, w), bool)
    names: list[str] = []
    for e in svg.getElementsByTagName("g"):
        cls = e.getAttribute("class")
        if "Space " in cls:
            name = cls.replace("Space ", "").split(" ")[0]
            rr, cc = su.get_polygon(e)
            ok = (rr >= 0) & (rr < h) & (cc >= 0) & (cc < w)
            if name in EXCLUDED_ROOM_CLASSES:
                continue
            names.append(name)
            rooms[rr[ok], cc[ok]] = len(names) - 1
        elif e.getAttribute("id") == "Wall":
            rr, cc = su.get_polygon(e)
            ok = (rr >= 0) & (rr < h) & (cc >= 0) & (cc < w)
            walls[rr[ok], cc[ok]] = True
    rooms[walls] = -1
    H0, W0 = orig.shape[:2]
    if (h, w) != (H0, W0):
        walls = cv2.resize(walls.astype(np.uint8), (W0, H0), interpolation=cv2.INTER_NEAREST).astype(bool)
        rooms = cv2.resize(rooms, (W0, H0), interpolation=cv2.INTER_NEAREST)
    return {"image": orig, "walls": walls, "rooms": rooms, "names": names}
