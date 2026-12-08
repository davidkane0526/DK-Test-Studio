/* USRLIB MODULE INFORMATION

	MODULE NAME: Dktstiming
	MODULE RETURN TYPE: int
	NUMBER OF PARMS: 7
	ARGUMENTS:
		smu,	long,	Input,	3,	1,	8
		level,	double,	Input,	0.1,	-1,	1
		onms,	long,	Input,	5,	5,	200
		mode,	long,	Input,	0,	0,	3
		ms,	D_ARRAY_T,	Output,	,	,
		mssize,	int,	Input,	24,	24,	24
		receipt,	long *,	Output,	,	,
	INCLUDES:
#include "keithley.h"
	END USRLIB MODULE INFORMATION
*/
/* USRLIB MODULE HELP DESCRIPTION
DKTS diagnostic (v2): times each SMU step on one SMU (|level| <= 1 V, 1 mA limit). Every step is timed on
its own and a failing step does not stop the rest. mode 0 default, 1 KI_INTGPLC 0.01, 2 KI_DELAY_FACTOR 0.1,
3 both. ms = 3 repeats x 8 values: mpulse, forcev 0, intgi, intgv, built pulse (forcev level, delay onms,
intgi, intgv, forcev 0), its measurement part, pulsev (output off afterwards), meast overhead.
A failed step is stored as -1000 - LPT error code.
	END USRLIB MODULE HELP DESCRIPTION */
/* USRLIB MODULE PARAMETER LIST */
#include "keithley.h"

static double dkts_now(void)
{
    double t = 0.0;
    meast(TIMER1, &t);
    return t;
}

int Dktstiming( long smu, double level, long onms, long mode, double *ms, int mssize, long *receipt )
{
/* USRLIB MODULE CODE */
    int d, rc, k;
    char name[] = "SMU0";
    long rep;
    double v, i, t0, t1, tm;

    if (!receipt || !ms) return -1;
    *receipt = 0;
    if (smu < 1 || smu > 8 || mssize != 24 || mode < 0 || mode > 3 ||
        onms < 5 || onms > 200 || !(level >= -1.0 && level <= 1.0))
        return -1;
    for (k = 0; k < 24; ++k) ms[k] = 0.0;
    name[3] = (char)('0' + smu);
    if (getinstid(name, &d) != 0) return -2;

    if (rangev(d, 2.0) || rangei(d, 1e-3) || limiti(d, 1e-3)) { devint(); return -3; }
    if ((mode & 1) && setmode(d, KI_INTGPLC, 0.01)) { devint(); return -5; }
    if ((mode & 2) && setmode(d, KI_DELAY_FACTOR, 0.1)) { devint(); return -6; }
    if (enable(TIMER1)) { devint(); return -7; }

#define DKTS_STEP(slot, call) \
    t0 = dkts_now(); rc = (call); t1 = dkts_now(); \
    ms[rep*8+(slot)] = rc ? -1000.0 - rc : (t1 - t0) * 1000.0;

    for (rep = 0; rep < 3; ++rep) {
        DKTS_STEP(0, mpulse(d, level, onms / 1000.0, &v, &i))
        DKTS_STEP(1, forcev(d, 0.0))
        DKTS_STEP(2, intgi(d, &i))
        DKTS_STEP(3, intgv(d, &v))

        /* Built pulse: output on at level, wait, measure, back to 0 V. */
        t0 = dkts_now();
        rc = forcev(d, level);
        if (!rc) rc = delay(onms);
        tm = dkts_now();
        if (!rc) rc = intgi(d, &i);
        if (!rc) rc = intgv(d, &v);
        t1 = dkts_now();
        forcev(d, 0.0);
        ms[rep*8+4] = rc ? -1000.0 - rc : (dkts_now() - t0) * 1000.0;
        ms[rep*8+5] = rc ? -1000.0 - rc : (t1 - tm) * 1000.0;

        DKTS_STEP(6, pulsev(d, level, onms / 1000.0))
        DKTS_STEP(7, 0)
        delay(20);
    }
#undef DKTS_STEP

    if (devint()) return -4;
    *receipt = 1;
    return 0;
/* USRLIB MODULE END  */
} 		/* End Dktstiming.c */
