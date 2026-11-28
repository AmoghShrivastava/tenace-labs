"""Convert a MuJoCo MJCF robot (kinematic tree + STL meshes) into the compact
web format used by robots-scene.js:

  <name>.json  kinematic tree (bodies, joints, visual geoms) + mesh table
  <name>.bin   uint16-quantized vertex positions, then uint16 triangle indices

Meshes are decimated with fast_simplification (pip install trimesh
fast_simplification). Usage:

  python tools/build_robot_meshes.py <model.xml> <mesh_root> <root_body> <out_dir> <name> [ratio]

  G1:    python tools/build_robot_meshes.py g1.xml stl pelvis assets/g1 g1
  reBot: python tools/build_robot_meshes.py rebotarm_b601_colored.xml meshes base_link assets/rebot rebot 0.12
"""
import json
import os
import sys
import xml.etree.ElementTree as ET

import fast_simplification
import numpy as np
import trimesh

xml_path, mesh_root, root_name, out, name = sys.argv[1:6]
ratio = float(sys.argv[6]) if len(sys.argv) > 6 else 0.14
os.makedirs(out, exist_ok=True)
root = ET.parse(xml_path).getroot()

mesh_files = {}
for m in root.iter("mesh"):
    f = m.get("file")
    if f:
        mesh_files[m.get("name") or os.path.splitext(os.path.basename(f))[0]] = f


def floats(s, default):
    return [float(v) for v in s.split()] if s else default


def is_visual(g):
    if not g.get("mesh"):
        return False
    return g.get("class") == "visual" or "visual" in (g.get("name") or "")


mesh_names, bodies = [], []


def walk(el, parent):
    idx = len(bodies)
    joint = None
    for j in el.findall("joint"):
        joint = {"name": j.get("name"), "type": j.get("type", "hinge"), "axis": floats(j.get("axis"), [0, 0, 1]), "range": floats(j.get("range"), [-3.14, 3.14])}
    geoms = []
    for g in el.findall("geom"):
        if not is_visual(g):
            continue
        m = g.get("mesh")
        if m not in mesh_names:
            mesh_names.append(m)
        geoms.append({"mesh": mesh_names.index(m), "mat": g.get("material", "metal"),
                      "pos": floats(g.get("pos"), [0, 0, 0]), "quat": floats(g.get("quat"), [1, 0, 0, 0])})
    bodies.append({"name": el.get("name"), "parent": parent,
                   "pos": [0, 0, 0] if parent < 0 else floats(el.get("pos"), [0, 0, 0]),
                   "quat": floats(el.get("quat"), [1, 0, 0, 0]), "joint": joint, "geoms": geoms})
    for child in el.findall("body"):
        walk(child, idx)


walk(next(b for b in root.iter("body") if b.get("name") == root_name), -1)

pos_chunks, idx_chunks, meshes = [], [], []
v_off = i_off = total_in = total_out = 0
for mname in mesh_names:
    tm = trimesh.load(os.path.join(mesh_root, mesh_files.get(mname, mname + ".stl")), force="mesh")
    tm.merge_vertices()
    faces_in = len(tm.faces)
    r = ratio * (0.45 if "hand" in mname else 1)
    target = max(160, int(faces_in * r))
    if target < faces_in * 0.95:
        v, f = fast_simplification.simplify(tm.vertices.astype(np.float32), tm.faces.astype(np.int32), target_reduction=1 - target / faces_in)
    else:
        v, f = tm.vertices, tm.faces
    v = np.asarray(v, dtype=np.float64)
    f = np.asarray(f, dtype=np.uint32)
    assert len(v) < 65536, mname
    lo, hi = v.min(0), v.max(0)
    q = np.round((v - lo) / np.maximum(hi - lo, 1e-9) * 65535).astype(np.uint16)
    pos_chunks.append(q.ravel())
    idx_chunks.append(f.astype(np.uint16).ravel())
    meshes.append({"name": mname, "v": v_off, "vc": len(v), "i": i_off, "ic": f.size, "min": lo.round(6).tolist(), "max": hi.round(6).tolist()})
    v_off += len(v)
    i_off += f.size
    total_in += faces_in
    total_out += len(f)

positions = np.concatenate(pos_chunks)
with open(os.path.join(out, f"{name}.bin"), "wb") as fh:
    fh.write(positions.tobytes())
    fh.write(np.concatenate(idx_chunks).tobytes())
with open(os.path.join(out, f"{name}.json"), "w") as fh:
    json.dump({"posCount": int(positions.size), "bodies": bodies, "meshes": meshes}, fh, separators=(",", ":"))
print(f"{name}: bodies={len(bodies)} meshes={len(meshes)} tris {total_in} -> {total_out}; bin={os.path.getsize(os.path.join(out, name + '.bin'))} bytes")
