/* USRLIB MODULE INFORMATION
 MODULE NAME: PmusmuCorun
 MODULE RETURN TYPE: int
 NUMBER OF PARMS: 18
 ARGUMENTS:
  cfg, D_ARRAY_T, Input, , ,
  ncfg, int, Input, 21,21,21
  wa, D_ARRAY_T, Input, , ,
  nwa, int, Input, 18,18,12288
  wb, D_ARRAY_T, Input, , ,
  nwb, int, Input, 18,18,12288
  opts, D_ARRAY_T, Input, , ,
  nopts, int, Input, 6,6,6
  token, long, Input, 1,1,2147483647
  smurows, D_ARRAY_T, Output, , ,
  nsmu, int, Input, 18,18,15984
  pa, D_ARRAY_T, Output, , ,
  npa, int, Input, 4,4,15996
  pb, D_ARRAY_T, Output, , ,
  npb, int, Input, 4,4,15996
  meta, D_ARRAY_T, Output, , ,
  nmeta, int, Input, 32,32,32
  receipt, long *, Output, , ,
 INCLUDES:
#include "keithley.h"
#include "corun_plan.h"
 END USRLIB MODULE INFORMATION
*/
/* USRLIB MODULE HELP DESCRIPTION
DKTS_PMU_SMU_CORUN_ABI_0_EXPERIMENTAL
Two channels of one PMU using explicit Segment Arb sequences; one independent
direct-wired SMU. Independent card and host clocks, no claim of electrical
simultaneity. All arrays return separate counts in meta. Experimental until
native build and bench overlap; use exclusively in a DKTS-owned EX session.
 END USRLIB MODULE HELP DESCRIPTION */
/* USRLIB MODULE PARAMETER LIST */
#include "keithley.h"
#ifdef _WIN32
#include <windows.h>
#endif
#include "corun_plan.h"
#include <stdlib.h>
#include <string.h>

int PmusmuCorun(double *cfg,int ncfg,double *wa,int nwa,double *wb,int nwb,
 double *opts,int nopts,long token,double *smurows,int nsmu,double *pa,int npa,
 double *pb,int npb,double *meta,int nmeta,long *receipt)
{
/* USRLIB MODULE CODE */
 const double missing=1e22; /* transport-safe absent marker; row kind/count determine validity */
 enum { M_RC=0,M_LPT=1,M_STAGE=2,M_SMU_ROWS=3,M_ACTIVE_ROWS=4,M_A_AVAILABLE=5,M_A_ROWS=6,
        M_B_AVAILABLE=7,M_B_ROWS=8,M_BIAS_BEGIN=9,M_BIAS_END=10,M_EXEC_BEGIN=11,M_EXEC_END=12,
        M_IDLE_OBSERVED=13,M_ZERO_STATUS=14,M_A_OFF=15,M_B_OFF=16,M_DEVINT=17,
        M_ABORT_STATUS=18,M_HALT_STATUS=19,M_IDLE_STATUS=20,M_RATE=21,M_DURATION=22,M_MISSED=23,
        M_INVALID_SMU=24,M_FINAL_IDLE_STATUS=25,M_ACTIVE_I=26,M_ACTIVE_V=27,M_LATE_ROWS=28,M_EARLY_ZERO=29,M_BASELINE_STATUS=30,M_BASELINE_IDLE=31 };
 enum { S_VALIDATE=1,S_LOOKUP=2,S_INIT=3,S_PMU=4,S_SMU=5,S_START=6,S_READ=7,
        S_WAIT=8,S_FETCH=9,S_CLEANUP=10 };
 enum { R_INVALID=-1,R_SETUP=-2,R_READ=-3,R_WAIT=-4,R_DATA=-5,R_CLEANUP=-6,R_NO_BRACKET=-7,R_BUSY=-8 };
 enum { K_NOT_BRACKETED=0,K_ACTIVE_BRACKET=1,K_MISSED=2,K_READ_FAILED=3,K_INVALID_READING=4,K_LATE_BRACKET=5 };
 CorunPlan *plan=NULL;
 int pmu=-1,smu=-1,rc=R_INVALID,stage=S_VALIDATE,status=0,q,k,j,ps,after,readrc,row=0,observed,got,count,offrc;
 int owned=0,smu_on=0,started=0,idle=0;
 long seqid=1;
 double elapsed=0,seqloops,now,due,edge,t0,t1,value,deadline,drain_deadline,base=0;
 double v[256],i[256],tm[256];unsigned long bits[256];
 LARGE_INTEGER freq,origin,tick;
 char pmu_name[]="PMU0",smu_name[]="SMU0";
 #define FAIL(code) do {rc=(code);goto failure;}while(0)
 #define LPT(expr) do {status=(expr);if(status<0)FAIL(R_SETUP);}while(0)
 #define NOW(dst) do { if(!QueryPerformanceCounter(&tick))FAIL(R_WAIT); (dst)=(double)(tick.QuadPart-origin.QuadPart)/(double)freq.QuadPart; }while(0)
 #define LOG(kind,before,after_code,code,val,begin,end) do { \
   double *r=smurows+SMU_FIELDS*row++; \
   r[0]=(double)j;r[1]=(double)q;r[2]=(begin);r[3]=(end);r[4]=(before);r[5]=(after_code);r[6]=(code);r[7]=(val);r[8]=(kind); \
   meta[M_SMU_ROWS]=row;if((kind)==K_ACTIVE_BRACKET){meta[M_ACTIVE_ROWS]+=1;meta[q?M_ACTIVE_V:M_ACTIVE_I]+=1;}else if((kind)==K_MISSED)meta[M_MISSED]+=1;else if((kind)==K_INVALID_READING)meta[M_INVALID_SMU]+=1;else if((kind)==K_LATE_BRACKET)meta[M_LATE_ROWS]+=1; \
 }while(0)
 if(!receipt)return R_INVALID;
 *receipt=0;
 if(!meta||nmeta!=META_COUNT)return R_INVALID;
 for(k=0;k<META_COUNT;k++)meta[k]=missing;
 meta[M_RC]=R_INVALID;meta[M_STAGE]=S_VALIDATE;meta[M_SMU_ROWS]=0;meta[M_ACTIVE_ROWS]=0;
 meta[M_A_ROWS]=0;meta[M_B_ROWS]=0;meta[M_MISSED]=0;meta[M_INVALID_SMU]=0;meta[M_ACTIVE_I]=0;meta[M_ACTIVE_V]=0;meta[M_LATE_ROWS]=0;
 if(token<=0||!smurows||!pa||!pb)return R_INVALID;
 plan=(CorunPlan*)calloc(1,sizeof(*plan));
 if(!plan)return R_INVALID;
 if(!cr_plan(plan,cfg,ncfg,wa,nwa,wb,nwb,opts,nopts,nsmu,npa,npb,nmeta))goto done;
 /* Defensive initialize caller-allocated tails. Counts still define valid rows. */
 for(k=0;k<nsmu;k++)smurows[k]=missing;
 for(k=0;k<npa;k++)pa[k]=missing;
 for(k=0;k<npb;k++)pb[k]=missing;
 if(!QueryPerformanceFrequency(&freq)||freq.QuadPart<=0||!QueryPerformanceCounter(&origin))goto done;
 meta[M_RATE]=plan->rate;meta[M_DURATION]=plan->duration;
 /* A fresh KXCI EX session owns the instrument. Do not reset an already-active pulse test. */
 stage=S_LOOKUP;
 pmu_name[3]=(char)('0'+plan->card);smu_name[3]=(char)('0'+plan->smu);
 status=getinstid(pmu_name,&pmu);
 if(status<0||pmu<0){rc=R_SETUP;goto done;}
 status=getinstid(smu_name,&smu);
 if(status<0||smu<0||smu==pmu){rc=R_SETUP;goto done;}
 ps=pulse_exec_status(&elapsed);meta[M_IDLE_STATUS]=ps;
 if(ps!=PMU_TEST_STATUS_IDLE){rc=R_BUSY;goto done;}
 /* pulse_exec starts enabled channels globally, not just this card. A
    caller-verified exclusive EX session must establish a fresh baseline for all
    other sources before configuring this test. Never perform this on an active
    or shared session. The ABI topology flag alone is not proof of ownership. */
 stage=S_INIT;status=devint();meta[M_BASELINE_STATUS]=status;
 if(status<0){rc=R_SETUP;goto done;}
 ps=pulse_exec_status(&elapsed);meta[M_BASELINE_IDLE]=ps;
 if(ps!=PMU_TEST_STATUS_IDLE){rc=R_BUSY;goto done;}
 owned=1;
 /* Reset chosen two-channel card to Segment Arb, not train-only Standard. */
 LPT(pg2_init(pmu,1));
 stage=S_PMU;
 LPT(pulse_sample_rate(pmu,plan->rate));
 seqloops=plan->loops;
 for(k=0;k<2;k++){
   CorunSeq *s=&plan->seq[k];
   LPT(pulse_ranges(pmu,k+1,plan->source[k],2,plan->vrange[k],2,plan->irange[k]));
   LPT(pulse_load(pmu,k+1,plan->load[k]));
   LPT(pulse_current_limit(pmu,k+1,plan->limit[k]));
   LPT(seg_arb_sequence(pmu,k+1,seqid,s->count,s->start,s->end,s->time,s->trig,s->relay,s->mode,s->mstart,s->mstop));
   LPT(seg_arb_waveform(pmu,k+1,1,&seqid,&seqloops));
 }
 /* RPM routing is explicit from tested topology; do not infer it from success of rpm_config.
    Configure both channels before biasing the independently wired SMU. */
 for(k=0;k<2;k++)LPT(pulse_output(pmu,k+1,1));
 /* On RPM, pulse_output prepares source; rpm_config establishes physical path. */
 for(k=0;k<2;k++)if(plan->rpm[k])LPT(rpm_config(pmu,k+1,KI_RPM_PATHWAY,KI_RPM_PULSE));
 stage=S_SMU;
 LPT(setmode(smu,KI_INTGPLC,plan->plc));
 LPT(setmode(smu,KI_DELAY_FACTOR,plan->delay_factor));
 LPT(rangev(smu,plan->smu_vrange));LPT(rangei(smu,plan->smu_irange));LPT(limiti(smu,plan->smu_limit));
 NOW(t0);meta[M_BIAS_BEGIN]=t0;
 smu_on=1;LPT(forcev(smu,plan->bias));NOW(t1);meta[M_BIAS_END]=t1;
 stage=S_START;
 NOW(t0);meta[M_EXEC_BEGIN]=t0;
 /* The start command is nonblocking, on the PMU internal trigger bus only.
    Keep its call interval; SMU integration timestamps use the host monotonic clock. */
 status=pulse_exec(PULSE_MODE_SIMPLE);
 if(status!=0)FAIL(R_SETUP); /* validation failure does not own a started pulse task */
 started=1;
 NOW(base);meta[M_EXEC_END]=base;deadline=base+plan->duration+plan->margin;
 for(j=0;j<plan->nreads;j++){
   due=base+plan->first+j*plan->interval;edge=fmin(base+plan->duration,due+plan->interval);
   stage=S_WAIT;
   for(;;){
     ps=pulse_exec_status(&elapsed);if(ps==PMU_TEST_STATUS_IDLE)goto confirmed_idle;
     if(ps!=PMU_TEST_STATUS_RUNNING){status=ps;meta[M_IDLE_STATUS]=ps;FAIL(R_WAIT);}
     NOW(now);if(now>=deadline)FAIL(R_WAIT);if(now>=due)break;
     Sleep((DWORD)fmax(1.0,fmin(10.0,ceil((due-now)*1000.0))));
   }
   for(q=0;q<2;q++){
     NOW(now);
     if(now>=edge||(q==0&&now>due+plan->grace)){
       LOG(K_MISSED,-1,-1,0,missing,now,now);
       if(q==0){q=1;LOG(K_MISSED,-1,-1,0,missing,now,now);break;}
       continue;
     }
     ps=pulse_exec_status(&elapsed);if(ps==PMU_TEST_STATUS_IDLE)goto confirmed_idle;
     if(ps!=PMU_TEST_STATUS_RUNNING){status=ps;meta[M_IDLE_STATUS]=ps;FAIL(R_WAIT);}
     NOW(t0);
     if(t0>=edge||(q==0&&t0>due+plan->grace)){
       LOG(K_MISSED,ps,-1,0,missing,t0,t0);
       if(q==0){q=1;LOG(K_MISSED,-1,-1,0,missing,t0,t0);break;}
       continue;
     }
     stage=S_READ;value=NAN;
     readrc=q?intgv(smu,&value):intgi(smu,&value);
     NOW(t1);after=pulse_exec_status(&elapsed);
     LOG((readrc<0||!isfinite(value))?K_READ_FAILED:
         (fabs(value)>=1e22?K_INVALID_READING:
         (after==PMU_TEST_STATUS_RUNNING?(t1<edge?K_ACTIVE_BRACKET:K_LATE_BRACKET):K_NOT_BRACKETED)),
         ps,after,readrc,isfinite(value)?value:missing,t0,t1);
     if(readrc<0||!isfinite(value)){status=readrc;FAIL(R_READ);}
     if(after==PMU_TEST_STATUS_IDLE)goto confirmed_idle;
     if(after!=PMU_TEST_STATUS_RUNNING){status=after;meta[M_IDLE_STATUS]=after;FAIL(R_WAIT);}
   }
 }
 stage=S_WAIT;
 for(;;){
   ps=pulse_exec_status(&elapsed);if(ps==PMU_TEST_STATUS_IDLE)goto confirmed_idle;
   if(ps!=PMU_TEST_STATUS_RUNNING){status=ps;meta[M_IDLE_STATUS]=ps;FAIL(R_WAIT);}
   NOW(now);if(now>=deadline)FAIL(R_WAIT);Sleep(10);
 }
confirmed_idle:
 idle=1;meta[M_IDLE_STATUS]=PMU_TEST_STATUS_IDLE;NOW(now);meta[M_IDLE_OBSERVED]=now;
 /* An idle transition substantially before the earliest planned end cannot
    certify a complete run (e.g. an external AB). Retain the partial data. */
 rc=(now+0.001<meta[M_EXEC_BEGIN]+plan->duration)?R_WAIT:0;
 goto retrieve;
failure:
 meta[M_STAGE]=stage;meta[M_LPT]=status;
 /* Abort only a task this UTM successfully started; retain failures. Do not
    enter data fetch without an independently observed idle state. */
 if(started&&!idle){
   meta[M_ABORT_STATUS]=dev_abort(NULL);
   /* Best effort withdrawal of the explicitly independent SMU bias immediately
      after the owned abort request, rather than retaining bias throughout the
      idle wait. If LPT denies the write while PMU is running, retry at retrieve. */
   if(smu_on){
     offrc=forcev(smu,0);meta[M_EARLY_ZERO]=offrc;
     if(offrc>=0){meta[M_ZERO_STATUS]=offrc;smu_on=0;}
   }
   if(QueryPerformanceCounter(&tick)){
     drain_deadline=(double)(tick.QuadPart-origin.QuadPart)/(double)freq.QuadPart+30;
     do{
       ps=pulse_exec_status(&elapsed);if(ps==PMU_TEST_STATUS_IDLE){idle=1;break;}
       Sleep(10);
       if(!QueryPerformanceCounter(&tick))break;
       now=(double)(tick.QuadPart-origin.QuadPart)/(double)freq.QuadPart;
     }while(now<drain_deadline);
   }
   if(!idle){
     meta[M_HALT_STATUS]=pulse_halt(pmu);
     ps=pulse_exec_status(&elapsed);idle=ps==PMU_TEST_STATUS_IDLE;meta[M_IDLE_STATUS]=ps;
   }else meta[M_IDLE_STATUS]=PMU_TEST_STATUS_IDLE;
 }
retrieve:
 /* Independent SMU bias is zeroed at the observed end. Capture PMU buffers
    before pulse_output(off) / devint, which can clear instrument state. */
 if(smu_on){status=forcev(smu,0);meta[M_ZERO_STATUS]=status;if(status<0&&rc==0)rc=R_CLEANUP;}
 if(started&&idle){
   if(rc==0)stage=S_FETCH;
   for(k=0;k<2;k++){
     double *out=k?pb:pa;
     int capacity=(k?npb:npa)/PMU_FIELDS;
     int available_index=k?M_B_AVAILABLE:M_A_AVAILABLE, rows_index=k?M_B_ROWS:M_A_ROWS;
     observed=0;status=pulse_chan_status(pmu,k+1,&observed);
     if(status<0||observed<0){if(rc==0){rc=R_DATA;meta[M_LPT]=status;}continue;}
     meta[available_index]=observed;
     count=observed<capacity?observed:capacity;
     if((observed>capacity||observed==0)&&rc==0)rc=R_DATA; /* never silently truncate */
     got=0;
     while(got<count){
       int block=count-got>256?256:count-got;
       /* Do not expose uninitialized buffer contents if a non-error status
          nevertheless fails to fill all requested data. */
       for(q=0;q<block;q++){v[q]=NAN;i[q]=NAN;tm[q]=NAN;bits[q]=0;}
       status=pulse_fetch(pmu,k+1,got,got+block-1,v,i,tm,bits);
       if(status<0){if(rc==0){rc=R_DATA;meta[M_LPT]=status;}break;}
       for(q=0;q<block;q++){
         int offset=(got+q)*PMU_FIELDS;
         if(!isfinite(v[q])||!isfinite(i[q])||!isfinite(tm[q]))break;
         out[offset]=v[q];out[offset+1]=i[q];
         out[offset+2]=tm[q];out[offset+3]=(double)bits[q]; /* raw uint32 exactly representable */
       }
       got+=q;meta[rows_index]=got;
       if(q<block){if(rc==0){rc=R_DATA;meta[M_LPT]=status;}break;}
     }
   }
 }
 if(rc==0&&meta[M_INVALID_SMU]>0)rc=R_DATA;
 if(rc==0&&(meta[M_ACTIVE_I]==0||meta[M_ACTIVE_V]==0))rc=R_NO_BRACKET;
 if(owned){
   /* If start did not succeed but another task is now active, it is not ours.
      Never abort or globally clear that task. The direct SMU bias above is zeroed.
      Actual DKTS transport must enforce exclusive instrument ownership. */
   if(!started){
     ps=pulse_exec_status(&elapsed);meta[M_IDLE_STATUS]=ps;
     if(ps!=PMU_TEST_STATUS_IDLE){if(rc==0)rc=R_BUSY;goto done;}
   }
   if(rc==0)stage=S_CLEANUP;
   /* For RPMs the vendor distinguishes source off from clearing physical
      connections. EX must own the entire test; devint includes clrcon. */
   offrc=pulse_output(pmu,1,0);meta[M_A_OFF]=offrc;if(offrc<0&&rc==0)rc=R_CLEANUP;
   offrc=pulse_output(pmu,2,0);meta[M_B_OFF]=offrc;if(offrc<0&&rc==0)rc=R_CLEANUP;
   offrc=devint();meta[M_DEVINT]=offrc;if(offrc<0&&rc==0)rc=R_CLEANUP;
   ps=pulse_exec_status(&elapsed);meta[M_FINAL_IDLE_STATUS]=ps;
   if(ps!=PMU_TEST_STATUS_IDLE&&rc==0)rc=R_CLEANUP;
 }
done:
 meta[M_RC]=rc;meta[M_STAGE]=stage;
 if(meta[M_LPT]==missing)meta[M_LPT]=status;
 if(rc==0)*receipt=token; /* orchestration receipt only, never electrical-overlap proof */
 free(plan);return rc;
 #undef LOG
 #undef NOW
 #undef LPT
 #undef FAIL
/* USRLIB MODULE END */
}
