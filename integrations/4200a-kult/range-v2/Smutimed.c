/* USRLIB MODULE INFORMATION

	MODULE NAME: Smutimed
	MODULE RETURN TYPE: int
	NUMBER OF PARMS: 21
	ARGUMENTS:
		chcfg,	D_ARRAY_T,	Input,	,	,
		nchcfg,	int,	Input,	6,	6,	24
		segs,	D_ARRAY_T,	Input,	,	,
		nsegs,	int,	Input,	4,	4,	448
		sense,	D_ARRAY_T,	Input,	,	,
		nsense,	int,	Input,	1,	1,	8
		opts,	D_ARRAY_T,	Input,	,	,
		nopts,	int,	Input,	6,	6,	6
		token,	long,	Input,	1,	1,	2147483647
		rv,	D_ARRAY_T,	Output,	,	,
		nrv,	int,	Input,	1,	1,	65536
		rt,	D_ARRAY_T,	Output,	,	,
		nrt,	int,	Input,	1,	1,	65536
		rd,	D_ARRAY_T,	Output,	,	,
		nrd,	int,	Input,	1,	1,	65536
		et,	D_ARRAY_T,	Output,	,	,
		net,	int,	Input,	2,	2,	65536
		ed,	D_ARRAY_T,	Output,	,	,
		ned,	int,	Input,	2,	2,	65536
		skipped,	long *,	Output,	,	,
		receipt,	long *,	Output,	,	,
	INCLUDES:
#include "keithley.h"
#include <time.h>
	END USRLIB MODULE INFORMATION
*/
/* USRLIB MODULE HELP DESCRIPTION
DKTS_SMU_TIMED_ABI_1

DKTS time bias by segment duration (library DKTSsmu). Called by DK Test Studio over KXCI EX.
Edges are timed with TIMER1 and have priority over readings; ranges stay fixed.
chcfg: per channel [smu, mode 0=V 1=I, rpm (pmu*10+ch, 0=none), limit, vrange, irange].
segs: per segment [duration ms, first read ms, read count, level per channel].
sense: channel index*2 + (0=current, 1=voltage).
opts: [channels, cycles, plc, delay factor, ms per reading, ms between readings].
rt = -1 marks a reading skipped because it could not finish before the next edge.
et/ed: start/end of each edge in ms; the last pair is the return to zero.
On failure receipt stays 0, et[0] holds the return code and ed[0] the failing LPT status.
-8: the run took 10 s longer than planned (timer stopped, e.g. by AB); outputs are set to 0.
	END USRLIB MODULE HELP DESCRIPTION */
/* USRLIB MODULE PARAMETER LIST */
#include "keithley.h"
#include <time.h>

int Smutimed( double *chcfg, int nchcfg, double *segs, int nsegs, double *sense, int nsense, double *opts, int nopts, long token, double *rv, int nrv, double *rt, int nrt, double *rd, int nrd, double *et, int net, double *ed, int ned, long *skipped, long *receipt )
{
/* USRLIB MODULE CODE */
    int ids[4], used[9], nchan, nseg, width, cycles, c, s, j, k, m, smu, mode, rpm, pid, stat = 0, result = -1;
    long reads = 0, ri = 0, ei = 0, total;
    double plc, dfactor, readest, rdstep, cyclems = 0.0, segstart, next, at, now, t0, t1, value, limit, vrange, irange, level;
    double prev[4], first[64], deadline;
    clock_t c0;
    char name[] = "SMU0";
    char pmu[] = "PMU0";
/* LPT calls fail only with a negative status; positive values are not errors. */
#define DKTS_LPT(call) ((stat = (call)) < 0)

    if (!receipt || !skipped) return -1;
    *receipt = 0;
    *skipped = 0;
    if (!chcfg || !segs || !sense || !opts || !rv || !rt || !rd || !et || !ed ||
        nopts != 6 || token <= 0)
        return -1;
    nchan = (int)opts[0];
    cycles = (int)opts[1];
    plc = opts[2];
    dfactor = opts[3];
    readest = opts[4];
    rdstep = opts[5];
    if (nchan < 1 || nchan > 4 || opts[0] != nchan || nchcfg != nchan * 6 ||
        cycles < 1 || cycles > 10000 || opts[1] != cycles ||
        !(plc >= 0.01 && plc <= 10.0) || !(dfactor > 0.0 && dfactor <= 100.0) ||
        !(readest > 0.0 && readest < 1000.0) || !(rdstep > 0.0 && rdstep <= 3600000.0))
        return -1;
    width = 3 + nchan;
    if (nsegs < width || nsegs % width) return -1;
    nseg = nsegs / width;
    if (nseg > 64 || nsense < 1 || nsense > 2 * nchan) return -1;

    for (j = 0; j <= 8; ++j) used[j] = 0;
    for (j = 0; j < nchan; ++j) {
        smu = (int)chcfg[j*6];
        mode = (int)chcfg[j*6+1];
        rpm = (int)chcfg[j*6+2];
        limit = chcfg[j*6+3];
        vrange = chcfg[j*6+4];
        irange = chcfg[j*6+5];
        if (smu < 1 || smu > 8 || smu != chcfg[j*6] || used[smu] ||
            (mode != 0 && mode != 1) || mode != chcfg[j*6+1] ||
            rpm < 0 || rpm != chcfg[j*6+2] || (rpm && (rpm < 11 || rpm > 84 || rpm % 10 < 1 || rpm % 10 > 2)) ||
            !(vrange > 0.0 && vrange <= 210.0) || !(irange > 0.0 && irange <= 1.05) ||
            !(limit > 0.0 && limit <= (mode ? vrange : irange)))
            return -1;
        used[smu] = 1;
    }
    for (k = 0; k < nsense; ++k) {
        j = (int)sense[k];
        if (j < 0 || j != sense[k] || j / 2 >= nchan) return -1;
        for (m = 0; m < k; ++m) if (sense[m] == sense[k]) return -1;
    }
    for (s = 0; s < nseg; ++s) {
        double dur = segs[s*width], start = segs[s*width+1], count = segs[s*width+2];
        if (!(dur >= 1.0 && dur <= 3600000.0) || !(start >= 0.0) ||
            !(count >= 0.0 && count <= 65536.0) || count != (long)count)
            return -1;
        if (count > 0 && start + (count - 1) * rdstep + readest * nsense > dur + 1e-9)
            return -1;
        for (j = 0; j < nchan; ++j) {
            double source_max = chcfg[j*6+1] ? chcfg[j*6+5] : chcfg[j*6+4];
            /* The 4200A-SCS datasheet lists 105% source/measure extension.
               Apply it only to the host-verified non-HV nominal voltage source
               ranges. Keep the programmed range and compliance unchanged.
               Explicit decimal endpoints avoid multiplication rounding up past
               the documented maximum; do not extend current or 200 V modes. */
            if (chcfg[j*6+1] == 0.0) {
                if (source_max == 0.2) source_max = 0.21;
                else if (source_max == 2.0) source_max = 2.1;
                else if (source_max == 20.0) source_max = 21.0;
            }
            level = segs[s*width+3+j];
            if (!(level >= -source_max && level <= source_max))
                return -1;
        }
        first[s] = cyclems;
        cyclems += dur;
        reads += (long)count;
    }
    total = reads * cycles;
    if (cyclems * cycles > 86400000.0 ||
        nrt != total || nrd != total || nrv != total * nsense ||
        net != (long)nseg * cycles + 1 || ned != net)
        return -1;

    for (j = 0; j < nchan; ++j) {
        name[3] = (char)('0' + (int)chcfg[j*6]);
        if (getinstid(name, &ids[j]) != 0) { result = -2; goto close_outputs; }
        rpm = (int)chcfg[j*6+2];
        if (rpm) {
            pmu[3] = (char)('0' + rpm / 10);
            if (getinstid(pmu, &pid) != 0) { result = -2; goto close_outputs; }
            /* Manual: instr_id is the pulse card or the instrument used in the test; try both. */
            if (DKTS_LPT(rpm_config(pid, rpm % 10, KI_RPM_PATHWAY, KI_RPM_SMU)) &&
                DKTS_LPT(rpm_config(ids[j], 1, KI_RPM_PATHWAY, KI_RPM_SMU))) { result = -3; goto close_outputs; }
        }
    }

    /* EX initializes the system. Fix ranges, limits and integration before the first edge. */
    for (j = 0; j < nchan; ++j) {
        mode = (int)chcfg[j*6+1];
        if (DKTS_LPT(setmode(ids[j], KI_INTGPLC, plc)) || DKTS_LPT(setmode(ids[j], KI_DELAY_FACTOR, dfactor)) ||
            DKTS_LPT(rangev(ids[j], chcfg[j*6+4])) || DKTS_LPT(rangei(ids[j], chcfg[j*6+5])) ||
            DKTS_LPT(mode ? limitv(ids[j], chcfg[j*6+3]) : limiti(ids[j], chcfg[j*6+3]))) {
            result = -3;
            goto close_outputs;
        }
    }
    if (enable(TIMER1) || meast(TIMER1, &t0)) { result = -5; goto close_outputs; }
    /* Watchdog on the PC clock, independent of TIMER1 (e.g. after AB): plan + 10 s. */
    c0 = clock();
    deadline = cycles * cyclems + 10000.0;

#define DKTS_NOW(x) do { if (meast(TIMER1, &(x))) { result = -5; goto close_outputs; } (x) = ((x) - t0) * 1000.0;     if ((double)(clock() - c0) * 1000.0 / CLOCKS_PER_SEC > deadline) { result = -8; goto close_outputs; } } while (0)
#define DKTS_WAIT(target) do { DKTS_NOW(now); } while (now < (target))

    for (c = 0; c < cycles; ++c) {
        for (s = 0; s < nseg; ++s) {
            segstart = c * cyclems + first[s];
            next = segstart + segs[s*width];
            DKTS_WAIT(segstart);
            et[ei] = now;
            for (j = 0; j < nchan; ++j) {
                level = segs[s*width+3+j];
                if (ei && level == prev[j]) continue;
                if (DKTS_LPT(chcfg[j*6+1] ? forcei(ids[j], level) : forcev(ids[j], level))) { result = -6; goto close_outputs; }
                prev[j] = level;
            }
            DKTS_NOW(t1);
            ed[ei++] = t1;
            for (k = 0; k < (int)segs[s*width+2]; ++k) {
                at = segstart + segs[s*width+1] + k * rdstep;
                DKTS_WAIT(at);
                if (now + readest * nsense > next) {
                    /* The next edge has priority over this reading. */
                    rt[ri] = -1.0;
                    rd[ri] = 0.0;
                    for (m = 0; m < nsense; ++m) rv[ri*nsense+m] = 0.0;
                    ++*skipped;
                    ++ri;
                    continue;
                }
                rt[ri] = now;
                for (m = 0; m < nsense; ++m) {
                    j = (int)sense[m];
                    if (DKTS_LPT(j % 2 ? intgv(ids[j/2], &value) : intgi(ids[j/2], &value))) { result = -7; goto close_outputs; }
                    rv[ri*nsense+m] = value;
                }
                DKTS_NOW(t1);
                rd[ri] = t1 - rt[ri];
                ++ri;
            }
        }
    }
    DKTS_WAIT(cycles * cyclems);
    et[ei] = now;
    for (j = 0; j < nchan; ++j)
        if (DKTS_LPT(chcfg[j*6+1] ? forcei(ids[j], 0.0) : forcev(ids[j], 0.0))) { result = -6; goto close_outputs; }
    DKTS_NOW(t1);
    ed[ei] = t1;
    result = 0;

#undef DKTS_WAIT
#undef DKTS_NOW
close_outputs:
    if (devint() < 0) result = result ? result : -4;
    if (result == 0) *receipt = token;
    else {
        /* Failure report without a new parameter: et[0] = return code, ed[0] = LPT status. */
        et[0] = result;
        ed[0] = stat;
    }
    return result;
#undef DKTS_LPT
/* USRLIB MODULE END  */
} 		/* End Smutimed.c */
