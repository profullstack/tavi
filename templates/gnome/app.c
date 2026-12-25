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
// The page has a fixed secure origin of its own. Nothing is fetched from it: .invalid never resolves.
#define PAGE_ORIGIN "https://app.tavi.invalid"
enum { NAVIGATE,NEW_WINDOW,RESPONSE }; // WebKitPolicyDecisionType
enum { FORM_SUBMITTED=1,RELOAD=3 };    // WebKitNavigationType
enum { LOAD_COMMITTED=2,LOAD_FINISHED };
static struct {
    GtkWidget *(*web_view_new)(void);
    void (*web_view_load_html)(GtkWidget*,const char*,const char*);
    GObject *(*web_view_get_network_session)(GtkWidget*);
    void (*download_set_destination)(GObject*,const char*);
    void (*download_set_allow_overwrite)(GObject*,gboolean);
    void (*download_cancel)(GObject*);
    void (*policy_decision_ignore)(GObject*);
    void *(*navigation_policy_decision_get_navigation_action)(GObject*);
    int (*navigation_action_get_navigation_type)(void*);
    GObject *(*navigation_action_get_request)(void*);
    GObject *(*response_policy_decision_get_request)(GObject*);
    gboolean (*response_policy_decision_is_main_frame_main_resource)(GObject*);
    const char *(*uri_request_get_uri)(GObject*);
    const char *(*uri_request_get_http_method)(GObject*);
} webkit;
static gboolean loading,posting;
static gboolean load_webkit(void){
    void *lib=dlopen("libwebkitgtk-6.0.so.4",RTLD_NOW);
    if(!lib)return FALSE;
#define FIND(name) if(!(*(void**)&webkit.name=dlsym(lib,"webkit_" #name)))return FALSE
    FIND(web_view_new);FIND(web_view_load_html);FIND(web_view_get_network_session);
    FIND(download_set_destination);FIND(download_set_allow_overwrite);FIND(download_cancel);
    FIND(policy_decision_ignore);FIND(navigation_policy_decision_get_navigation_action);
    FIND(navigation_action_get_navigation_type);FIND(navigation_action_get_request);
    FIND(response_policy_decision_get_request);FIND(response_policy_decision_is_main_frame_main_resource);
    FIND(uri_request_get_uri);FIND(uri_request_get_http_method);
#undef FIND
    return TRUE;
}
static gboolean own_page(const char *uri){
    size_t n=strlen(PAGE_ORIGIN);
    return uri&&g_str_has_prefix(uri,PAGE_ORIGIN)&&(!uri[n]||strchr("/?#",uri[n]));
}
static gboolean web_link(const char *uri){return g_str_has_prefix(uri,"https:")||g_str_has_prefix(uri,"http:");}
// Other sites open in the system browser. Only these schemes ever leave the app.
static void open_outside(const char *uri){
    if(web_link(uri)||g_str_has_prefix(uri,"mailto:")||g_str_has_prefix(uri,"tel:"))
        g_app_info_launch_default_for_uri_async(uri,NULL,NULL,NULL,NULL);
}
static void load_page(GtkWidget *view,const char *uri){
    loading=TRUE;
    webkit.web_view_load_html(view,tavi_html(),uri);
}
static gboolean decide(GtkWidget *view,GObject *decision,int type,gpointer data){
    (void)data;
    if(type==RESPONSE){
        const char *uri=webkit.uri_request_get_uri(webkit.response_policy_decision_get_request(decision));
        // Frames may show other sites. The app's own window does not, except to answer a form it posted.
        if(posting||own_page(uri)||!web_link(uri)||!webkit.response_policy_decision_is_main_frame_main_resource(decision))return FALSE;
        open_outside(uri);
        webkit.policy_decision_ignore(decision);
        return TRUE;
    }
    void *action=webkit.navigation_policy_decision_get_navigation_action(decision);
    GObject *request=webkit.navigation_action_get_request(action);
    const char *uri=webkit.uri_request_get_uri(request);
    int kind=webkit.navigation_action_get_navigation_type(action);
    if(type==NEW_WINDOW){
        if(!own_page(uri))open_outside(uri);
        webkit.policy_decision_ignore(decision);
        return TRUE;
    }
    if(own_page(uri)){
        // The page lives in this program, so a reload or a form without an action loads it again from here.
        if(loading||(strchr(uri,'#')&&kind!=RELOAD))return FALSE;
        char *again=g_strdup(uri);
        webkit.policy_decision_ignore(decision);
        size_t n=strlen(PAGE_ORIGIN);
        if(!again[n]||(again[n]=='/'&&(!again[n+1]||strchr("?#",again[n+1]))))load_page(view,again);
        g_free(again);
        return TRUE;
    }
    if(kind==FORM_SUBMITTED&&!g_strcmp0(webkit.uri_request_get_http_method(request),"POST")){posting=TRUE;return FALSE;}
    // Type 0 is a clicked link. Anything else may be a frame, so the response decides.
    if(web_link(uri)?kind>FORM_SUBMITTED:g_str_has_prefix(uri,"about:")||g_str_has_prefix(uri,"blob:")||g_str_has_prefix(uri,"data:"))return FALSE;
    open_outside(uri);
    webkit.policy_decision_ignore(decision);
    return TRUE;
}
static GtkWidget *new_window(GtkWidget *view,void *action,gpointer data){
    (void)view;(void)data;
    const char *uri=webkit.uri_request_get_uri(webkit.navigation_action_get_request(action));
    if(uri&&!own_page(uri))open_outside(uri);
    return NULL;
}
static void load_changed(GtkWidget *view,int event,gpointer data){
    (void)view;(void)data;
    if(event==LOAD_COMMITTED)loading=FALSE;
    if(event==LOAD_FINISHED)posting=FALSE;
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
static void save_failed(GObject *download,GError *error,gpointer window){
    (void)download;
    if(error->code==400)return; // The person pressed Cancel.
    GtkAlertDialog *alert=gtk_alert_dialog_new("The file was not saved");
    gtk_alert_dialog_set_detail(alert,"Choose another folder and save it again.");
    gtk_alert_dialog_show(alert,GTK_WINDOW(window));
    g_object_unref(alert);
}
static void save_chosen(GObject *dialog,GAsyncResult *result,gpointer download){
    GFile *file=gtk_file_dialog_save_finish(GTK_FILE_DIALOG(dialog),result,NULL);
    char *path=file?g_file_get_path(file):NULL;
    if(path){
        // The dialog has already asked about replacing a file.
        webkit.download_set_allow_overwrite(download,TRUE);
        webkit.download_set_destination(download,path);
    }else webkit.download_cancel(download);
    g_free(path);
    g_clear_object(&file);
    g_object_unref(download);
}
static gboolean choose_destination(GObject *download,const char *suggested,gpointer window){
    GtkFileDialog *dialog=gtk_file_dialog_new();
    char *name=file_name(suggested);
    gtk_file_dialog_set_initial_name(dialog,name);
    gtk_file_dialog_save(dialog,GTK_WINDOW(window),NULL,save_chosen,g_object_ref(download));
    g_free(name);
    g_object_unref(dialog);
    return TRUE;
}
static void download_started(GObject *session,GObject *download,gpointer window){
    (void)session;
    g_signal_connect_object(download,"decide-destination",G_CALLBACK(choose_destination),window,0);
    g_signal_connect_object(download,"failed",G_CALLBACK(save_failed),window,0);
}
static GtkWidget *html_view(GtkWidget *win){
    if(!load_webkit()){fputs("Install WebKitGTK 6.0 to open HTML screens.\n",stderr);return NULL;}
    GtkWidget *view=webkit.web_view_new();
    gtk_widget_set_vexpand(view,TRUE);
    g_signal_connect(view,"decide-policy",G_CALLBACK(decide),NULL);
    g_signal_connect(view,"create",G_CALLBACK(new_window),NULL);
    g_signal_connect(view,"load-changed",G_CALLBACK(load_changed),NULL);
    g_signal_connect_object(webkit.web_view_get_network_session(view),"download-started",G_CALLBACK(download_started),win,0);
    load_page(view,PAGE_ORIGIN "/");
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
        content=html_view(win);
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
