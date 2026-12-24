// A full-language Tavi program as one executable: QuickJS-ng plus the bundled source in tavi_program.
// With TAVI_ENGINE_OBJECT the engine is linked from an object file. Otherwise it is compiled in here.
#ifndef _GNU_SOURCE
#define _GNU_SOURCE
#endif
#define QJS_BUILD_LIBC 1
#ifdef TAVI_ENGINE_OBJECT
#include "quickjs.h"
#include "quickjs-libc.h"
#else
#include "quickjs-amalgam.c"
#endif
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
extern const char tavi_program[];
extern const size_t tavi_program_size;

static JSValue bytes(JSContext *c,const void *p,size_t n){ return JS_NewArrayBufferCopy(c,p,n); }
static JSValue native_read(JSContext *c,JSValueConst self,int argc,JSValueConst *argv){
    (void)self;(void)argc;(void)argv;
    static uint8_t buf[65536];
    ssize_t n;
    do n=read(0,buf,sizeof buf); while(n<0&&errno==EINTR);
    if(n<0)return JS_ThrowInternalError(c,"read: %s",strerror(errno));
    return bytes(c,buf,(size_t)n);
}
static JSValue native_write(JSContext *c,JSValueConst self,int argc,JSValueConst *argv){
    (void)self;(void)argc;
    int fd;
    size_t n;
    if(JS_ToInt32(c,&fd,argv[0]))return JS_EXCEPTION;
    const char *s=JS_ToCStringLen(c,&n,argv[1]);
    if(!s)return JS_EXCEPTION;
    size_t put=fwrite(s,1,n,fd==2?stderr:stdout);
    JS_FreeCString(c,s);
    if(put!=n){ if(errno==EPIPE)exit(0); return JS_ThrowInternalError(c,"write: %s",strerror(errno)); }
    return JS_UNDEFINED;
}
static JSValue native_decode(JSContext *c,JSValueConst self,int argc,JSValueConst *argv){
    (void)self;(void)argc;
    size_t size;
    int64_t at,n;
    uint8_t *p=JS_GetArrayBuffer(c,&size,argv[0]);
    if(JS_ToInt64(c,&at,argv[1])||JS_ToInt64(c,&n,argv[2]))return JS_EXCEPTION;
    if(!n)return JS_NewString(c,"");
    if(!p||at<0||n<0||(uint64_t)at+(uint64_t)n>size)return JS_ThrowRangeError(c,"Invalid byte range");
    if(n>=3&&!memcmp(p+at,"\xEF\xBB\xBF",3)){at+=3;n-=3;}
    return JS_NewStringLen(c,(const char*)p+at,(size_t)n);
}
static JSValue native_encode(JSContext *c,JSValueConst self,int argc,JSValueConst *argv){
    (void)self;(void)argc;
    size_t n;
    const char *s=JS_ToCStringLen(c,&n,argv[0]);
    if(!s)return JS_EXCEPTION;
    JSValue out=bytes(c,s,n);
    JS_FreeCString(c,s);
    return out;
}
static JSContext *context(JSRuntime *rt){
    JSContext *c=JS_NewContext(rt);
    if(!c)return NULL;
    js_init_module_std(c,"qjs:std");
    js_init_module_os(c,"qjs:os");
    return c;
}
int main(int argc,char **argv){
    JSRuntime *rt=JS_NewRuntime();
    if(!rt)return 2;
    js_std_init_handlers(rt);
    JS_SetMaxStackSize(rt,4*1024*1024);
    js_std_set_worker_new_context_func(context);
    JSContext *c=context(rt);
    if(!c)return 2;
    JS_SetHostPromiseRejectionTracker(rt,js_std_promise_rejection_tracker,NULL);
    js_std_add_helpers(c,argc-1,argv+1);
    JSValue global=JS_GetGlobalObject(c),native=JS_NewObject(c);
    JS_SetPropertyStr(c,native,"read",JS_NewCFunction(c,native_read,"read",1));
    JS_SetPropertyStr(c,native,"write",JS_NewCFunction(c,native_write,"write",2));
    JS_SetPropertyStr(c,native,"decode",JS_NewCFunction(c,native_decode,"decode",3));
    JS_SetPropertyStr(c,native,"encode",JS_NewCFunction(c,native_encode,"encode",1));
    JS_SetPropertyStr(c,global,"__tavi",native);
    JS_FreeValue(c,global);
    int status=0;
    JSValue v=JS_Eval(c,tavi_program,tavi_program_size,"app",JS_EVAL_TYPE_MODULE);
    if(!JS_IsException(v))v=js_std_await(c,v);
    if(JS_IsException(v)){ fflush(stdout);js_std_dump_error(c);status=1; }
    JS_FreeValue(c,v);
    if(!status&&js_std_loop(c)){ fflush(stdout);js_std_dump_error(c);status=1; }
    if(fflush(stdout))status=1;
    js_std_free_handlers(rt);
    // The process is ending. The system takes the memory back faster than walking the heap would.
    return status;
}
