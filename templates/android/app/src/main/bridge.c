#include <jni.h>
#include "kernel.h"
JNIEXPORT jdoubleArray JNICALL Java_world_pit_tavi_MainActivity_evaluate(JNIEnv *e,jclass cls,jbyteArray a) {
    (void)cls;
    jsize n=(*e)->GetArrayLength(e,a);
    jbyte *p=(*e)->GetByteArrayElements(e,a,NULL);
    if (!p) return NULL;
    double result[64];
    tavi_eval((const uint8_t*)p,(size_t)n,result);
    (*e)->ReleaseByteArrayElements(e,a,p,JNI_ABORT);
    jdoubleArray out=(*e)->NewDoubleArray(e,tavi_values());
    if(out) (*e)->SetDoubleArrayRegion(e,out,0,tavi_values(),result);
    return out;
}
JNIEXPORT void JNICALL Java_world_pit_tavi_MainActivity_layoutChart(JNIEnv *e,jclass cls,jint i,jdoubleArray values,jdoubleArray data) {
    (void)cls;
    if(i<0||i>=tavi_charts()||(*e)->GetArrayLength(e,values)<tavi_values())return;
    int count=2*tavi_chart_size(i)+1;
    if((*e)->GetArrayLength(e,data)<count)return;
    double input[64]={0};
    if(tavi_values())(*e)->GetDoubleArrayRegion(e,values,0,tavi_values(),input);
    jdouble *dest=(*e)->GetDoubleArrayElements(e,data,NULL);
    if(!dest)return;
    tavi_chart_layout(i,input,dest);
    (*e)->ReleaseDoubleArrayElements(e,data,dest,0);
}
