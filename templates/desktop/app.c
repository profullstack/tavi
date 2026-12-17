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
    g_free(s);
}
static void close_app(Widget w,void *ctx){(void)w;(void)ctx;gtk_main_quit();}
// Load WebKit only for HTML screens. Metric-only binaries still need just GTK.
#include <dlfcn.h>
static int html_start(Widget win,int smoke){
    void *lib=dlopen("libwebkit2gtk-4.1.so.0",RTLD_NOW);
    if(!lib)lib=dlopen("libwebkit2gtk-4.0.so.37",RTLD_NOW);
    Widget (*create)(void)=lib?dlsym(lib,"webkit_web_view_new"):NULL;
    void (*load)(Widget,const char*,const char*)=lib?dlsym(lib,"webkit_web_view_load_html"):NULL;
    if(!create||!load){fputs("Install WebKitGTK 4.1 to open HTML screens.\n",stderr);return 2;}
    Widget view=create();
    gtk_container_add(win,view);
    g_signal_connect_data(win,"destroy",(Callback)close_app,NULL,NULL,0);
    load(view,tavi_html(),NULL);
    gtk_widget_show_all(win);
    if(smoke){puts("WebKitGTK view created");return 0;}
    gtk_main();
    return 0;
}
int main(int argc,char **argv){
    gtk_init(&argc,&argv);
    Widget win=gtk_window_new(0),box=gtk_box_new(1,12);
    gtk_window_set_title(win,tavi_ui_title());
    gtk_window_set_default_size(win,560,440);
    if(*tavi_html())return html_start(win,argc==2&&!strcmp(argv[1],"--smoke"));
    gtk_container_set_border_width(win,24);
    gtk_container_add(win,box);
    if(*tavi_ui_subtitle())gtk_box_pack_start(box,gtk_label_new(tavi_ui_subtitle()),0,0,0);
    gtk_box_pack_start(box,gtk_label_new(tavi_ui_input()),0,0,0);
    Widget view=gtk_text_view_new(),scroll=gtk_scrolled_window_new(NULL,NULL);
    gtk_text_view_set_wrap_mode(view,3);
    gtk_container_add(scroll,view);
    gtk_box_pack_start(box,scroll,1,1,0);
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

    g_signal_connect_data(buffer,"changed",(Callback)render,NULL,NULL,0);
    g_signal_connect_data(win,"destroy",(Callback)close_app,NULL,NULL,0);
    gtk_widget_show_all(win);
    render(buffer,NULL);
    if(argc==2 && !strcmp(argv[1],"--smoke")){
        gtk_text_buffer_set_text(buffer,"one two\n😀",-1);
        for(int i=0;i<tavi_fields();i++) puts(gtk_label_get_text(labels[i]));
        return 0;
    }
    gtk_main();
}
