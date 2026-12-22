#ifndef DKTS_CORUN_PLAN_H
#define DKTS_CORUN_PLAN_H
#include <math.h>
#include <stddef.h>
#include <stdint.h>
#include <limits.h>
/* This flat ABI supports one card, its two channels, and a separately wired SMU.
   It allows one independent seamless Segment Arb sequence per PMU channel.
   All source/measurement limits are explicit. No filename, opaque callback or hidden
   hardware identity crosses the ABI. See README for field ordering. */
enum { CFG_COUNT=21, OPT_COUNT=6, SEG_FIELDS=6, SMU_FIELDS=9, PMU_FIELDS=4,
       META_COUNT=32, MAX_SEGMENTS=2048, MAX_OUTPUT=15999 };
typedef struct { double start[MAX_SEGMENTS], end[MAX_SEGMENTS], time[MAX_SEGMENTS],
                 mstart[MAX_SEGMENTS], mstop[MAX_SEGMENTS];
                 long trig[MAX_SEGMENTS], relay[MAX_SEGMENTS], mode[MAX_SEGMENTS];
                 int count; uint64_t ticks; double bound; } CorunSeq;
typedef struct {
 int card, smu, rpm[2], nreads;
 double source[2], vrange[2], irange[2], limit[2], load[2];
 double bias, smu_vrange, smu_irange, smu_limit, plc, delay_factor;
 double loops, rate, first, interval, grace, margin, duration;
 CorunSeq seq[2];
} CorunPlan;
static inline int cr_int(double v,int lo,int hi){return isfinite(v)&&v>=lo&&v<=hi&&floor(v)==v;}
static inline int cr_between(double v,double lo,double hi){return isfinite(v)&&v>=lo&&v<=hi;}
static inline int cr_ticks(double t,uint64_t *n) {
 double ticks;
 if(!cr_between(t,0,604800))return 0;
 ticks=t*1e8;
 if(fabs(ticks-round(ticks))>fmax(1e-6, fabs(ticks)*2e-15))return 0;
 *n=(uint64_t)round(ticks);return 1;
}
static inline int cr_pmu_range(double ir,double sr,int rpm) {
 /* PMU User's Manual Rev B, section 3 (PMU-only and PMU+RPM tables).
    Firmware still validates range/model and pulse timing availability. */
 if(sr==40)return ir==0.8||ir==0.01||ir==0.0001;
 if(!rpm)return ir==0.2||ir==0.01;
 return ir==0.2||ir==0.01||ir==0.001||ir==0.0001||ir==0.00001||ir==0.000001||ir==0.0000001;
}
static inline int cr_sequence(CorunSeq *s,const double *rows,int len,double src,double vr,double rate) {
 int i, mode;uint64_t t,a,b;double start,end,mt,me;
 if(!rows||len<3*SEG_FIELDS||len>MAX_SEGMENTS*SEG_FIELDS||len%SEG_FIELDS)return 0;
 s->count=len/SEG_FIELDS;s->ticks=0;s->bound=0;
 for(i=0;i<s->count;i++){
  const double *x=rows+i*SEG_FIELDS;
  start=x[0];end=x[1];mt=x[4];me=x[5];
  if(!cr_between(start,-src,src)||!cr_between(end,-src,src)||
     !cr_between(start,-vr,vr)||!cr_between(end,-vr,vr)||
     !cr_ticks(x[2],&t)||t<2||!cr_int(x[3],0,2)||!cr_ticks(mt,&a)||!cr_ticks(me,&b))return 0;
  if(i&&start!=s->end[i-1])return 0;
  mode=(int)x[3];
  if((mode==0&&(a||b))||(mode!=0&&(b<=a||b>t)))return 0;
  if(UINT64_MAX-s->ticks<t)return 0;
  s->ticks+=t;
  s->start[i]=start;s->end[i]=end;s->time[i]=(double)t/1e8;
  s->mode[i]=mode;s->mstart[i]=(double)a/1e8;s->mstop[i]=(double)b/1e8;
  s->trig[i]=0;s->relay[i]=1;
  /* Conservative footprint, not a fabricated PMU count. Raw count from card later. */
  if(mode==1)s->bound+=1;
  if(mode==2)s->bound+=ceil(((double)(b-a)/1e8)*rate)+2;
 }
 /* Initial prototype requires a declared zero boundary, not silent source lowering.
    Nonzero in-sequence biases and multiple arbitrary plateaus are supported. */
 return s->start[0]==0&&s->end[s->count-1]==0&&s->bound>0;
}
static inline int cr_plan(CorunPlan*p,const double*cfg,int ncfg,const double*wa,int nwa,
 const double*wb,int nwb,const double*opts,int nopts,int nsmu,int npa,int npb,int nmeta) {
 int k;double rate,divisor,total;
 if(!p||!cfg||!opts||ncfg!=CFG_COUNT||nopts!=OPT_COUNT||nmeta!=META_COUNT||
    !cr_int(cfg[0],1,4)||!cr_int(cfg[1],1,8)||
    !cr_int(cfg[2],0,1)||!cr_int(cfg[3],0,1)||cfg[20]!=1||
    !cr_between(opts[0],1,1e12)||floor(opts[0])!=opts[0]||
    !cr_between(opts[1],1e3,200e6)||!cr_int(opts[4],1,MAX_OUTPUT/(2*SMU_FIELDS))||
    !cr_between(opts[2],0,604800)||!cr_between(opts[3],.001,604800)||
    !cr_between(opts[5],0,opts[3])||opts[5]==opts[3])return 0;
 p->card=(int)cfg[0];p->smu=(int)cfg[1];p->rpm[0]=(int)cfg[2];p->rpm[1]=(int)cfg[3];
 for(k=0;k<2;k++){
  p->source[k]=cfg[4+k];p->vrange[k]=cfg[6+k];p->irange[k]=cfg[8+k];
  p->limit[k]=cfg[10+k];p->load[k]=cfg[12+k];
  if((p->source[k]!=10&&p->source[k]!=40)||(p->vrange[k]!=10&&p->vrange[k]!=40)||
     !cr_pmu_range(p->irange[k],p->source[k],p->rpm[k])||
     !cr_between(p->limit[k],1e-9,p->source[k]==10?0.2:0.4)||
     !cr_between(p->load[k],1,1e7))return 0;
 }
 p->bias=cfg[14];p->smu_vrange=cfg[15];p->smu_irange=cfg[16];p->smu_limit=cfg[17];
 p->plc=cfg[18];p->delay_factor=cfg[19];
 if(!cr_between(p->smu_vrange,0.01,210)||!cr_between(p->smu_irange,1e-12,1.05)||
    !cr_between(p->smu_limit,1e-12,p->smu_irange)||
    !cr_between(p->bias,-p->smu_vrange,p->smu_vrange)||
    !cr_between(p->plc,0.01,10)||!cr_between(p->delay_factor,0.001,100))return 0;
 p->loops=opts[0];divisor=floor(200e6/opts[1]);if(divisor<1)return 0;
 rate=200e6/divisor;p->rate=rate;
 p->first=opts[2];p->interval=opts[3];p->nreads=(int)opts[4];p->grace=opts[5];p->margin=10;
 if(!cr_sequence(&p->seq[0],wa,nwa,p->source[0],p->vrange[0],rate)||
    !cr_sequence(&p->seq[1],wb,nwb,p->source[1],p->vrange[1],rate)||
    p->seq[0].ticks!=p->seq[1].ticks)return 0;
 total=(double)p->seq[0].ticks/1e8*p->loops;
 if(!cr_between(total,0.001,604800)||
    p->first+(p->nreads-1)*p->interval>=total||
    nsmu!=p->nreads*2*SMU_FIELDS||nsmu>MAX_OUTPUT||
    npa<PMU_FIELDS||npa>MAX_OUTPUT||npa%PMU_FIELDS||
    npb<PMU_FIELDS||npb>MAX_OUTPUT||npb%PMU_FIELDS||
    p->seq[0].bound*p->loops>npa/PMU_FIELDS||
    p->seq[1].bound*p->loops>npb/PMU_FIELDS)return 0;
 p->duration=total;return 1;
}
#endif
