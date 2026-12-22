#include <assert.h>
#include <stdio.h>
#include <string.h>
#include "corun_core.h"
typedef struct {double t,end,read_dt;int starts,reads,aborts,offs,logs,bracket,missed,failed,uncertain,bad_status,never_idle,abort_rc,cancel,fail_read;double t0[8],t1[8];} Fake;
static double now(void *x){return ((Fake*)x)->t;}
static int wait(void*x,double due){((Fake*)x)->t=due;return 0;}
static int start(void*x){((Fake*)x)->starts++;return 0;}
static int status(void*x){Fake*f=x;if(!f->starts)return 0;if(f->bad_status&&!f->aborts)return -99;return f->never_idle||(!f->aborts&&f->t<f->end)?1:0;}
static int readq(void*x,int q,double*v){Fake*f=x;f->reads++;f->t+=f->read_dt;*v=q?0.25:-1e-6;return f->fail_read?-77:0;}
static int abortq(void*x){Fake*f=x;f->aborts++;return f->abort_rc;}
static int off(void*x){((Fake*)x)->offs++;return 0;}
static int cancel(void*x){return ((Fake*)x)->cancel;}
static void logq(void*x,int slot,int q,double t0,double t1,int sb,int sa,int rc,double v,int kind){Fake*f=x;int i=f->logs++;(void)slot;(void)q;(void)sb;(void)sa;(void)rc;(void)v;if(i<8){f->t0[i]=t0;f->t1[i]=t1;}if(kind==ACTIVE_BRACKET)f->bracket++;else if(kind==MISSED)f->missed++;else if(kind==READ_FAILED)f->failed++;else f->uncertain++;}
static int run(Fake*f,int n){Co ops={f,now,wait,start,status,readq,abortq,off,cancel,logq};return co_run(&ops,n,.05,.01,.20,.01,1000);}
int main(void){
 Fake f;
 memset(&f,0,sizeof f);f.end=.18;f.read_dt=.01;assert(run(&f,2)==0&&f.bracket==4&&f.offs==1&&f.aborts==0&&f.t1[0]<=f.t0[1]);
 memset(&f,0,sizeof f);f.end=.005;f.read_dt=.02;assert(run(&f,2)==0&&f.reads==1&&f.uncertain==1&&f.offs==1);
 memset(&f,0,sizeof f);f.end=.18;f.read_dt=.06;assert(run(&f,2)==0&&f.missed>=1&&f.bracket==0);
 memset(&f,0,sizeof f);f.end=.18;f.bad_status=1;assert(run(&f,2)==-2&&f.aborts==1&&f.offs==1);
 memset(&f,0,sizeof f);f.never_idle=1;assert(run(&f,2)==-3&&f.aborts==1&&f.offs==0);
 memset(&f,0,sizeof f);f.cancel=1;assert(run(&f,2)==-1&&f.starts==0&&f.aborts==0);
 memset(&f,0,sizeof f);f.end=.18;f.abort_rc=-3;f.fail_read=1;assert(run(&f,2)==-3&&f.failed==1&&f.aborts==1&&f.offs==1);
 puts("PASS 7 mock-only independent cadence, missed deadline, sequential I/V, idle bracket and cleanup cases");
 return 0;
}