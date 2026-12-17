// Single-frame, in-flow terminal output. Leave cursor and alternate screen alone.
#include "kernel.h"
#include "hqtui.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#ifndef _WIN32
#include <unistd.h>
#include <sys/ioctl.h>
#endif

static hq_style ink(hq_color color){
    return (hq_style){.fg=color,.mask=HQ_STYLE_FG};
}

int tavi_dashboard(const uint8_t *input,size_t length,const double *out){
    int width=68,height=4+tavi_fields(),color=0;
    const char *title="Tavi";
#ifdef TAVI_STATS
    title="Tavi / Machine";
#endif
#ifndef _WIN32
    struct winsize ws;
    if(isatty(1)){
        color=!getenv("NO_COLOR");
        if(!ioctl(1,TIOCGWINSZ,&ws) && ws.ws_col>=18 && ws.ws_col<=112)width=ws.ws_col-1;
    }
#endif
    for(int i=0;i<tavi_fields();i++)if(tavi_widget(i))height++;
    const hq_theme *theme=hq_theme_named(getenv("HQTUI_THEME"));
    if(!theme)theme=hq_theme_at(0);
    hq_buffer *b=hq_buffer_create(width,height);
    if(!b)return 2;
    hq_buffer_clear(b,theme->background,theme->foreground);
    hq_surface box=hq_surface_box(hq_surface_root(b,theme),
        (hq_box_options){.title=title,.subtitle="HQTUI",.border=HQ_ROUNDED,.border_style=ink(theme->primary)});
    int y=1,w=box.rect.width-4;
    for(int i=0;i<tavi_fields();i++){
        int kind=tavi_widget(i);
        char value[1025];
        if(tavi_is_text(i)){
            size_t n=length<1024?length:1024;
            if(n)memcpy(value,input,n);
            value[n]=0;
            for(size_t j=0;j<n;j++)if((unsigned char)value[j]<32)value[j]=' ';
        }else if(!isfinite(out[i]))strcpy(value,"n/a");
#ifdef TAVI_STATS
        else if(!kind)snprintf(value,sizeof value, out[i]==trunc(out[i])?"%.0f":"%.2f",out[i]);
#endif
        else if(kind && fabs(out[i])<1e9){
            snprintf(value,sizeof value,"%.2f",out[i]);
            char *end=value+strlen(value)-1;
            while(*end=='0')end--;
            if(*end=='.')end--;
            end[1]='%';
            end[2]=0;
        }else snprintf(value,sizeof value,"%.12g%s",out[i],kind?"%":"");
        int valWidth=(int)hq_text_width(value);
        if(valWidth>w*2/3)valWidth=w*2/3;
        const char *label=tavi_label(i);
        hq_surface_text(box,2,y,*label?label:"Result",(hq_text_options){
            .has_max_columns=1,.max_columns=w-valWidth-1,.style=ink(theme->foreground)});
        hq_surface_text(box,2+w-valWidth,y,value,(hq_text_options){
            .has_max_columns=1,.max_columns=valWidth,.style=ink(theme->accent)});
        y++;
        if(!kind)continue;
        double ratio=isfinite(out[i])?fmax(0,fmin(1,out[i]/100)):0;
        int filled=(int)(ratio*w+0.5);
        for(int x=0;x<w;x++){
            hq_color fg=x<filled?(kind==1?hq_heat(theme,ratio):theme->primary):theme->muted;
            hq_surface_set(box,x+2,y,x<filled?(kind==1?0x2588:0x2501):(kind==1?0x2591:0x2500),ink(fg));
        }
        y++;
    }
    for(y=0;y<height;y++){
        hq_color prev=0;
        for(int x=0;x<width;x++){
            hq_cell cell;
            if(!hq_buffer_cell(b,x,y,&cell)||cell.value==UINT32_MAX)continue;
            if(color&&prev!=cell.fg){
                prev=cell.fg;
                printf("\033[38;5;%dm",hq_to256(prev));
            }
            char scratch[5];
            fputs(hq_buffer_cell_text(b,x,y,scratch),stdout);
        }
        if(color)fputs("\033[0m",stdout);
        putchar('\n');
    }
    hq_buffer_destroy(b);
    return ferror(stdout)?1:0;
}
