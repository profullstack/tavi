// KDE Plasma front end: Qt 6 Widgets. Plasma supplies the Breeze style, colors and icons.
#include <QApplication>
#include <QFontDatabase>
#include <QFormLayout>
#include <QHBoxLayout>
#include <QIcon>
#include <QLabel>
#include <QMainWindow>
#include <QPainter>
#include <QPainterPath>
#include <QPlainTextEdit>
#include <QProgressBar>
#include <QPushButton>
#include <QScrollArea>
#include <QVBoxLayout>
#include <algorithm>
#include <cstdio>
#include <cstring>
#include <vector>
#ifdef TAVI_WEBENGINE
#include <QDir>
#include <QTemporaryFile>
#include <QUrl>
#include <QWebEngineView>
#endif
extern "C" {
#include "kernel.h"
}
#ifndef TAVI_APP_ID
#define TAVI_APP_ID "tavi-kde"
#endif

static QString utf8(const char *text){return QString::fromUtf8(text);}

class Plot:public QWidget{
public:
    explicit Plot(int index):i(index),data(8193){
        setMinimumSize(200,tavi_chart_type(i)==6?64:170);
        setAccessibleName(utf8(tavi_chart_title(i)));
    }
    void load(const double *result){tavi_chart_layout(i,result,data.data());update();}
    QString values()const{
        QString line;
        const int n=tavi_chart_size(i);
        for(int j=0;j<n&&j<24;j++){
            const QString label=utf8(tavi_chart_label(i,j));
            line+=label+(label.isEmpty()?"":" ")+QString::asprintf("%.8g  ",data[j]);
        }
        return n>24?line+QStringLiteral("…"):line;
    }
protected:
    void paintEvent(QPaintEvent*)override{
        const int n=tavi_chart_size(i),kind=tavi_chart_type(i);
        const double *v=data.data()+n;
        const double w=width()-16,h=height()-16;
        if(w<=0||h<=0||n<1)return;
        QPainter g(this);
        g.setRenderHint(QPainter::Antialiasing);
        const double zero=8+h*(1-v[n]),mid=8+w/2;
        if(kind==4||kind==5){
            // Shares run clockwise from the top. Qt counts sixteenths of a degree the other way.
            const double r=std::min(w,h)/2,ring=kind==5?r*.8:r;
            const QRectF circle(mid-ring,8+h/2-ring,2*ring,2*ring);
            double start=0;
            for(int j=0;j<n;j++){
                if(v[j]<=start)continue;
                const int from=qRound((90-360*start)*16),span=qRound(-360*(v[j]-start)*16);
                if(kind==5){g.setPen(QPen(ink(j),r*.4,Qt::SolidLine,Qt::FlatCap));g.setBrush(Qt::NoBrush);g.drawArc(circle,from,span);}
                else{g.setPen(Qt::NoPen);g.setBrush(ink(j));g.drawPie(circle,from,span);}
                start=v[j];
            }
            return;
        }
        // The baseline takes the text color, so it shows in light and dark color schemes.
        QColor text=palette().color(QPalette::WindowText);
        text.setAlphaF(.3);
        g.setPen(QPen(text,1));
        g.drawLine(QPointF(8,zero),QPointF(8+w,zero));
        const double dx=n>1?w/(n-1):0;
        if((kind==0||kind==1||kind==6)&&n>1){
            QPainterPath line(QPointF(8,8+h*(1-v[0])));
            for(int j=1;j<n;j++)line.lineTo(8+j*dx,8+h*(1-v[j]));
            if(kind==1){
                QPainterPath area(line);
                area.lineTo(8+w,zero);area.lineTo(8,zero);area.closeSubpath();
                g.fillPath(area,ink(0,.18));
            }
            g.setBrush(Qt::NoBrush);g.setPen(QPen(ink(0),2.5));g.drawPath(line);
        }
        g.setPen(Qt::NoPen);g.setBrush(ink(0));
        for(int j=0;j<n;j++){
            const double y=8+h*(1-v[j]);
            if(kind==2)g.drawRect(QRectF(8+(j+.14)*w/n,y,.72*w/n,zero-y).normalized());
            else if(kind==3||n==1||(kind!=6&&n<32))g.drawEllipse(QPointF(n==1?mid:8+j*dx,y),3.5,3.5);
            else break;
        }
    }
private:
    int i;
    std::vector<double> data;
    static QColor ink(int j,double alpha=1){
        static const QRgb colors[]={0x087966,0x6257be,0xcc6028,0x2277bb,0xba4268,0x92701a,0x338b3d};
        QColor color(colors[j%7]);
        color.setAlphaF(alpha);
        return color;
    }
};

static QLabel *plain(const QString &text,bool selectable=false){
    auto *label=new QLabel(text);
    // Program text is never markup.
    label->setTextFormat(Qt::PlainText);
    label->setWordWrap(true);
    if(selectable)label->setTextInteractionFlags(Qt::TextSelectableByMouse);
    return label;
}

int main(int argc,char **argv){
    const bool smoke=argc==2&&!std::strcmp(argv[1],"--smoke");
    QApplication app(argc,argv);
    // The desktop file name is the app id on Wayland, and the program name is WM_CLASS on X11.
    // Matching the launcher is how the Plasma task manager finds this window's icon and groups it.
    QApplication::setApplicationName(QStringLiteral(TAVI_APP_ID));
    QApplication::setDesktopFileName(QStringLiteral(TAVI_APP_ID));
    QApplication::setApplicationDisplayName(utf8(tavi_ui_title()));
    QApplication::setWindowIcon(QIcon::fromTheme(QStringLiteral(TAVI_APP_ID)));
    QMainWindow win;
    win.setWindowTitle(utf8(tavi_ui_title()));
    if(*tavi_html()){
#ifdef TAVI_WEBENGINE
        auto *view=new QWebEngineView;
        // setHtml stops at 2 MB once the page is percent-encoded. A larger program is shown from a file.
        QTemporaryFile file(QDir::tempPath()+QStringLiteral("/tavi-XXXXXX.html"));
        const qsizetype size=qsizetype(std::strlen(tavi_html()));
        if(size>600000&&file.open()&&file.write(tavi_html(),size)==size&&file.flush())view->load(QUrl::fromLocalFile(file.fileName()));
        else view->setHtml(utf8(tavi_html()));
        win.setCentralWidget(view);
        win.resize(640,720);
        if(smoke){std::puts("Qt WebEngine view created");return 0;}
        win.show();
        return app.exec();
#else
        std::fputs("Install Qt WebEngine and run build.sh again to open HTML screens.\n",stderr);
        return 2;
#endif
    }
    auto *page=new QWidget;
    auto *box=new QVBoxLayout(page);
    if(*tavi_ui_subtitle())box->addWidget(plain(utf8(tavi_ui_subtitle())));
    auto *input=new QPlainTextEdit(page);
    input->setTabChangesFocus(true);
    input->setMinimumHeight(120);
    if(tavi_has_input()){
        if(*tavi_ui_input()){
            auto *label=plain(utf8(tavi_ui_input()));
            label->setBuddy(input);
            input->setAccessibleName(utf8(tavi_ui_input()));
            box->addWidget(label);
        }
        box->addWidget(input,1);
    }else input->hide();
    auto *row=new QHBoxLayout;
    if(*tavi_ui_action()){
        auto *button=new QPushButton(utf8(tavi_ui_action()).replace('&',"&&"));
        QObject::connect(button,&QPushButton::clicked,input,[input]{input->setPlainText(utf8(tavi_ui_sample()));});
        row->addWidget(button);
    }
    if(*tavi_ui_clear()){
        auto *button=new QPushButton(QIcon::fromTheme(QStringLiteral("edit-clear")),utf8(tavi_ui_clear()).replace('&',"&&"));
        QObject::connect(button,&QPushButton::clicked,input,&QPlainTextEdit::clear);
        row->addWidget(button);
    }
    row->addStretch();
    if(row->count()>1)box->addLayout(row);

    const int fields=tavi_fields();
    std::vector<QLabel*> numbers(fields);
    std::vector<QProgressBar*> bars(fields);
    auto *form=new QFormLayout;
    QFont bold=QFontDatabase::systemFont(QFontDatabase::GeneralFont);
    bold.setBold(true);
    for(int i=0;i<fields;i++){
        const QString label=*tavi_label(i)?utf8(tavi_label(i))+":":QString();
        numbers[i]=plain(QString(),true);
        numbers[i]->setFont(bold);
        if(tavi_widget(i)==3){
            bars[i]=new QProgressBar;
            bars[i]->setRange(0,1000);
            bars[i]->setTextVisible(false);
            bars[i]->setAccessibleName(utf8(tavi_label(i)));
            auto *line=new QHBoxLayout;
            line->addWidget(bars[i],1);
            line->addWidget(numbers[i]);
            numbers[i]->setWordWrap(false);
            form->addRow(plain(label),line);
        }else form->addRow(plain(label),numbers[i]);
    }
    if(fields)box->addLayout(form);
    std::vector<Plot*> plots;
    std::vector<QLabel*> captions;
    for(int i=0;i<tavi_charts();i++){
        auto *title=plain(utf8(tavi_chart_title(i)));
        title->setFont(bold);
        plots.push_back(new Plot(i));
        captions.push_back(plain(QString(),true));
        box->addWidget(title);box->addWidget(plots.back());box->addWidget(captions.back());
    }
    if(!tavi_has_input())box->addStretch();

    auto render=[&]{
        const QByteArray text=input->toPlainText().toUtf8();
        double result[64]={0};
        tavi_eval(reinterpret_cast<const uint8_t*>(text.constData()),size_t(text.size()),result);
        for(int i=0;i<fields;i++){
            if(tavi_is_text(i)){numbers[i]->setText(QString::fromUtf8(text));continue;}
            if(bars[i])bars[i]->setValue(result[i]>0?int(std::min(result[i],100.)*10):0);
            numbers[i]->setText(bars[i]?QString::asprintf("%.5g%%",result[i]):QString::asprintf("%.15g",result[i]));
        }
        for(size_t i=0;i<plots.size();i++){plots[i]->load(result);captions[i]->setText(plots[i]->values());}
    };
    QObject::connect(input,&QPlainTextEdit::textChanged,input,render);
    render();
    if(smoke){
        input->setPlainText(QStringLiteral("one two\n😀"));
        for(auto *caption:captions)std::puts(caption->text().toUtf8().constData());
        for(int i=0;i<fields;i++)std::printf("%s%s%s\n",tavi_label(i),*tavi_label(i)?"    ":"",numbers[i]->text().toUtf8().constData());
        return 0;
    }
    if(tavi_charts()){
        auto *scroll=new QScrollArea;
        scroll->setWidgetResizable(true);
        scroll->setFrameShape(QFrame::NoFrame);
        scroll->setWidget(page);
        win.setCentralWidget(scroll);
        win.resize(660,740);
    }else{win.setCentralWidget(page);win.resize(560,440);}
    win.show();
    return app.exec();
}
