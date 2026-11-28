# reBot Arm B601 model: source and modifications

- **Source:** Seeed Studio, [Seeed-Projects/reBot-DevArm](https://github.com/Seeed-Projects/reBot-DevArm),
  `Rebot_Arm_description/DM/mjcf/rebotarm_b601_colored.xml` and its visual meshes.
  © 2026 Seeed Studio Co., Ltd., licensed under CERN-OHL-W-2.0 (see `LICENSE`).
- **Modified 2026-11-28 by Tenace Labs:** visual meshes decimated to ~30% of their
  triangles and quantized to 16-bit positions. The kinematic tree (bodies, joints,
  axes, ranges) was exported to `rebot.json` and the meshes were packed into `rebot.bin`.
  No geometry was otherwise altered.
- **How to rebuild:** `tools/build_robot_meshes.py` regenerates these files from the
  upstream source listed above.
