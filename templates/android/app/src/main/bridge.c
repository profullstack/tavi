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
    jdoubleArray out=(*e)->NewDoubleArray(e,tavi_fields());
    if(out) (*e)->SetDoubleArrayRegion(e,out,0,tavi_fields(),result);
    return out;
}
