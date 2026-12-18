# KXCI command coverage · DKTS 4200

Source: user-supplied 4200A-KXCI-907-01F (Rev F, Sept 2026), Clarius User's Manual 4200A-914-01G, SMU manual 4200A-SMU-900-01A. The manual texts are copyrighted and are not copied into this repository. The command inventory was first compiled on 2026-12-11. The test-type status was cross-checked against 4200 plugin 0.8.231 on 2026-12-18. That version changed plot memory handling without changing the KXCI command or test-type execution paths listed here. See the [plugin manifest](../integrations/dkds-native/plugin.json) for the current source version. This is a source and offline-test review, not physical acceptance.

## Used today

| Area | Commands the plugin sends | Where |
| --- | --- | --- |
| System | `*OPT?`, `*IDN?`, `SP`, `:ERROR:LAST:GET`, `EM`, `ZE` | identity-core.js, kxci-measurement.js |
| SMU pages | `DE` (`CH`, `VS`, `VM`), `SS` (`VR`/`IR`, `VP`/`IP`, `VC`/`IC`, `FS`, `RT`, `HT`, `DT`, `WT`), `SM` (`IN`, `NR`, `LI`), `MD` (`ME`), `BC`, `DO`, `RD`, `EC`, `ST` | kxci-measurement.js |
| SMU user mode | `US`, `DV`, `DI`, `TV`, `TI`, `IT`, `RG`, `RI`, `RS` | kxci-measurement.js |
| User library | `UL`, `EX`, `GD`, `GN`, `GP 1`, `AB`; SystemUtil `instrumentinfo` / `remotemoduleinfo` / `systeminfo`; own library `DKTSsmu` (Smupulse, Smupulselist, Smutimed) | kxci-protocol.js, kxci-measurement.js, integrations/4200a-kult/ |
| PMU pulse I-V | `:PMU:INIT 0`, `RPM:CONFIGURE`, `LOAD`, `LLEC:CONFIGURE`, `SOURCE:RANGE`, `MEASURE:RANGE`, `MEASURE:MODE`, `SAMPLE:RATE`, `PULSE:BURST:COUNT`, `PULSE:TIMES`, `PULSE:TRAIN`, `SWEEP:PULSE:AMPLITUDE/BASE`, `STEP:PULSE:*`, `TIMES:WAVEFORM`, `MEASURE:PIV`, `TIMES:PIV`, `OUTPUT:STATE`, `EXECUTE`, `TEST:STATUS?`, `DATA:COUNT?`, `DATA:GET`, `ABORT` | kxci-measurement.js |
| PMU Segment ARB | `:PMU:INIT 1`, `SARB:SEQ:STARTV/STOPV/TIME/MEAS:TYPE/MEAS:START/MEAS:STOP` (+`:ADD`), `SARB:WFM:SEQ:LIST` (+`:ADD`) | kxci-measurement.js |
| RPM switching | `RP PMUn-m, 0/2` | kxci-measurement.js |

## Test-type coverage

| Test | Current execution path | What remains unverified |
| --- | --- | --- |
| PUND | Compiles the plugin's PUND preset through PMU Segment ARB and derives charge from captured windows. Does not depend on the vendor `nvm/pundTest` module. | On-device waveform, read timing, charge and stop/shutdown. |
| Endurance | The PUND / resistance and pulse / continuous variants have guarded PMU Segment ARB execution paths and recipe/analysis tests. These are not only plan views. | Physical read cadence, device response, stop/shutdown and long-run operation. |
| C–V | Offline plan editor and synthetic bias-grid/capacitance replay only. Live validation returns `NO_CVU_EXECUTION_ADAPTER`; the recorded setup has no CVU. | No physical C–V is claimed. A live route needs supported hardware or a separately validated SMU-based method, and an execution adapter. |

See [17-template offline routine](4200-OFFLINE-ROUTINE.md) and [device operations](4200-OPERATIONS.md) for the separate synthetic and live acceptance boundaries.

## Candidate commands not adopted in the reviewed setup (SMU + PMU, no CVU)

1. `FR 3..10` — digits returned by user-library reads. The `DKTSsmu` read path uses `GN`. Measure whether `FR 10` changes the digits returned on that exact firmware/library path before drawing conclusions. File or display precision does not establish instrument precision.
2. `EF` — runs a user module without re-initializing instruments. Useful for endurance loops that call the same module many times. Medium.
3. `OV` — SMU overvoltage limit. A hardware-side safety ceiling that complements the plugin's own limits. Low.
4. `:PMU:CONNECTION:COMP` / `:PMU:MEASURE:CONNECTION:COMP` — cable compensation for PMU/RPM measurements. Medium; needs a compensation run on the instrument.
5. `:PMU:STEP:DC` / `:PMU:SWEEP:DC` — DC-mode stepping on the PMU. Low priority.
6. `:PMU:RETAIN:CONFIG` — keep PMU configuration between tests, shortens repeated runs. Low.
7. `RV`, `SR`, `RK`, `RF`, `AC` — fixed voltage range, fixed source range, preamp range skip, delay factor, autocalibration. Expose only when a user asks for them.
8. CVU commands (`:CVU:*`) — not applicable; no CVU card.

## Optional Clarius reference modules (not DKTS execution paths)

| Need | Module | Library | Notes |
| --- | --- | --- | --- |
| Vendor reference for PUND | `pundTest` | nvm | 17-segment PMU waveform, returns P, U, N, D, Psw, Qsw. Call with `UL` + `EX nvm pundTest(...)`, read with `GN`/`GP`. Parameter order must be read from the instrument with `GD nvm pundTest`; the manual gives no signature. |
| Vendor reference for PUND fatigue / endurance | `pundEndurance` | nvm | Fatigue trains between PUND tests, log-spaced loop counts. |
| ReRAM / PRAM / Flash | `reramSweep`, `reramEndurance`, `reramForming`, `pramSweep`, `pramEndurance`, `flashEndurance`, `flashProgramErase`, `doubleSweep(Seg)` | nvm | Same calling pattern. |
| C–V without CVU | `force_current_CV`, `meas_qscv` | QSCVulib | Quasistatic C–V with SMUs; needs 4200-PA preamplifiers. |
| C–V without CVU | `vlfcv_measure*`, `vlfcv_measure_sweep_freq` | VLowFreqCV | Very low frequency C–V using two SMUs. |
| Multi-segment SMU sweep | MultiSegmentSweep | MultiSegmentSweep_ulib | Up to 4 V or I segments; 4200-SMU / 4210-SMU only. |
| PMU references | PMU_SegArb_Example*, PMU_IV_sweep_Example, PMU_ScopeShot_Example | PMU_examples_ulib | Reference implementations for checking DKTS output. |

The plugin uses `UL`/`EX`/`GN` for its own `DKTSsmu` library. That does not establish that any listed reference module is installed, callable or validated. Verify each module and signature on the instrument before considering integration.

## Known gaps

- PMU per-point status (`S`/`SH`) and the raw reply are preserved; `parsePulseBlock` stores `pulseStatusRaw` and leaves `measurementStatus` as `unknown`. Derived analysis withholds inference for nonzero or malformed status, without rewriting the raw data. Do not interpret an undecoded code as normal, compliance or a device state. Decode only after confirming matching LPT/firmware documentation or collecting approved instrument evidence.
- The table describes code paths and offline assurance. Record the current 4200A hardware, settings and physical acceptance separately.
