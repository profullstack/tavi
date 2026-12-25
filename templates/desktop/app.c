// Linux GTK3 front end. Link against the GTK3 runtime on minimal build hosts.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "kernel.h"
typedef void* Widget;
typedef void (*Callback)(void);
extern void gtk_init(int*,char***),gtk_main(void),gtk_main_quit(void);
extern Widget gtk_window_new(int),gtk_box_new(int,int),gtk_label_new(const char*);
extern Widget gtk_text_view_new(void),gtk_text_view_get_buffer(Widget);
extern Widget gtk_scrolled_window_new(Widget,Widget);
extern void gtk_text_buffer_set_text(Widget,const char*,int),gtk_text_view_set_wrap_mode(Widget,int);
extern void gtk_window_set_title(Widget,const char*),gtk_window_set_default_size(Widget,int,int);
extern void gtk_container_set_border_width(Widget,unsigned),gtk_container_add(Widget,Widget);
extern void gtk_widget_show_all(Widget),gtk_box_pack_start(Widget,Widget,int,int,unsigned);
extern void gtk_label_set_text(Widget,const char*),gtk_label_set_xalign(Widget,float);
extern const char *gtk_label_get_text(Widget);
extern void g_object_get(Widget,const char*,...),g_free(void*);
extern unsigned long g_signal_connect_data(Widget,const char*,Callback,void*,Callback,int);
extern Widget gtk_button_new_with_label(const char*),gtk_progress_bar_new(void);
extern void gtk_progress_bar_set_fraction(Widget,double);
// Native charts use the GTK drawing area and Cairo directly.
typedef void *Pen;
// Session builds (KDE, GNOME, XFCE) pass these in from build.sh.
extern void g_set_prgname(const char*);
extern Widget gtk_header_bar_new(void);
extern void gtk_header_bar_set_title(Widget,const char*),gtk_header_bar_set_subtitle(Widget,const char*);
extern void gtk_header_bar_set_show_close_button(Widget,int),gtk_window_set_titlebar(Widget,Widget);
extern Widget gtk_drawing_area_new(void);
extern int gtk_widget_get_allocated_width(Widget),gtk_widget_get_allocated_height(Widget);
extern void gtk_widget_set_size_request(Widget,int,int),gtk_widget_queue_draw(Widget);
extern void gtk_label_set_line_wrap(Widget,int),gtk_label_set_selectable(Widget,int);
extern void cairo_set_source_rgba(Pen,double,double,double,double),cairo_set_line_width(Pen,double);
extern void cairo_move_to(Pen,double,double),cairo_line_to(Pen,double,double),cairo_stroke(Pen);
extern void cairo_close_path(Pen),cairo_fill(Pen),cairo_rectangle(Pen,double,double,double,double);
extern void cairo_arc(Pen,double,double,double,double,double);
typedef struct { int i; Widget area,values; double data[8193]; } Plot;
static Plot *plots;
static void ink(Pen g,int j,double alpha){
    const int palette[]={0x087966,0x6257be,0xcc6028,0x2277bb,0xba4268,0x92701a,0x338b3d};
    int c=palette[j%7];
    cairo_set_source_rgba(g,((c>>16)&255)/255.,((c>>8)&255)/255.,(c&255)/255.,alpha);
}
static int draw_plot(Widget view,Pen g,void *context){
    Plot *p=context;
    int n=tavi_chart_size(p->i),kind=tavi_chart_type(p->i);
    const double *v=p->data+n;
    double w=gtk_widget_get_allocated_width(view)-16,h=gtk_widget_get_allocated_height(view)-16;
    if(w<=0||h<=0)return 0;
    double mid=8+w/2,cy=8+h/2,zero=8+h*(1-v[n]),tau=6.283185307179586;
    if(kind==4||kind==5){
        double r=(w<h?w:h)/2.,start=-tau/4;
        cairo_set_line_width(g,kind==5?r*.4:1);
        for(int j=0;j<n;j++){
            double end=tau*(v[j]-.25);
            if(end<=start)continue;
            ink(g,j,1);
            if(kind==4)cairo_move_to(g,mid,cy);
            cairo_arc(g,mid,cy,kind==5?r*.8:r,start,end);
            if(kind==5)cairo_stroke(g);else cairo_fill(g);
            start=end;
        }
        return 0;
    }
    ink(g,0,.25);cairo_set_line_width(g,1);cairo_move_to(g,8,zero);cairo_line_to(g,8+w,zero);cairo_stroke(g);
    double dx=n>1?w/(n-1):0;
    if((kind==0||kind==1||kind==6)&&n>1){
        for(int pass=(kind==1?0:1);pass<=1;pass++){
            cairo_move_to(g,8,8+h*(1-v[0]));
            for(int j=1;j<n;j++)cairo_line_to(g,8+j*dx,8+h*(1-v[j]));
            if(!pass){
                cairo_line_to(g,8+w,zero);cairo_line_to(g,8,zero);
                ink(g,0,.18);cairo_fill(g);
            }else{ink(g,0,1);cairo_set_line_width(g,2.5);cairo_stroke(g);}
        }
    }
    for(int j=0;j<n;j++){
        double y=8+h*(1-v[j]);
        ink(g,0,1);
        if(kind==2)cairo_rectangle(g,8+(j+.14)*w/n,y,.72*w/n,zero-y);
        else if(kind==3||n==1||(kind!=6&&n<32))cairo_arc(g,n==1?mid:8+j*dx,y,3.5,0,tau);
        else break;
        cairo_fill(g);
    }
    return 0;
}
static void add_plots(Widget box){
    plots=calloc(tavi_charts(),sizeof(Plot));
    if(!plots&&tavi_charts())exit(2);
    for(int i=0;i<tavi_charts();i++){
        Plot *p=plots+i;p->i=i;
        Widget title=gtk_label_new(tavi_chart_title(i));gtk_label_set_xalign(title,0);
        gtk_box_pack_start(box,title,0,0,0);
        p->area=gtk_drawing_area_new();
        gtk_widget_set_size_request(p->area,200,tavi_chart_type(i)==6?64:170);
        g_signal_connect_data(p->area,"draw",(Callback)draw_plot,p,NULL,0);
        gtk_box_pack_start(box,p->area,0,0,0);
        p->values=gtk_label_new("");
        gtk_label_set_line_wrap(p->values,1);gtk_label_set_selectable(p->values,1);gtk_label_set_xalign(p->values,0);
        gtk_box_pack_start(box,p->values,0,0,0);
    }
}
static void update_plots(double *result){
    for(int i=0;i<tavi_charts();i++){
        Plot *p=plots+i;
        tavi_chart_layout(i,result,p->data);
        char line[2048]={0};size_t used=0;
        int n=tavi_chart_size(i);
        for(int j=0;j<n&&j<24;j++){
            const char *label=tavi_chart_label(i,j);
            int len=snprintf(NULL,0,"%s%s%.8g  ",label,*label?" ":"",p->data[j]);
            if(len<0||used+len+16>=sizeof line){strcat(line,"…");break;}
            used+=snprintf(line+used,sizeof line-used,"%s%s%.8g  ",label,*label?" ":"",p->data[j]);
        }
        if(n>24)strcat(line,"…");
        gtk_label_set_text(p->values,line);gtk_widget_queue_draw(p->area);
    }
}

static Widget labels[64],bars[64];
static void sample(Widget w,void *buffer){(void)w;gtk_text_buffer_set_text(buffer,tavi_ui_sample(),-1);}
static void clear_text(Widget w,void *buffer){(void)w;gtk_text_buffer_set_text(buffer,"",0);}
static void add_button(Widget row,const char *label,Callback cb,Widget buf){
    if(!*label)return;
    Widget btn=gtk_button_new_with_label(label);
    g_signal_connect_data(btn,"clicked",cb,buf,NULL,0);
    gtk_box_pack_start(row,btn,0,0,0);
}
static void render(Widget buffer,void *ctx){
    (void)ctx;
    char *s=NULL;
    g_object_get(buffer,"text",&s,NULL);
    double result[64];
    tavi_eval((const uint8_t*)s,strlen(s),result);

    for(int i=0;i<tavi_fields();i++){
        if(tavi_is_text(i)){
            const char *label=tavi_label(i);
            size_t length=strlen(s)+strlen(label)+5;
            char *copy=malloc(length);
            if(copy){snprintf(copy,length,"%s%s%s",label,*label?"    ":"",s);gtk_label_set_text(labels[i],copy);free(copy);}
            continue;
        }
        char text[1024];
        if(bars[i]){
            double percent=result[i];
            gtk_progress_bar_set_fraction(bars[i],percent>0?(percent<100?percent/100:1):0);
            snprintf(text,sizeof text,"%s    %.5g%%",tavi_label(i),percent);
        }else snprintf(text,sizeof text,"%s    %.15g",tavi_label(i),result[i]);
        gtk_label_set_text(labels[i],text);
    }
    update_plots(result);
    g_free(s);
}
static void close_app(Widget w,void *ctx){(void)w;(void)ctx;gtk_main_quit();}
// Load WebKit only for HTML screens. Metric-only binaries still need just GTK.
// The page has a fixed secure origin of its own. Nothing is fetched from it: .invalid never resolves.
#include <dlfcn.h>
#define PAGE_ORIGIN "https://app.tavi.invalid"
extern char *g_strdup(const char*),*g_utf8_make_valid(const char*,long);
extern void *g_object_ref(void*);
extern void g_object_unref(void*);
extern int gtk_show_uri_on_window(Widget,const char*,unsigned,void*);
extern Widget gtk_file_chooser_native_new(const char*,Widget,int,const char*,const char*);
extern int gtk_native_dialog_run(Widget),gtk_dialog_run(Widget);
extern void gtk_file_chooser_set_current_name(Widget,const char*),gtk_file_chooser_set_do_overwrite_confirmation(Widget,int);
extern char *gtk_file_chooser_get_uri(Widget);
extern Widget gtk_message_dialog_new(Widget,int,int,int,const char*,...);
extern void gtk_widget_destroy(Widget);
enum { NAVIGATE,NEW_WINDOW,RESPONSE }; // WebKitPolicyDecisionType
enum { FORM_SUBMITTED=1,RELOAD=3 };    // WebKitNavigationType
enum { LOAD_COMMITTED=2,LOAD_FINISHED };
typedef struct { unsigned domain;int code;char *message; } Problem; // GError
static struct {
    Widget (*web_view_new)(void);
    void (*web_view_load_html)(Widget,const char*,const char*);
    const char *(*web_view_get_uri)(Widget);
    void *(*web_view_get_context)(Widget);
    void (*download_set_destination)(void*,const char*);
    void (*download_set_allow_overwrite)(void*,int);
    void (*download_cancel)(void*);
    void (*policy_decision_ignore)(void*);
    void *(*navigation_policy_decision_get_navigation_action)(void*);
    int (*navigation_action_get_navigation_type)(void*);
    void *(*navigation_action_get_request)(void*);
    void *(*response_policy_decision_get_request)(void*);
    int (*response_policy_decision_is_main_frame_main_resource)(void*);
    const char *(*uri_request_get_uri)(void*);
    const char *(*uri_request_get_http_method)(void*);
} webkit;
static int loading,posting;
static int load_webkit(void){
    void *lib=dlopen("libwebkit2gtk-4.1.so.0",RTLD_NOW);
    if(!lib)lib=dlopen("libwebkit2gtk-4.0.so.37",RTLD_NOW);
    if(!lib)return 0;
#define FIND(name) (*(void**)&webkit.name=dlsym(lib,"webkit_" #name))
    // Before WebKitGTK 2.40 the main frame is told apart by the address of the view.
    (void)FIND(response_policy_decision_is_main_frame_main_resource);
    return FIND(web_view_new)&&FIND(web_view_load_html)&&FIND(web_view_get_uri)&&FIND(web_view_get_context)&&
        FIND(download_set_destination)&&FIND(download_set_allow_overwrite)&&FIND(download_cancel)&&
        FIND(policy_decision_ignore)&&FIND(navigation_policy_decision_get_navigation_action)&&
        FIND(navigation_action_get_navigation_type)&&FIND(navigation_action_get_request)&&
        FIND(response_policy_decision_get_request)&&FIND(uri_request_get_uri)&&FIND(uri_request_get_http_method);
#undef FIND
}
static int starts(const char *text,const char *with){return !strncmp(text,with,strlen(with));}
static int own_page(const char *uri){
    size_t n=strlen(PAGE_ORIGIN);
    return starts(uri,PAGE_ORIGIN)&&(!uri[n]||strchr("/?#",uri[n]));
}
static int web_link(const char *uri){return starts(uri,"https:")||starts(uri,"http:");}
// Other sites open in the system browser. Only these schemes ever leave the app.
static void open_outside(const char *uri){
    if(web_link(uri)||starts(uri,"mailto:")||starts(uri,"tel:"))gtk_show_uri_on_window(NULL,uri,0,NULL);
}
static void load_page(Widget view,const char *uri){
    loading=1;
    webkit.web_view_load_html(view,tavi_html(),uri);
}
static int decide(Widget view,void *decision,int type,void *ctx){
    (void)ctx;
    if(type==RESPONSE){
        const char *uri=webkit.uri_request_get_uri(webkit.response_policy_decision_get_request(decision));
        // Frames may show other sites. The app's own window does not, except to answer a form it posted.
        if(posting||own_page(uri)||!web_link(uri))return 0;
        const char *shown=webkit.web_view_get_uri(view);
        if(webkit.response_policy_decision_is_main_frame_main_resource
            ?!webkit.response_policy_decision_is_main_frame_main_resource(decision):!shown||strcmp(shown,uri))return 0;
        open_outside(uri);
        webkit.policy_decision_ignore(decision);
        return 1;
    }
    void *action=webkit.navigation_policy_decision_get_navigation_action(decision);
    void *request=webkit.navigation_action_get_request(action);
    const char *uri=webkit.uri_request_get_uri(request);
    int kind=webkit.navigation_action_get_navigation_type(action);
    if(type==NEW_WINDOW){
        if(!own_page(uri))open_outside(uri);
        webkit.policy_decision_ignore(decision);
        return 1;
    }
    if(own_page(uri)){
        // The page lives in this program, so a reload or a form without an action loads it again from here.
        if(loading||(strchr(uri,'#')&&kind!=RELOAD))return 0;
        char *again=g_strdup(uri);
        webkit.policy_decision_ignore(decision);
        size_t n=strlen(PAGE_ORIGIN);
        if(!again[n]||(again[n]=='/'&&(!again[n+1]||strchr("?#",again[n+1]))))load_page(view,again);
        g_free(again);
        return 1;
    }
    const char *method=webkit.uri_request_get_http_method(request);
    if(kind==FORM_SUBMITTED&&method&&!strcmp(method,"POST")){posting=1;return 0;}
    // Type 0 is a clicked link. Anything else may be a frame, so the response decides.
    if(web_link(uri)?kind>FORM_SUBMITTED:starts(uri,"about:")||starts(uri,"blob:")||starts(uri,"data:"))return 0;
    open_outside(uri);
    webkit.policy_decision_ignore(decision);
    return 1;
}
static Widget new_window(Widget view,void *action,void *ctx){
    (void)view;(void)ctx;
    const char *uri=webkit.uri_request_get_uri(webkit.navigation_action_get_request(action));
    if(uri&&!own_page(uri))open_outside(uri);
    return NULL;
}
static void load_changed(Widget view,int event,void *ctx){
    (void)view;(void)ctx;
    if(event==LOAD_COMMITTED)loading=0;
    if(event==LOAD_FINISHED)posting=0;
}
// A name from the page is only a suggestion for the last part of the path.
static char *file_name(const char *name){
    const char *at=name?name:"";
    for(const char *c=at;*c;c++)if(*c=='/'||*c=='\\')at=c+1;
    char *out=g_utf8_make_valid(at,-1);
    for(char *c=out;*c;c++)if((unsigned char)*c<32||*c==127)*c='_';
    if(!*out||!strcmp(out,".")||!strcmp(out,"..")){g_free(out);out=g_strdup("download");}
    return out;
}
static void save_failed(void *download,Problem *error,void *win){
    (void)download;
    if(error->code==400)return; // The person pressed Cancel.
    Widget box=gtk_message_dialog_new(win,1,3,2,"The file was not saved. Choose another folder and save it again.");
    gtk_dialog_run(box);
    gtk_widget_destroy(box);
}
static int choose_destination(void *download,const char *suggested,void *win){
    Widget dialog=gtk_file_chooser_native_new("Save",win,1,NULL,NULL);
    char *name=file_name(suggested),*uri=NULL;
    gtk_file_chooser_set_current_name(dialog,name);
    gtk_file_chooser_set_do_overwrite_confirmation(dialog,1);
    g_object_ref(download);
    if(gtk_native_dialog_run(dialog)==-3)uri=gtk_file_chooser_get_uri(dialog); // GTK_RESPONSE_ACCEPT
    if(uri){
        // The dialog has already asked about replacing a file.
        webkit.download_set_allow_overwrite(download,1);
        webkit.download_set_destination(download,uri);
    }else webkit.download_cancel(download);
    g_object_unref(download);
    g_object_unref(dialog);
    g_free(uri);
    g_free(name);
    return 1;
}
static void download_started(void *context,void *download,void *win){
    (void)context;
    g_signal_connect_data(download,"decide-destination",(Callback)choose_destination,win,NULL,0);
    g_signal_connect_data(download,"failed",(Callback)save_failed,win,NULL,0);
}
static int html_start(Widget win,int smoke){
    if(!load_webkit()){fputs("Install WebKitGTK 4.1 to open HTML screens.\n",stderr);return 2;}
#ifndef TAVI_APP_ID
    // WebKit keeps local storage in a folder with the program's name. Every plain build is
    // called tavi-desktop, so use the title to keep two apps apart.
    char id[80]="tavi-";
    size_t used=5;
    for(const char *c=tavi_ui_title();*c&&used<sizeof id-1;c++){
        char low=*c>='A'&&*c<='Z'?*c+32:*c;
        id[used++]=(low>='a'&&low<='z')||(low>='0'&&low<='9')||(low&128)?low:'-';
    }
    char *name=g_utf8_make_valid(id,-1);
    g_set_prgname(name);
    g_free(name);
#endif
    Widget view=webkit.web_view_new();
    gtk_container_add(win,view);
    g_signal_connect_data(win,"destroy",(Callback)close_app,NULL,NULL,0);
    g_signal_connect_data(view,"decide-policy",(Callback)decide,NULL,NULL,0);
    g_signal_connect_data(view,"create",(Callback)new_window,NULL,NULL,0);
    g_signal_connect_data(view,"load-changed",(Callback)load_changed,NULL,NULL,0);
    g_signal_connect_data(webkit.web_view_get_context(view),"download-started",(Callback)download_started,win,NULL,0);
    load_page(view,PAGE_ORIGIN "/");
    gtk_widget_show_all(win);
    if(smoke){puts("WebKitGTK view created");return 0;}
    gtk_main();
    return 0;
}
int main(int argc,char **argv){
#ifdef TAVI_APP_ID
    // The program name becomes WM_CLASS on X11 and the app id on Wayland. Matching the
    // launcher's file name is how a panel or dock finds this window's icon and groups it.
    g_set_prgname(TAVI_APP_ID);
#endif
    gtk_init(&argc,&argv);
    Widget win=gtk_window_new(0),box=gtk_box_new(1,12);
    gtk_window_set_title(win,tavi_ui_title());
#ifdef TAVI_GNOME
    // GNOME apps bring their own header bar. Plasma and Xfce draw the title bar themselves.
    Widget bar=gtk_header_bar_new();
    gtk_header_bar_set_title(bar,tavi_ui_title());
    gtk_header_bar_set_show_close_button(bar,1);
    gtk_window_set_titlebar(win,bar);
#endif
    gtk_window_set_default_size(win,560,440);
    if(*tavi_html())return html_start(win,argc==2&&!strcmp(argv[1],"--smoke"));
    gtk_container_set_border_width(win,24);
    if(tavi_charts()){
        Widget viewport=gtk_scrolled_window_new(NULL,NULL);
        gtk_window_set_default_size(win,660,740);
        gtk_container_add(win,viewport);gtk_container_add(viewport,box);
    }else gtk_container_add(win,box);
    if(*tavi_ui_subtitle())gtk_box_pack_start(box,gtk_label_new(tavi_ui_subtitle()),0,0,0);
    if(tavi_has_input())gtk_box_pack_start(box,gtk_label_new(tavi_ui_input()),0,0,0);
    Widget view=gtk_text_view_new(),scroll=gtk_scrolled_window_new(NULL,NULL);
    gtk_text_view_set_wrap_mode(view,3);
    gtk_container_add(scroll,view);
    if(tavi_has_input()){
        if(tavi_charts())gtk_widget_set_size_request(scroll,200,100);
        gtk_box_pack_start(box,scroll,1,1,0);
    }
    Widget buffer=gtk_text_view_get_buffer(view);
    if(*tavi_ui_action()||*tavi_ui_clear()){
        Widget row=gtk_box_new(0,10);
        add_button(row,tavi_ui_action(),(Callback)sample,buffer);
        add_button(row,tavi_ui_clear(),(Callback)clear_text,buffer);
        gtk_box_pack_start(box,row,0,0,0);
    }
    for(int i=0;i<tavi_fields();i++){
        labels[i]=gtk_label_new("");
        gtk_label_set_xalign(labels[i],0);
        gtk_box_pack_start(box,labels[i],0,0,0);
        if(tavi_widget(i)==3){
            bars[i]=gtk_progress_bar_new();
            gtk_box_pack_start(box,bars[i],0,0,0);
        }
    }

    add_plots(box);
    g_signal_connect_data(buffer,"changed",(Callback)render,NULL,NULL,0);
    g_signal_connect_data(win,"destroy",(Callback)close_app,NULL,NULL,0);
    gtk_widget_show_all(win);
    render(buffer,NULL);
    if(argc==2 && !strcmp(argv[1],"--smoke")){
        gtk_text_buffer_set_text(buffer,"one two\n😀",-1);
        for(int i=0;i<tavi_charts();i++)puts(gtk_label_get_text(plots[i].values));
        for(int i=0;i<tavi_fields();i++) puts(gtk_label_get_text(labels[i]));
        return 0;
    }
    gtk_main();
}
