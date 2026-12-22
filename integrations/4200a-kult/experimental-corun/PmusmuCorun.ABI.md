# Experimental flat KULT UTM: PmusmuCorun

**Native compile verified; not deployed, published, or validated on a 4200A.**\n23 simulated ABI cases pass; the full UTM has also compiled on the real Windows KULT SDK. The module is intentionally separate from the installed DKTSsmu library and official
plugin channel. The next step is native KULT compilation on the real installed SDK,
then a test on the instrument with independently wired channels.

## Why Segment Arb

The LPT Rev D manual (§6-54) requires a PMU using `pulse_train` to have at least one
valid sweep call. Two independent fixed pulse trains are therefore not a valid
standalone Standard-mode test. This candidate uses `pg2_init(card,1)`, two explicit
`seg_arb_sequence` definitions and `seg_arb_waveform` lists, `pulse_exec(0)` once.
It uses per-segment measure mode 1 (spot mean discrete) or 2 (waveform discrete),
not a Standard-mode spot-mean command or Clarius-only automatic posting API.
Actual PMU data availability must be determined from `pulse_chan_status` on each
channel after idle, not the computed sampling budget.

The initial ABI deliberately specifies the existing use case: both channels of
one 4225-PMU, one independently wired voltage-source SMU, one seamless sequence
per PMU channel, common sequence repeat count and equal total duration. Arbitrary
signed voltage plateaus within the sequences are allowed, with explicit zero
start/end boundaries; it is not a blanket multi-card or non-zero-boundary
arbitrary-waveform implementation. Segment transitions must be contiguous at
10 ns resolution; firmware independently validates card/range/timing capability.

## Input arrays (double, flat)

- `cfg[21]`:
  0 PMU card number (1–4); 1 SMU instrument number (1–8); 2/3 RPM present for
  channels A/B (0/1); 4/5 PMU source ranges (10/40 V); 6/7 fixed voltage
  measure ranges (10/40 V); 8/9 fixed current measure ranges (A); 10/11
  pulse source current limits (A); 12/13 explicit DUT load estimates (ohms);
  14 SMU bias (V); 15 SMU voltage range (V); 16 SMU current range (A);
  17 SMU compliance (A); 18 SMU integration (PLC); 19 delay factor;
  20 topology flag 1 = independent direct-wired SMU and exclusively owned EX
  session. **This flag is supplied only by the caller after actual topology
  resolution, never a guess or default.** RPM route selection is explicit;
  a successful RPM command does not prove an RPM is fitted.
- `wa`, `wb`: each row has 6 fields `[start_V,stop_V,duration_s,measure_type,
  measure_start_s,measure_stop_s]`. Both sequences have at least 3 segments.
  Measure type 0 = none (start/stop measure times zero), 1 = spot mean discrete,
  2 = waveform discrete. All active segments maintain the HEOR connection.
  TTL trigger output is low. Zero endpoints and equal durations are checked;
  no silently generated bias or voltage changes.
- `opts[6]` = `[repeat_count,PMU_sample_rate_Hz,SMU_first_offset_s,
  SMU_interval_s,SMU_pair_count,max_start_lateness_s]`. Sample rate chosen by
  documented upward rate quantization. A bounded, conservative footprint check
  uses each segment's measurement interval, not complete generated instructions.
  KXCI EX and GP require each array to contain fewer than 16,000 elements (KXCI Rev E, pp. 43/46); this ABI limits SMU output to 15,984 doubles (888 pairs), each PMU output to 15,996 doubles (3999 rows). It does
  not split a long physical waveform or silently truncate requested points.
  Long duration is supported within the representable sequence, data footprint
  and watchdog (currently up to seven days for the prototype); instrument
  firmware limits and KXCI transport timeout still apply.
- `token`: positive caller transaction receipt token.

The firmware's native pulse-source current limit is calculated from specified DUT
load; it is **not** a feedback SMU compliance guarantee. Range availability
follows the PMU-specific Rev B tables; actual timing/model range support is
validated by LPT/firmware.

## Output arrays

- `smurows`: exactly `SMU_pair_count * 2 * 9` doubles, rows from independent
  sequential I/V calls: `[slot, quantity(0=I/1=V), host_begin_s, host_end_s,
  PMU_status_before, PMU_status_after, LPT_read_status, raw_value,
  kind]`. kind 0 = not bracketed, 1 = PMU software-running before and after
  reading within its scheduling window (not proof of physical simultaneity),
  2 = missed deadline, 3 = failed read, 4 = finite vendor invalid reading (e.g. 1e22/5e22/7e22/1e23), 5 = late but software-status-bracketed. Missing values use explicit 1e22 marker
  only with a missing/failure kind; actual finite instrument readings including
  vendor sentinels remain unchanged. Never draw an invented zero for a missed read.
  Only the number of rows in meta[3] is valid. All unused tails are initialized to an absent marker after a valid input plan.
- `pa`, `pb`: caller-provided capacities, each multiple of 4 up to 15,996
  doubles; independent raw rows `[V,I,PMU_card_timestamp,raw_32bit_status]`.
  Counts derived from each channel's actual buffer; status copied exactly to
  double (all uint32 values exactly representable).
- `meta[32]`:
  0 return code; 1 first failing LPT status (where available); 2 execution stage
  (1 validation,2 lookup,3 init,4 PMU setup,5 SMU setup,6 start,7 read,8 wait,
  9 fetch,10 cleanup); 3 SMU rows; 4 status-bracketed rows; 5/6 A available/fetched;
  7/8 B available/fetched; 9/10 SMU force call begin/end (host monotonic seconds);
  11/12 pulse_exec call begin/end (host clock); 13 observed idle (host clock);
  14 SMU zero call status; 15/16 source off A/B status; 17 devint status;
  18 abort status; 19 card halt status; 20 observed idle status;
  21 selected sample rate; 22 planned duration; 23 missed SMU rows; 24 invalid sentinel SMU rows; 25 final post-cleanup idle status; 26/27 active on-time I and V row counts; 28 late status-bracketed rows; 29 early SMU zero attempt status after abort; 30 exclusive-session baseline devint status; 31 baseline idle status.
  Values 1e22 in metadata mean unavailable. Only the counts and documented
  flags define valid rows. No KXCI parsing/serialization proof yet.
- `receipt`: token only if orchestration, transfer and cleanup completed and at
  least one on-time status-bracketed row for each quantity exists, without invalid vendor sentinel readings. This is not a receipt of instrument
  calibration or measured physical overlap. Otherwise stays 0; partial raw rows
  remain available for diagnosis. Codes -1 invalid plan, -2 setup, -3 read,
  -4 wait/abort, -5 data retrieval/capacity, -6 cleanup, -7 no active bracket,
  -8 PMU already running.

Because pulse_exec is global, a caller-verified exclusive whole-instrument EX session is required, and devint establishes a baseline of other sources disabled after a verified idle state. The bare topology flag alone cannot attest ownership; the future DKTS transport must enforce it. SMU is biased immediately before the nonblocking PMU start; recorded call brackets
make lead-in explicit. SMU zero is attempted on observed end before fetching PMU
buffers, then outputs off followed by exclusive-session devint to clear RPM paths.
On failure after a successful start, sends one dev_abort, attempts early independent SMU zero (retries after idle if LPT rejects), polls idle, and attempts owned-card halt as fallback. A failed start cannot abort a different running task or fetch stale data. A substantially premature idle transition cannot produce a success receipt; never reports a cleanup failure as success. Host and
PMU timestamps are not merged into a fabricated common clock. No measurement data
or system files are opened or changed by this UTM.

## Local source-only regression

```sh
gcc -std=c99 -Wall -Wextra -Werror -I mock -I .   PmusmuCorun.c mock/test_corun_utm.c -lm -o /tmp/dkts-corun-test
/tmp/dkts-corun-test
```

23 standalone mock cases pass with GCC C99 -Wall -Wextra -Werror and UndefinedBehaviorSanitizer. The mock header is a hand-written test double using the manual's signatures.
It is **not** vendor SDK evidence; do not include mock/ when building KULT.
Use build-isolated-kult.ps1 on the actual available Windows KULT environment to compile PmusmuCorun.c and corun_plan.h into an isolated temporary library; this script compiled the exact candidate on David's Windows on 2026-12-22. A self-contained KULT installer and DKTS EX
transport are still required, with no overwrite of existing library or data.

Primary references:
- Keithley [4200A-LPT-907-01 Rev D May 2024](https://download.tek.com/manual/4200A-LPT-907-01D_LPT_May_2024.pdf), §1-8, §4-15/20, §6-10/12/17–20/22/27/36/40/44/54/64/68–72, §7-2.
- [Keithley KXCI Rev E March 2025](https://download.tek.com/manual/4200A-KXCI-907-01E_March2025.pdf), EX and GP array length strictly below 16,000. A later explicit chunk/cursor protocol is needed for longer recordings, not repeated GP reads treated as pagination.
- [4200A-PMU-900-01 Rev B March 2023](https://download.tek.com/manual/4200A-PMU-900-01B_March_2023.pdf), §3 fixed ranges, §4 power budget. Its valid system configurations include high-power SMUs with PMUs, not a promise of independent simultaneous LPT readings.

## Native compilation evidence (2026-12-22 11:16 SGT)

On David's Windows, KULT V1.12 original `new_lib` / `bld_lib` for the exact `0ec54be7` candidate built `DKTSCoRunCompile.dll` (57,049 bytes; SHA-256 `071b5eaadbde9c980a3748f181b334a346117c4caa9f35004b592a7dfa50856f`). The actual generated `w_PmusmuCorun.c` wrapper compiled with all 18 arguments: four input arrays at indices 0/2/4/6, size fields 1/3/5/7, token 8, four result arrays 9/11/13/15 with size fields 10/12/14/16, and long receipt 17. The original KULT linked the genuine LPT import libraries. The active installed library root was confirmed unchanged. This is real native compilation, not EX/GP invocation, hardware operation, or evidence of electrical overlap.

### Experimental host-side wire adapter

`corun-wire.cjs` is a **pure, unregistered** host-side ABI compiler/parser; it
does not connect to KXCI, send commands or install a library. It serializes the
exact flat eighteen-parameter `EX DKTSCoRunCompile PmusmuCorun(...)` wrapper
compiled in the isolated KULT proof (not an installed production library). It
validates explicit source ranges, signed levels, equal timebases, 10 ns grid,
conservative capacity and a caller-resolved topology record. `cfg[20]` is
generated only after the caller's explicit exclusive lease and complete RPM
mapping record match the card, channels and direct SMU. This is **not** itself
a real transport lease or proof of wiring.

Under KXCI Rev E, GP uses one-based parameter indexes: metadata `GP 16 32`,
receipt `GP 18`, then `GP 10 <SMU rows*9>`, `GP 12 <A rows*4>`,
`GP 14 <B rows*4>`. Zero-count queries are omitted. All arrays contain strictly
fewer than 16000 doubles. The parser requires matching lease, device serial,
per-attempt ID/receipt token, externally established EX completion/idle and an
opaque result header tied to its exact prepared plan; the future transport
must establish that binding, serialize each EX and revoke ownership on
disconnect. Negative return with zero receipt is diagnostic-only and must not
be treated as completed data. The raw arrays retain independent PMU and host
timebases, unsigned 32-bit status, missing/invalid sentinel and row kinds.
No result is automatically stored or labeled physical simultaneous sampling.

Eight Node tests cover exact parameter positions, rejected unknown topology,
negative signed levels, duration/range/capacity checks, result/receipt binding,
partial raw rows, zero-count/invalid GP handling and malformed classifications.
Run `node --test integrations/4200a-kult/experimental-corun/corun-wire.test.cjs`.
Real DKTS exclusive-session integration, remote module signature verification,
actual GP exchange and calibrated physical testing remain separate.

The separate `corun-task.cjs` transaction state machine accepts an injected,
owned controller. It checks idle SP and PMU, verifies the full 18-parameter GD
signature, sends one EX, waits for instrument idle without AB even on stop, then
binds the exact validated header to its limited GP reads and restores DE only
after completed readable results. On uncertain execution the controller must
quarantine the session; no global cleanup is attempted. Three injected
controller tests cover success, deferred cancellation, busy, wrong signature,
connection loss, timeout and mismatched receipt. This is still not registered
in the shipped plugin; the real controller must implement acquire/bind/release
and scoped command dispatch.

The dedicated `install-DKTSCoRun.cmd` / `install-DKTSCoRun.ps1` installer is for
the actual 4200A KULT Windows environment, using the same native source.
Close KXCI/Clarius only to register a new library, execute the installer once,
then restart KXCI. It refuses to replace any existing library/DLL/header and
does not run a UTM or touch measurement data. The active installation on the
instrument has not yet been exercised; the earlier KULT compilation was isolated.
