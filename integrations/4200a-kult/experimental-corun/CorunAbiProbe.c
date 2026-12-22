/* USRLIB MODULE INFORMATION
 MODULE NAME: CorunAbiProbe
 MODULE RETURN TYPE: int
 NUMBER OF PARMS: 0
 ARGUMENTS:
 INCLUDES:
#include "keithley.h"
 END USRLIB MODULE INFORMATION
*/
/* USRLIB MODULE HELP DESCRIPTION
 DKTS independent local compile-only ABI probe. No instrument calls are evaluated.
 END USRLIB MODULE HELP DESCRIPTION
*/
#include "keithley.h"
int CorunAbiProbe(void)
{
/* USRLIB MODULE CODE */
    double t=0;
    return (int)(sizeof(pulse_exec(PULSE_MODE_SIMPLE))+sizeof(pulse_exec_status(&t))+sizeof(intgi(SMU1,&t))+sizeof(intgv(SMU1,&t))+sizeof(meast(TIMER1,&t))+sizeof(dev_abort(NULL))+sizeof(pulse_output(PMU1,1,0)));
/* USRLIB MODULE END */
}