// GNOME front end: GTK 4 and libadwaita 1.4 or newer.
#include <adwaita.h>
#include <dlfcn.h>
#include <math.h>
#include <stdio.h>
#include <string.h>
#include "kernel.h"
#ifndef TAVI_APP_ID
#define TAVI_APP_ID "tavi-gnome"
#endif
typedef struct { int i; GtkWidget *area,*values; double data[8193]; } Plot;
static Plot *plots;
static GtkWidget *rows[64],*numbers[64],*bars[64];
static GtkTextBuffer *buffer;
static int smoke,failed;

static void ink(cairo_t *g,int j,double alpha){
    static const int palette[]={0x087966,0x6257be,0xcc6028,0x2277bb,0xba4268,0x92701a,0x338b3d};
    int c=palette[j%7];
    cairo_set_source_rgba(g,((c>>16)&255)/255.,((c>>8)&255)/255.,(c&255)/255.,alpha);
}
static void draw_plot(GtkDrawingArea *area,cairo_t *g,int width,int height,void *context){
    Plot *p=context;
    int n=tavi_chart_size(p->i),kind=tavi_chart_type(p->i);
    const double *v=p->data+n;
    double w=width-16,h=height-16;
    if(w<=0||h<=0||n<1)return;
    double mid=8+w/2,cy=8+h/2,zero=8+h*(1-v[n]),tau=2*G_PI;
    if(kind==4||kind==5){
        double r=MIN(w,h)/2,start=-tau/4;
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
        return;
    }
    // The baseline takes the text color, so it shows in the light and the dark style.
    GdkRGBA text;gtk_widget_get_color(GTK_WIDGET(area),&text);
    cairo_set_source_rgba(g,text.red,text.green,text.blue,.3);cairo_set_line_width(g,1);cairo_move_to(g,8,zero);cairo_line_to(g,8+w,zero);cairo_stroke(g);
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
}
static void update_plots(const double *result){
    for(int i=0;i<tavi_charts();i++){
        Plot *p=plots+i;
        tavi_chart_layout(i,result,p->data);
        GString *line=g_string_new(NULL);
        int n=tavi_chart_size(i);
        for(int j=0;j<n&&j<24;j++){
            const char *label=tavi_chart_label(i,j);
            g_string_append_printf(line,"%s%s%.8g  ",label,*label?" ":"",p->data[j]);
        }
        if(n>24)g_string_append(line,"…");
        gtk_label_set_text(GTK_LABEL(p->values),line->str);
        gtk_widget_queue_draw(p->area);
        g_string_free(line,TRUE);
    }
}
static void render(void){
    GtkTextIter a,b;
    gtk_text_buffer_get_bounds(buffer,&a,&b);
    char *text=gtk_text_buffer_get_text(buffer,&a,&b,TRUE);
    double result[64]={0};
    tavi_eval((const uint8_t*)text,strlen(text),result);
    for(int i=0;i<tavi_fields();i++){
        if(tavi_is_text(i)){adw_action_row_set_subtitle(ADW_ACTION_ROW(rows[i]),text);continue;}
        char value[64];
        if(bars[i]){
            snprintf(value,sizeof value,"%.5g%%",result[i]);
            gtk_progress_bar_set_fraction(GTK_PROGRESS_BAR(bars[i]),result[i]>0?MIN(result[i]/100,1):0);
        }else snprintf(value,sizeof value,"%.15g",result[i]);
        gtk_label_set_text(GTK_LABEL(numbers[i]),value);
    }
    update_plots(result);
    g_free(text);
}
static void sample(void){gtk_text_buffer_set_text(buffer,tavi_ui_sample(),-1);}
static void clear_text(void){gtk_text_buffer_set_text(buffer,"",0);}
static GtkWidget *heading(const char *text,const char *style){
    GtkWidget *label=gtk_label_new(text);
    gtk_label_set_xalign(GTK_LABEL(label),0);
    gtk_label_set_wrap(GTK_LABEL(label),TRUE);
    gtk_widget_add_css_class(label,style);
    return label;
}
static void add_input(GtkBox *box){
    if(*tavi_ui_input())gtk_box_append(box,heading(tavi_ui_input(),"heading"));
    GtkWidget *view=gtk_text_view_new_with_buffer(buffer),*scroll=gtk_scrolled_window_new();
    gtk_text_view_set_wrap_mode(GTK_TEXT_VIEW(view),GTK_WRAP_WORD_CHAR);
    gtk_text_view_set_left_margin(GTK_TEXT_VIEW(view),12);
    gtk_text_view_set_right_margin(GTK_TEXT_VIEW(view),12);
    gtk_text_view_set_top_margin(GTK_TEXT_VIEW(view),12);
    gtk_text_view_set_bottom_margin(GTK_TEXT_VIEW(view),12);
    // Tab leaves the field, so the buttons stay reachable from the keyboard.
    gtk_text_view_set_accepts_tab(GTK_TEXT_VIEW(view),FALSE);
    if(*tavi_ui_input())gtk_accessible_update_property(GTK_ACCESSIBLE(view),GTK_ACCESSIBLE_PROPERTY_LABEL,tavi_ui_input(),-1);
    gtk_scrolled_window_set_min_content_height(GTK_SCROLLED_WINDOW(scroll),130);
    gtk_scrolled_window_set_child(GTK_SCROLLED_WINDOW(scroll),view);
    gtk_widget_add_css_class(scroll,"card");
    gtk_widget_set_overflow(scroll,GTK_OVERFLOW_HIDDEN);
    gtk_box_append(box,scroll);
}
static void add_button(GtkBox *row,const char *label,GCallback action,const char *style){
    if(!*label)return;
    GtkWidget *button=gtk_button_new_with_label(label);
    gtk_widget_add_css_class(button,"pill");
    if(style)gtk_widget_add_css_class(button,style);
    g_signal_connect(button,"clicked",action,NULL);
    gtk_box_append(row,button);
}
static void add_fields(GtkBox *box){
    if(!tavi_fields())return;
    GtkWidget *group=adw_preferences_group_new();
    for(int i=0;i<tavi_fields();i++){
        rows[i]=adw_action_row_new();
        const char *label=tavi_label(i);
        // A label is plain text. Without this a "<" in it would be read as markup.
        adw_preferences_row_set_use_markup(ADW_PREFERENCES_ROW(rows[i]),FALSE);
        adw_preferences_row_set_title(ADW_PREFERENCES_ROW(rows[i]),*label?label:"Result");
        if(!tavi_is_text(i)){
            if(tavi_widget(i)==3){
                bars[i]=gtk_progress_bar_new();
                gtk_widget_set_valign(bars[i],GTK_ALIGN_CENTER);
                gtk_widget_set_size_request(bars[i],140,-1);
                adw_action_row_add_suffix(ADW_ACTION_ROW(rows[i]),bars[i]);
            }
            numbers[i]=gtk_label_new("");
            gtk_label_set_selectable(GTK_LABEL(numbers[i]),TRUE);
            gtk_widget_set_can_focus(numbers[i],FALSE);
            gtk_widget_add_css_class(numbers[i],"numeric");
            gtk_widget_add_css_class(numbers[i],"heading");
            adw_action_row_add_suffix(ADW_ACTION_ROW(rows[i]),numbers[i]);
        }
        adw_preferences_group_add(ADW_PREFERENCES_GROUP(group),rows[i]);
    }
    gtk_box_append(box,group);
}
static void add_plots(GtkBox *box){
    plots=g_new0(Plot,tavi_charts()+1);
    for(int i=0;i<tavi_charts();i++){
        Plot *p=plots+i;p->i=i;
        gtk_box_append(box,heading(tavi_chart_title(i),"heading"));
        p->area=gtk_drawing_area_new();
        gtk_widget_set_size_request(p->area,200,tavi_chart_type(i)==6?64:170);
        gtk_accessible_update_property(GTK_ACCESSIBLE(p->area),GTK_ACCESSIBLE_PROPERTY_LABEL,tavi_chart_title(i),-1);
        gtk_drawing_area_set_draw_func(GTK_DRAWING_AREA(p->area),draw_plot,p,NULL);
        gtk_box_append(box,p->area);
        p->values=heading("","dim-label");
        gtk_label_set_selectable(GTK_LABEL(p->values),TRUE);
        gtk_widget_set_can_focus(p->values,FALSE);
        gtk_box_append(box,p->values);
    }
}
// WebKitGTK 6 is loaded for HTML screens only, so other apps need just libadwaita.
static GtkWidget *html_view(void){
    void *lib=dlopen("libwebkitgtk-6.0.so.4",RTLD_NOW);
    GtkWidget *(*create)(void)=NULL;
    void (*load)(GtkWidget*,const char*,const char*)=NULL;
    if(lib){
        *(void**)&create=dlsym(lib,"webkit_web_view_new");
        *(void**)&load=dlsym(lib,"webkit_web_view_load_html");
    }
    if(!create||!load){fputs("Install WebKitGTK 6.0 to open HTML screens.\n",stderr);return NULL;}
    GtkWidget *view=create();
    gtk_widget_set_vexpand(view,TRUE);
    load(view,tavi_html(),NULL);
    return view;
}
static void print_results(void){
    gtk_text_buffer_set_text(buffer,"one two\n😀",-1);
    for(int i=0;i<tavi_charts();i++)puts(gtk_label_get_text(GTK_LABEL(plots[i].values)));
    for(int i=0;i<tavi_fields();i++){
        const char *label=tavi_label(i);
        printf("%s%s%s\n",label,*label?"    ":"",tavi_is_text(i)?adw_action_row_get_subtitle(ADW_ACTION_ROW(rows[i])):gtk_label_get_text(GTK_LABEL(numbers[i])));
    }
}
static void activate(GtkApplication *app){
    GtkWidget *win=adw_application_window_new(app),*shell=adw_toolbar_view_new(),*content;
    gtk_window_set_title(GTK_WINDOW(win),tavi_ui_title());
    adw_toolbar_view_add_top_bar(ADW_TOOLBAR_VIEW(shell),adw_header_bar_new());
    if(*tavi_html()){
        content=html_view();
        if(!content){failed=2;gtk_window_destroy(GTK_WINDOW(win));return;}
        gtk_window_set_default_size(GTK_WINDOW(win),640,720);
    }else{
        GtkWidget *box=gtk_box_new(GTK_ORIENTATION_VERTICAL,12),*clamp=adw_clamp_new();
        buffer=gtk_text_buffer_new(NULL);
        gtk_widget_set_margin_top(box,12);gtk_widget_set_margin_bottom(box,24);
        gtk_widget_set_margin_start(box,18);gtk_widget_set_margin_end(box,18);
        if(*tavi_ui_subtitle())gtk_box_append(GTK_BOX(box),heading(tavi_ui_subtitle(),"dim-label"));
        if(tavi_has_input())add_input(GTK_BOX(box));
        if(*tavi_ui_action()||*tavi_ui_clear()){
            GtkWidget *row=gtk_box_new(GTK_ORIENTATION_HORIZONTAL,12);
            gtk_widget_set_halign(row,GTK_ALIGN_CENTER);
            add_button(GTK_BOX(row),tavi_ui_action(),G_CALLBACK(sample),"suggested-action");
            add_button(GTK_BOX(row),tavi_ui_clear(),G_CALLBACK(clear_text),NULL);
            gtk_box_append(GTK_BOX(box),row);
        }
        add_fields(GTK_BOX(box));
        add_plots(GTK_BOX(box));
        adw_clamp_set_child(ADW_CLAMP(clamp),box);
        content=gtk_scrolled_window_new();
        gtk_scrolled_window_set_policy(GTK_SCROLLED_WINDOW(content),GTK_POLICY_NEVER,GTK_POLICY_AUTOMATIC);
        gtk_scrolled_window_set_child(GTK_SCROLLED_WINDOW(content),clamp);
        gtk_window_set_default_size(GTK_WINDOW(win),560,tavi_charts()?740:600);
        g_signal_connect(buffer,"changed",G_CALLBACK(render),NULL);
        render();
    }
    adw_toolbar_view_set_content(ADW_TOOLBAR_VIEW(shell),content);
    adw_application_window_set_content(ADW_APPLICATION_WINDOW(win),shell);
    if(smoke){
        if(*tavi_html())puts("WebKitGTK view created");else print_results();
        gtk_window_destroy(GTK_WINDOW(win));
        return;
    }
    gtk_window_present(GTK_WINDOW(win));
}
int main(int argc,char **argv){
    smoke=argc==2&&!strcmp(argv[1],"--smoke");
    // The program name becomes the app id on Wayland and WM_CLASS on X11. Matching the
    // launcher's file name is how GNOME Shell finds this window's icon and groups it.
    g_set_prgname(TAVI_APP_ID);
    AdwApplication *app=adw_application_new(NULL,G_APPLICATION_DEFAULT_FLAGS);
    g_signal_connect(app,"activate",G_CALLBACK(activate),NULL);
    int status=g_application_run(G_APPLICATION(app),1,argv);
    g_object_unref(app);
    return failed?failed:status;
}
