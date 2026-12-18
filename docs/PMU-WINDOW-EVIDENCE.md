# 4200A PMU: reading the high and low windows

Standard **Pulse I–V → sweep/input settings → measurement window → Acquisition levels** (Chinese: **测量窗口 → 采集电平**). **High only / 仅高电平** remains the default. Choose **High + low / 高＋低电平** explicitly for a spot sweep when both mean levels are wanted. This selects a second sampling window, not a second channel or another sweep. It can change measurement time; do not change a pre-existing scientific protocol silently. Waveform/Segment ARB programs are unaffected.

| Acquisition | KXCI fields requested, in order | Saved interpretation |
|---|---|---|
| Waveform | V, I, T, S | Original per-sample V/I/time and raw S; no invented low fields |
| Spot, high only | VH, IH, TH, SH | Original high V/I/time and raw SH |
| Spot, high + low | VH, IH, TH, SH, VL, IL, TL, SL | Two measured windows, one pulse index; distinct times and original status words. Existing X, V and I retain their high-window meaning. |

The dual-window case uses `:PMU:MEASURE:PIV ch,1,1`; high-only still uses `ch,1,0`. Data cursors advance by actual returned **records**, not the number of values or requested windows. A dual record with a valid high window but a missing/unparseable/overflow low numeric field retains other valid values; that field is missing, the row is partial and the run is not declared complete. A bad field count or invalid compulsory high field is rejected, never realigned by guessing. A short final count separately reports planned versus acquired. A parse failure is not a physical status flag.

Use the history or plot **original/raw CSV export** and retain the project. Inspect **Pulse Status Raw** (S or SH), **Pulse Low Status Raw** (SL, when acquired), **Time in Pulse**, **Time in Pulse Low** and **KXCI Raw**. The original response retains the written numeric representation per record; numeric columns are binary64 data, not the rounded plotted labels. A compact Outputs CSV is a selected projection, not the original. A previous four-field run has no low window that can be reconstructed after the fact.

## Why a nonzero status is not automatically an error

[Keithley KXCI Rev F, §7 pp. 7-7–7-9, 7-15, 7-34–7-35](https://download.tek.com/manual/4200A-KXCI-907-01F_Sept2026.pdf#page=142) specifies the KXCI fields, ordering and acquisition modes. The separately documented [LPT Rev E, pulse_fetch, §6 pp. 6-24–6-25](https://download.tek.com/manual/4200A-LPT-907-01E_LPT_Aug_2026.pdf) defines a 32-bit word that includes channel/range/mode as well as skipped, overflow and compliance information. Neither document establishes that every KXCI S/SH/SL for every firmware uses this exact LPT word. We do not assign an LPT label to KXCI data based only on a nonzero word or one coincident numeric match.

Only if you independently obtained an LPT `pulse_fetch` word, compare it offline with a corresponding KXCI word (the following numbers are illustrative, not hardware measurements):

```sh
node tools/pmu-status-reference.cjs --kxci 00065537 --lpt 0x00010001
```

With KXCI alone omit `--lpt`: the raw token is kept and its meaning remains unverified. For LPT the decoder reports the published fields, distinguishes an inapplicable LLEC result from a failure, and leaves unlisted field patterns unlabeled. Integer comparison accepts unsigned decimal or 0x-prefixed hexadecimal only.

**Physical validation still open:** preserve channel, actual 4225-PMU card firmware (if available in a SystemUtil `instrumentinfo` / `fwver` receipt), chassis software version, wiring/ranges, the exact field request, and simultaneous/condition-matched acquisition evidence from each interface. Chassis `*IDN?` is not card firmware. Software fixtures do not prove matching bit semantics, electrical accuracy, physical switch-off or real sampling speed.
