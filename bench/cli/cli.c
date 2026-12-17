// Uses the reference buffered reader and output routine. Build with -DCASE=0,1,2.
#include "kernel.h"
#ifdef CPP
#include <algorithm>
#elif defined(TUNED)
#include "runtime.c"
#endif
int tavi_fields(void){return 4;}
const char *tavi_label(int i){(void)i;return "";}
void tavi_eval(const uint8_t*p,size_t n,double*out){
  const unsigned a=CASE==1?0:10,b=CASE==1?127:9,c=CASE==1?255:33;
  size_t x=0,y=0,z=0;
#ifdef TUNED
  if(CASE==0){x=words(p,n);y=chars(p,n);z=count(p,n,10);}
  else {x=count(p,n,a);y=count(p,n,b);z=count(p,n,c);}
#elif defined(CPP)
  if(CASE==0){
    bool prev=true;
    for(size_t i=0;i<n;i++){
      auto v=p[i];bool sep=v==32||(v>=9&&v<=13);
      x+=prev&&!sep;prev=sep;y+=(v&192)!=128;z+=v==10;
    }
  }else {
    x=std::count(p,p+n,a);y=std::count(p,p+n,b);z=std::count(p,p+n,c);
  }
#else
  int prev=1;
  for(size_t i=0;i<n;i++){
    unsigned v=p[i];
    if(CASE==0){int sep=v==32||(v>=9&&v<=13);x+=prev&&!sep;prev=sep;y+=(v&192)!=128;z+=v==10;}
    else{x+=v==a;y+=v==b;z+=v==c;}
  }
#endif
  out[0]=x;out[1]=y;out[2]=z;out[3]=n;
}
