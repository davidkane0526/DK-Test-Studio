#ifndef DKTS_CORUN_CORE_H
#define DKTS_CORUN_CORE_H
#include <math.h>
#include <stddef.h>
/* No instrument calls in core; clock is host monotonic seconds. */
typedef struct {
 void *ctx;
 double (*now)(void*);
 int (*wait)(void*,double);
 int (*start)(void*);
 int (*status)(void*); /* exact 0 idle, 1 running */
 int (*read)(void*,int,double*); /* 0 I, 1 V, sequential */
 int (*request_abort)(void*);
 int (*off_after_idle)(void*);
 int (*is_cancelled)(void*);
 void (*record_sample)(void*,int,int,double,double,int,int,int,double,int);
} Co;
enum { NOT_BRACKETED=0, ACTIVE_BRACKET=1, MISSED=2, READ_FAILED=3 };
static int cr_now(const Co *p,double *last) {
 double n=p->now(p->ctx);
 if(!isfinite(n)||n<*last)return -1;
 *last=n;return 0;
}
static int co_run(const Co*p,int n,double step,double grace,double stop,double poll,int fuel) {
 int i,k,s,a,rc=0,off,cancelled_after;
 double t=-1,b=0,t0,t1,v,due,edge,abort_deadline;
 if(!p||!p->now||!p->wait||!p->start||!p->status||!p->read||!p->request_abort||!p->off_after_idle||!p->record_sample||n<1||n>4096||fuel<1||fuel>10000||!isfinite(step)||!isfinite(grace)||!isfinite(stop)||!isfinite(poll)||step<=0||grace<0||grace>=step||stop<=0||stop>120||poll<=0||poll>1||step*(n-1)>=stop)return -1;
 if((p->is_cancelled&&p->is_cancelled(p->ctx))||p->status(p->ctx)!=0||cr_now(p,&t))return -1;
 if(p->start(p->ctx)||cr_now(p,&t)){rc=-2;goto stop_owned;}
 b=t;
 for(i=0;i<n;i++) {
  due=b+i*step;edge=fmin(b+stop,due+step);
  if(cr_now(p,&t)){rc=-2;goto stop_owned;}
  if(t<due&&p->wait(p->ctx,due)){rc=-2;goto stop_owned;}
  for(k=0;k<2;k++) {
   if(p->is_cancelled&&p->is_cancelled(p->ctx)){rc=1;goto stop_owned;}
   if(cr_now(p,&t)){rc=-2;goto stop_owned;}
   if(t>=edge||(k==0&&t>due+grace)){
    p->record_sample(p->ctx,i,k,t,t,-1,-1,0,NAN,MISSED);
    if(k==0){p->record_sample(p->ctx,i,1,t,t,-1,-1,0,NAN,MISSED);break;}continue;
   }
   s=p->status(p->ctx);if(s==0)goto idle_owned;if(s!=1){rc=-2;goto stop_owned;}
   if(cr_now(p,&t)){rc=-2;goto stop_owned;}t0=t;
   if(t0>=edge||(k==0&&t0>due+grace)){
    p->record_sample(p->ctx,i,k,t0,t0,s,-1,0,NAN,MISSED);
    if(k==0){p->record_sample(p->ctx,i,1,t0,t0,-1,-1,0,NAN,MISSED);break;}continue;
   }
   v=NAN;a=p->read(p->ctx,k,&v);if(cr_now(p,&t)){rc=-2;goto stop_owned;}
   t1=t;s=p->status(p->ctx);cancelled_after=p->is_cancelled&&p->is_cancelled(p->ctx);
   p->record_sample(p->ctx,i,k,t0,t1,1,s,a,v,(a||!isfinite(v))?READ_FAILED:((s==1&&t1<edge&&!cancelled_after)?ACTIVE_BRACKET:NOT_BRACKETED));
   if(a||!isfinite(v)){rc=-2;goto stop_owned;}if(cancelled_after){rc=1;if(s==0)goto idle_owned;goto stop_owned;}if(s==0)goto idle_owned;if(s!=1){rc=-2;goto stop_owned;}
  }
 }
 for(i=0;i<fuel;i++){
  if(p->is_cancelled&&p->is_cancelled(p->ctx)){rc=1;goto stop_owned;}
  s=p->status(p->ctx);if(s==0)goto idle_owned;
  if(s!=1||cr_now(p,&t)||t>=b+stop||p->wait(p->ctx,fmin(b+stop,t+poll)))break;
 }
 rc=-2;
stop_owned:
 a=p->request_abort(p->ctx);
 if(cr_now(p,&t))return -3;
 abort_deadline=t+2.0;
 for(i=0;i<fuel;i++){
  s=p->status(p->ctx);
  if(s==0){off=p->off_after_idle(p->ctx);return (a||off)?-3:rc;}
  if(cr_now(p,&t)||t>=abort_deadline||p->wait(p->ctx,fmin(abort_deadline,t+poll)))break;
 }
 return -3; /* idle unconfirmed: escalate, not a success */
idle_owned:
 if(p->off_after_idle(p->ctx))return -3;
 return rc;
}
#endif