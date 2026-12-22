/* Compile/link candidate only: not registered as a KULT module or executed.
   The caller MUST have exclusively configured the two PMU channels and a separate
   SMU (not an RPM-shared terminal) before passing this context. Retains raw readings
   and host call intervals; ACTIVE_BRACKET is software evidence only. */
#include "keithley.h"
#include "corun_core.h"
typedef struct {
 INSTR_ID smu,pmu_a,pmu_b;
 long ch_a,ch_b;
 LARGE_INTEGER freq,origin;
 int *cancel;
 void *owner;
 void (*record)(void*,int,int,double,double,int,int,int,double,int);
 int (*cleanup_smu)(void*);
} KultContext;
static double k_now(void*x){KultContext*k=x;LARGE_INTEGER t;if(!QueryPerformanceCounter(&t)||k->freq.QuadPart<=0)return NAN;return (double)(t.QuadPart-k->origin.QuadPart)/(double)k->freq.QuadPart;}
static int k_wait(void*x,double due){double rem=due-k_now(x);if(!isfinite(rem)||rem>120)return -1;if(rem>0)Sleep((DWORD)ceil(rem*1000.0));return 0;}
static int k_start(void*x){(void)x;return pulse_exec(PULSE_MODE_SIMPLE);}
static int k_status(void*x){double elapsed=0;(void)x;return pulse_exec_status(&elapsed);}
static int k_read(void*x,int q,double*v){KultContext*k=x;return q?intgv(k->smu,v):intgi(k->smu,v);}
static int k_abort(void*x){(void)x;return dev_abort(NULL);}
static int k_off(void*x){KultContext*k=x;int a=pulse_output(k->pmu_a,k->ch_a,0);int b=pulse_output(k->pmu_b,k->ch_b,0);int c=k->cleanup_smu(k->owner);return a?a:(b?b:c);}
static int k_cancel(void*x){KultContext*k=x;return k->cancel&&*k->cancel;}
static void k_log(void*x,int slot,int q,double t0,double t1,int sb,int sa,int rc,double v,int kind){KultContext*k=x;k->record(k->owner,slot,q,t0,t1,sb,sa,rc,v,kind);}
/* No default hardware IDs or setpoints. This symbol is compiled as an isolated DLL
   solely to validate the binding against installed import library. */
__declspec(dllexport) int dkts_corun_candidate(KultContext*k,int n,double step,double grace,double stop){
 if(!k||!k->record||!k->cleanup_smu||(k->ch_a!=1&&k->ch_a!=2)||(k->ch_b!=1&&k->ch_b!=2)||(k->pmu_a==k->pmu_b&&k->ch_a==k->ch_b))return -1;
 if(!QueryPerformanceFrequency(&k->freq)||!QueryPerformanceCounter(&k->origin))return -1;
 {Co ops={k,k_now,k_wait,k_start,k_status,k_read,k_abort,k_off,k_cancel,k_log};return co_run(&ops,n,step,grace,stop,.01,10000);}
}