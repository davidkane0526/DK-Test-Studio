#ifndef TEST_KEITHLEY_H
#define TEST_KEITHLEY_H
/* Mock declarations derived from LPT Rev D; not an original Keithley header. */
#include <stdint.h>
typedef uint32_t DWORD;
typedef struct {int64_t QuadPart;} LARGE_INTEGER;
int QueryPerformanceFrequency(LARGE_INTEGER*);int QueryPerformanceCounter(LARGE_INTEGER*);
void Sleep(DWORD);
#define KI_RPM_PATHWAY 1L
#define KI_RPM_PULSE 0L
#define KI_INTGPLC 2L
#define KI_DELAY_FACTOR 3L
#define PULSE_MODE_SIMPLE 0L
#define PMU_TEST_STATUS_IDLE 0
#define PMU_TEST_STATUS_RUNNING 1
int getinstid(char*,int*);
int pg2_init(int,long);
int pulse_sample_rate(int,double);
int pulse_ranges(int,int,double,int,double,int,double);
int pulse_load(int,long,double);
int pulse_current_limit(int,long,double);
int seg_arb_sequence(int,long,long,long,double*,double*,double*,long*,long*,long*,double*,double*);
int seg_arb_waveform(int,long,long,long*,double*);
int pulse_output(int,long,long);
int rpm_config(int,long,long,long);
int setmode(int,long,double);int rangev(int,double);int rangei(int,double);int limiti(int,double);int forcev(int,double);
int pulse_exec(long);int pulse_exec_status(double*);
int intgi(int,double*);int intgv(int,double*);
int dev_abort(unsigned long*);int pulse_halt(int);
int pulse_chan_status(int,int,int*);
int pulse_fetch(int,int,int,int,double*,double*,double*,unsigned long*);
int devint(void);
#endif
