# Experimental PMU + independent SMU co-run compilation checkpoint

This is a source-only development checkpoint, not an installed KULT module, plugin release, or instrument test.

- `corun_core.h`: standalone scheduling candidate with per-I/V host-clock call intervals, separate missed-window records, exact PMU software-status bracketing, abort-once and checked idle cleanup. The temporary probe horizon/capacity are for this prototype only, not product duration/count restrictions.
- `corun_mock.c`: mock-only test executable; no LPT library or instrument connection.
- `corun_kult_candidate.c`: native binding for an exclusively *preconfigured* two-channel PMU test and a separately configured SMU. It does not program the waveform, set bias, map RPM relays, own the final cleanup policy, or register a KULT UTM. Do not invoke this candidate directly.
- `CorunAbiProbe.c`: no-output UTM compile probe. All LPT function expressions are inside sizeof; no LPT call is evaluated.

## 2026-12-22 compile evidence

On an actual Windows computer with Keithley KULT V1.12.0.4, 32-bit installed LPTLIB.dll, MSVC 14.40 x86 and MinGW GCC 6.3:

- Original ABI probe compiled/linked against real lptlib.lib with pulse_exec, pulse_exec_status, pulse_output, intgi, intgv, meast and dev_abort imports.
- The scheduler and native binding compiled/linked with MSVC and the installed MinGW. Seven standalone mock cases passed in both compilers (no hardware imports in mock).
- Original KULT `new_lib` / `bld_lib` produced a 29,297-byte DLL for CorunAbiProbe in a process-local isolated KIUSER/KI_KULT_PATH. The missing NDCORE/NDVGM/etc. DLL search path was fixed by adding the existing sys/openint/dll directory to the build-process PATH only. Nothing was installed into the active library root.
- The KULT build generated its original wrapper and linked the native user library; that proof is for the no-output probe, not a registered full PMU/SMU UTM. No candidate or instrument output was executed.

Local official manual: Keithley 4200A-LPT-907-01 Rev. D, May 2024, sections 6-17 to 6-20 and 4-15/4-20. Nonblocking pulse_exec(0) uses the PMU internal trigger bus; status 1/0 is software running/idle, not a PMU card timestamp. Integrated I/V reads are sequential. The factory PMU_SMU_Sweep_Example performs its PMU and SMU tests sequentially on shared terminals; it does not prove concurrency on independent terminals.

## Next

Implement the actual UTM ABI (explicit verified instrument topology and full dual-PMU waveform preparation, independent SMU setting/ranges, actual I/V timestamps, raw rows and result receipt). Preserve protective cleanup and never overwrite previously recorded measurements. Compile through KULT, then test the distinct physical overlap on the actual instrument. Do not label status bracketing as electrical simultaneous sampling or publish this candidate to the official feed.
