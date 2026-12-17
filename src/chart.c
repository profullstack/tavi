// Shared layout for SwiftUI, Android Canvas, Cairo and terminals.
// Caller supplies 2*n+1 doubles. No allocation or string parsing on redraw.
#include <math.h>
static const TaviSeries *series(int i){return &tavi_series[i];}
int tavi_charts(void){return (int)(sizeof(tavi_series)/sizeof(*tavi_series));}
int tavi_chart_type(int i){return series(i)->kind;}
int tavi_chart_size(int i){return series(i)->n;}
const char *tavi_chart_title(int i){return series(i)->title;}
const char *tavi_chart_label(int i,int j){return series(i)->labels?series(i)->labels[j]:"";}
void tavi_chart_layout(int i,const double *values,double *buf){
    const TaviSeries *s=series(i);
    const int n=s->n, circular=s->kind==4||s->kind==5;
    double lo=0,hi=0;
    for(int j=0;j<n;j++){
        int k=s->points[j].slot;
        double v=k<0?s->points[j].number:values[k];
        if(!isfinite(v)||(circular&&v<0))v=0;
        buf[j]=v;
        if(v>hi)hi=v;
        if(v<lo)lo=v;
    }
    // Divide before subtracting or summing to avoid overflow at DBL_MAX.
    double scale=hi>-lo?hi:-lo;
    if(scale==0)scale=1;
    if(circular){
        double sum=0,part=0;
        for(int j=0;j<n;j++)sum+=buf[j]/scale;
        for(int j=0;j<n;j++){
            part+=buf[j]/scale;
            buf[n+j]=sum?part/sum:0;
        }
        buf[2*n]=0;
    }else{
        double span=hi/scale-lo/scale;
        double zero=span?(-lo/scale)/span:0;
        for(int j=0;j<n;j++)buf[n+j]=span?zero+(buf[j]/scale)/span:0;
        buf[2*n]=zero;
    }
}
