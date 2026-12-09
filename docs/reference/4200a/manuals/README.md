# Keithley 4200A-SCS original manuals

Supplied by the user on 2026-12-09 (R-20261209-008). This repository is public and both manuals forbid unauthorized reproduction, so the PDFs are **not** stored here; keep them in a private location. This file is only an index of the pages DKTS relies on.

| Original file name | Manual | Revision | Use |
|---|---|---|---|
| `4200A-KXCI-907-01F_Sept2026.pdf` | Model 4200A-SCS KXCI Remote Control Programming | Rev. F, September 2026 | Every KXCI command the plugin sends (SMU section 5, PMU/PGU section 7) |
| `4200A-914-01G_Clarius_Sept_2026.pdf` | Model 4200A-SCS Clarius User's Manual | Rev. G, September 2026 | Clarius test, UTM and project behaviour that DKTS mirrors |

Current-range commands most often needed (KXCI Rev. F printed pages):

- `SR` fixed source range, including best fixed range — 5-36/5-37.
- `RF` delay factor per current range (settling after a range change) — 5-49/5-50.
- `RG` lowest current range used by autorange; defaults 100 nA without a preamplifier, 1 nA with one — 5-51.
- `RI` go to a current range immediately, with compliance — 5-51/5-52.
- `RK` current ranges skipped by autorange — 5-52.
- `:PMU:MEASURE:RANGE` autorange / limited autorange / fixed for the PMU — 7-15/7-16.

The SMU autorange algorithm itself (when it steps up or down) is not described in these two manuals; it is in the 4200A-SCS SMU user manual, which is not stored here.
