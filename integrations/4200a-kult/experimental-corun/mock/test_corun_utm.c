#include <assert.h>
#include <stdio.h>
#include <string.h>
#include <math.h>
#include "keithley.h"
#include "corun_plan.h"
int PmusmuCorun(double*,int,double*,int,double*,int,double*,int,long,double*,int,double*,int,double*,int,double*,int,long*);
typedef struct {
 int64_t us,end;int calls,init,seqs,wrfs,on,rpm,force,starts,reads,abort,halt,offs,reset,fetches,zeros,baseline;
 int running,busy,failread,huge,instant,cleanup_fail,positive,setup_fail,start_fail,foreign,sentinel,latev,abort_delays,fetch_partial,baseline_fail,baseline_busy,lookup_positive;
 double rate,bias,duration,zero_time;
} Fake;
static Fake f;
int QueryPerformanceFrequency(LARGE_INTEGER*x){x->QuadPart=1000000;return 1;}
int QueryPerformanceCounter(LARGE_INTEGER*x){x->QuadPart=f.us;return 1;}
void Sleep(DWORD ms){f.us+=(int64_t)ms*1000;}
int getinstid(char*n,int*x){*x=n[0]=='P'?101:103;return f.lookup_positive?1:0;}
int pg2_init(int x,long m){assert(x==101&&m==1&&f.baseline==1);f.calls++;f.init++;return f.setup_fail?-55:0;}
int pulse_sample_rate(int x,double r){assert(x==101);f.rate=r;f.calls++;return 0;}
int pulse_ranges(int x,int c,double s,int vt,double v,int it,double i){assert(x==101&&c>=1&&c<=2&&s==10&&vt==2&&v==10&&it==2&&i==.01);f.calls++;return 0;}
int pulse_load(int x,long c,double imp){assert(x==101&&c>=1&&c<=2&&imp==1000000);f.calls++;return 0;}
int pulse_current_limit(int x,long c,double lim){assert(x==101&&c>=1&&c<=2&&lim>0);f.calls++;return 0;}
int seg_arb_sequence(int x,long c,long id,long n,double*a,double*b,double*t,long*tr,long*ss,long*m,double*ms,double*me){
 assert(x==101&&c>=1&&c<=2&&id==1&&n==3&&a[0]==0&&b[2]==0&&ss[0]==1&&tr[0]==0&&m[1]==2&&me[1]>ms[1]);
 f.duration=t[0]+t[1]+t[2];f.seqs++;f.calls++;return 0;
}
int seg_arb_waveform(int x,long c,long n,long*id,double*loops){assert(x==101&&c>=1&&c<=2&&n==1&&*id==1&&*loops==2);f.wrfs++;f.calls++;return 0;}
int pulse_output(int x,long c,long on){assert(x==101&&c>=1&&c<=2);f.calls++;if(on)f.on++;else{assert(!f.running||f.abort||f.halt);f.offs++;}return 0;}
int rpm_config(int x,long c,long mod,long val){assert(x==101&&c>=1&&c<=2&&mod==KI_RPM_PATHWAY&&val==KI_RPM_PULSE&&f.on==2);f.calls++;f.rpm++;return 0;}
int setmode(int x,long m,double v){assert(x==103&&(m==KI_INTGPLC||m==KI_DELAY_FACTOR)&&v>0);f.calls++;return 0;}
int rangev(int x,double v){assert(x==103&&v==2);f.calls++;return 0;}
int rangei(int x,double v){assert(x==103&&v==.001);f.calls++;return 0;}
int limiti(int x,double v){assert(x==103&&v==.0001);f.calls++;return 0;}
int forcev(int x,double v){assert(x==103);f.calls++;f.force++;f.bias=v;if(v==0){f.zeros++;f.zero_time=(double)f.us/1e6;}return 0;}
int pulse_exec(long m){assert(m==PULSE_MODE_SIMPLE&&f.seqs==2&&f.wrfs==2&&f.on==2&&f.rpm==2&&f.force==1);f.calls++;f.starts++;if(f.start_fail){if(f.foreign)f.busy=1;return -66;}f.running=!f.instant;f.end=f.us+(int64_t)(2*f.duration*1000000+.5);return 0;}
int pulse_exec_status(double*t){*t=99999; /* must NOT appear as a PMU or SMU timestamp */ if(f.busy)return 1;if(f.running&&f.us>=f.end)f.running=0;return f.running;}
static int read_one(int x,double*v,int q){assert(x==103&&f.running&&f.bias==.1);f.reads++;f.calls++;f.us+=q&&f.latev?50000:6000;*v=f.sentinel?f.sentinel==1?1e22:7e22:q?.1:-1e-6;return f.failread?-12:(f.positive?2:0);}
int intgi(int x,double*v){return read_one(x,v,0);}int intgv(int x,double*v){return read_one(x,v,1);}
int dev_abort(unsigned long*x){assert(!x&&f.starts==1);f.abort++;f.calls++;if(f.abort_delays)f.end=f.us+50000;else f.running=0;return 0;}
int pulse_halt(int x){assert(x==101);f.halt++;f.calls++;f.running=0;return 0;}
int pulse_chan_status(int x,int c,int*n){assert(x==101&&!f.running&&f.bias==0&&f.offs==0&&f.reset==0);*n=f.huge?1000:(c==1?3:5);return 0;}
int pulse_fetch(int x,int c,int a,int b,double*v,double*i,double*t,unsigned long*st){
 int j;assert(x==101&&!f.running&&f.bias==0&&f.offs==0&&f.reset==0&&a<=b);
 if(f.fetch_partial&&c==1&&b>a)b--;
 for(j=a;j<=b;j++){v[j-a]=c*.1+j*.001;i[j-a]=-j*1e-7;t[j-a]=j*.002+c*.0001;st[j-a]=0x80000000UL+(unsigned long)j;}
 f.fetches++;return 0;
}
int devint(void){
 if(!f.baseline){f.baseline++;f.calls++;if(f.baseline_busy)f.busy=1;return f.baseline_fail?-75:0;}
 assert(f.offs==2);f.reset++;f.calls++;f.bias=0;return f.cleanup_fail?-81:0;
}
static const double basecfg[]={1,3,1,1,10,10,10,10,.01,.01,.001,.001,1000000,1000000,.1,2,.001,.0001,1,1,1};
static const double basewa[]={0,.5,.01,0,0,0,.5,.5,.08,2,.01,.02,.5,0,.01,0,0,0};
static const double basewb[]={0,-.3,.02,0,0,0,-.3,-.3,.06,2,.01,.02,-.3,0,.02,0,0,0};
static const double baseopts[]={2,1000,.005,.04,3,.015};
static double cfg[21],wa[18],wb[18],opts[6],smu[54],pa[128],pb[128],meta[32];
static long receipt;
static void reset(void){
 memset(&f,0,sizeof(f));memcpy(cfg,basecfg,sizeof cfg);memcpy(wa,basewa,sizeof wa);memcpy(wb,basewb,sizeof wb);memcpy(opts,baseopts,sizeof opts);
 receipt=-1;memset(meta,0,sizeof meta);memset(pa,0,sizeof pa);memset(pb,0,sizeof pb);memset(smu,0,sizeof smu);
}
static int run(void){return PmusmuCorun(cfg,21,wa,18,wb,18,opts,6,513,smu,54,pa,128,pb,128,meta,32,&receipt);}
int main(void){
 reset();assert(run()==0&&receipt==513&&f.starts==1&&f.reads==6&&f.offs==2&&f.reset==1);
 assert(meta[3]==6&&meta[4]==6&&meta[5]==3&&meta[6]==3&&meta[7]==5&&meta[8]==5);
 assert(meta[9]<=meta[10]&&meta[10]<=meta[11]&&meta[11]<=meta[12]&&meta[12]<meta[13]);
 assert(smu[2]>=meta[12]&&smu[2]<smu[3]&&smu[3]<=smu[11]&&smu[8]==1);
 assert(pa[2]==.0001&&pb[2]==.0002&&pa[3]==2147483648.0&&smu[7]==-1e-6);
 reset();f.positive=1;assert(run()==0&&smu[6]==2&&receipt==513);
 reset();cfg[20]=0;assert(run()==-1&&f.calls==0&&receipt==0);
 reset();wb[14]=.03;assert(run()==-1&&f.calls==0&&receipt==0);
 reset();wa[6]=.4;assert(run()==-1&&f.calls==0&&receipt==0);
 reset();opts[3]=0;assert(run()==-1&&f.calls==0&&receipt==0);
 reset();f.busy=1;assert(run()==-8&&f.calls==0&&receipt==0);
 reset();f.failread=1;assert(run()==-3&&receipt==0&&f.abort==1&&f.offs==2&&f.reset==1&&meta[3]==1&&smu[8]==3);
 reset();f.huge=1;assert(run()==-5&&receipt==0&&meta[5]==1000&&meta[6]==32&&meta[7]==1000&&meta[8]==32);
 reset();f.instant=1;assert(run()==-4&&receipt==0&&f.reads==0&&meta[3]==0&&f.reset==1);
 reset();f.cleanup_fail=1;assert(run()==-6&&receipt==0&&meta[17]==-81);
 reset();f.setup_fail=1;assert(run()==-2&&receipt==0&&f.starts==0&&f.reset==1);
 reset();f.start_fail=1;assert(run()==-2&&receipt==0&&f.abort==0&&f.fetches==0&&f.reset==1);
 reset();f.start_fail=1;f.foreign=1;assert(run()==-2&&receipt==0&&f.abort==0&&f.offs==0&&f.reset==0&&f.zeros==1);
 reset();f.sentinel=1;assert(run()==-5&&receipt==0&&meta[24]==6&&meta[4]==0&&smu[7]==1e22&&smu[8]==4);
 reset();f.sentinel=2;assert(run()==-5&&receipt==0&&meta[24]==6&&smu[7]==7e22&&smu[8]==4);
 reset();f.latev=1;assert(run()==-7&&receipt==0&&meta[26]>0&&meta[27]==0&&meta[28]>0);
 reset();assert(run()==0&&meta[26]==3&&meta[27]==3&&pa[12]==1e22&&pb[20]==1e22);
 reset();f.failread=1;f.abort_delays=1;assert(run()==-3&&receipt==0&&f.abort==1&&meta[29]==0&&f.zero_time<(double)f.end/1e6&&f.zeros==1);
 reset();f.fetch_partial=1;assert(run()==-5&&receipt==0&&meta[5]==3&&meta[6]==2&&pa[8]==1e22&&meta[8]==5);
 reset();f.lookup_positive=1;assert(run()==0&&receipt==513&&f.baseline==1);
 reset();f.baseline_fail=1;assert(run()==-2&&receipt==0&&f.init==0&&f.starts==0&&f.reset==0&&meta[30]==-75);
 reset();f.baseline_busy=1;assert(run()==-8&&receipt==0&&f.init==0&&f.starts==0&&f.reset==0&&meta[31]==1);
 puts("23 mock-only UTM ABI, topology, Segment Arb setup, independent timing, raw data, cleanup cases passed");
 return 0;
}
