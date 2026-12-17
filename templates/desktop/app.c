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
static Widget labels[64];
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
        snprintf(text,sizeof text,"%s    %.15g",tavi_label(i),result[i]);
        gtk_label_set_text(labels[i],text);
    }
    g_free(s);
}
static void close_app(Widget w,void *ctx){(void)w;(void)ctx;gtk_main_quit();}
int main(int argc,char **argv){
    gtk_init(&argc,&argv);
    Widget win=gtk_window_new(0),box=gtk_box_new(1,12);
    gtk_window_set_title(win,"Tavi");
    gtk_window_set_default_size(win,560,440);
    gtk_container_set_border_width(win,24);
    gtk_container_add(win,box);
    gtk_box_pack_start(box,gtk_label_new("Type or paste text to calculate locally"),0,0,0);
    Widget view=gtk_text_view_new(),scroll=gtk_scrolled_window_new(NULL,NULL);
    gtk_text_view_set_wrap_mode(view,3);
    gtk_container_add(scroll,view);
    gtk_box_pack_start(box,scroll,1,1,0);
    for(int i=0;i<tavi_fields();i++){
        labels[i]=gtk_label_new("");
        gtk_label_set_xalign(labels[i],0);
        gtk_box_pack_start(box,labels[i],0,0,0);
    }
    Widget buffer=gtk_text_view_get_buffer(view);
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
