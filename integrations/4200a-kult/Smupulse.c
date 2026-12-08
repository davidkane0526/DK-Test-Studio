/* USRLIB MODULE INFORMATION

	MODULE NAME: Smupulse
	MODULE RETURN TYPE: int
	NUMBER OF PARMS: 22
	ARGUMENTS:
		drain,	long,	Input,	1,	1,	8
		gate,	long,	Input,	0,	0,	8
		start,	double,	Input,	0,	-21,	21
		stop,	double,	Input,	0,	-21,	21
		points,	long,	Input,	1,	1,	256
		onms,	long,	Input,	5,	5,	20000
		offms,	long,	Input,	5,	5,	20000
		gatev,	double,	Input,	0,	-21,	21
		dlim,	double,	Input,	1e-3,	0,	1
		dvr,	double,	Input,	20,	0,	20
		dir,	double,	Input,	1e-3,	0,	1
		glim,	double,	Input,	0,	0,	1
		gvr,	double,	Input,	0,	0,	20
		gir,	double,	Input,	0,	0,	1
		token,	long,	Input,	1,	1,	2147483647
		vd,	D_ARRAY_T,	Output,	,	,
		vdsize,	int,	Input,	1,	1,	256
		id,	D_ARRAY_T,	Output,	,	,
		idsize,	int,	Input,	1,	1,	256
		elapsed,	D_ARRAY_T,	Output,	,	,
		elapsedsize,	int,	Input,	1,	1,	256
		receipt,	long *,	Output,	,	,
	INCLUDES:
#include "keithley.h"
	END USRLIB MODULE INFORMATION
*/
/* USRLIB MODULE HELP DESCRIPTION
DKTS_SMU_PULSE_ABI_1

DKTS single-segment SMU pulse I-V (library DKTSsmu). Called by DK Test Studio over KXCI EX.
Range 0 (dir, gir) selects autorange; any other value fixes the current range.
	END USRLIB MODULE HELP DESCRIPTION */
/* USRLIB MODULE PARAMETER LIST */
#include "keithley.h"

int Smupulse( long drain, long gate, double start, double stop, long points, long onms, long offms, double gatev, double dlim, double dvr, double dir, double glim, double gvr, double gir, long token, double *vd, int vdsize, double *id, int idsize, double *elapsed, int elapsedsize, long *receipt )
{
/* USRLIB MODULE CODE */
    int d, g = 0, result = -1;
    char name[] = "SMU0";
    long n;
    double level, voltage, current, time;

    if (!receipt) return -1;
    *receipt = 0;
    if (!vd || !id || !elapsed ||
        drain < 1 || drain > 8 || gate < 0 || gate > 8 || drain == gate ||
        points < 1 || points > 256 || vdsize != points || idsize != points ||
        elapsedsize != points || token <= 0 ||
        onms < 5 || onms > 20000 || offms < 5 || offms > 20000 ||
        points * (onms + offms) > 120000 ||
        !(start >= -21.0 && start <= 21.0 && stop >= -21.0 && stop <= 21.0) ||
        (points == 1 && start != stop) ||
        !(dlim > 0.0 && dlim <= 1.0 && (dir == 0.0 || (dlim <= dir && dir <= 1.0)) && dvr > 0.0 && dvr <= 20.0))
        return -1;
    if (gate && !(gatev >= -21.0 && gatev <= 21.0 &&
        glim > 0.0 && glim <= 1.0 && (gir == 0.0 || (glim <= gir && gir <= 1.0)) && gvr > 0.0 && gvr <= 20.0))
        return -1;

    name[3] = (char)('0' + drain);
    if (getinstid(name, &d) != 0) return -2;
    if (gate) {
        name[3] = (char)('0' + gate);
        if (getinstid(name, &g) != 0) return -2;
    }

    /* EX initializes the system. Select ranges and program limits before bias. */
    if ((dir == 0.0 ? setauto(d) : 0) || rangev(d, dvr) || (dir > 0.0 && rangei(d, dir)) || limiti(d, dlim))
        goto close_outputs;
    if (gate && ((gir == 0.0 ? setauto(g) : 0) || rangev(g, gvr) || (gir > 0.0 && rangei(g, gir)) || limiti(g, glim) ||
                 forcev(g, gatev) || delay(offms)))
        goto close_outputs;
    if (enable(TIMER1)) goto close_outputs;

    for (n = 0; n < points; ++n) {
        level = n == points-1 ? stop :
            start + (stop - start) * n / (points - 1);
        if (mpulse(d, level, onms / 1000.0, &voltage, &current) ||
            meast(TIMER1, &time) || forcev(d, 0.0))
            goto close_outputs;
        vd[n] = voltage;
        id[n] = current;
        elapsed[n] = time;
        if (delay(offms)) goto close_outputs;
    }
    result = 0;

close_outputs:
    if (devint()) return -4;
    if (result == 0) *receipt = token;
    return result;
/* USRLIB MODULE END  */
} 		/* End Smupulse.c */
