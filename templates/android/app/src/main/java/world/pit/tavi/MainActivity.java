package world.pit.tavi;
import android.app.Activity;
import android.os.Bundle;
import android.text.*;
import android.widget.*;
import android.view.Gravity;
import java.nio.charset.StandardCharsets;
import java.text.DecimalFormat;

public class MainActivity extends Activity {
    static { System.loadLibrary("tavi"); }
    static native double[] evaluate(byte[] data);
    private final DecimalFormat fmt = new DecimalFormat("#,##0.##");
    private final TextView[] labels = new TextView[Fields.labels.length];
    private final ProgressBar[] bars = new ProgressBar[Fields.labels.length];

    static native void layoutChart(int index,double[] values,double[] data);
    private final Plot[] plots=new Plot[Fields.chartSizes.length];
    private final class Plot extends android.view.View {
        final int index,n,kind;
        final double[] data;
        final android.graphics.Paint brush=new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG);
        final android.graphics.Path path=new android.graphics.Path();
        final int[] colors={0xff087966,0xff6257be,0xffcc6028,0xff2277bb,0xffba4268,0xff92701a,0xff338b3d};
        final float dp=getResources().getDisplayMetrics().density;
        final TextView summary;
        Plot(LinearLayout box,int i){
            super(MainActivity.this);
            index=i;n=Fields.chartSizes[i];kind=Fields.chartTypes[i];
            data=new double[2*n+1];
            add(box,Fields.chartTitles[i],18).setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
            box.addView(this,new LinearLayout.LayoutParams(-1,(int)((kind==6?70:180)*dp)));
            summary=add(box,"",14);
            summary.setTextIsSelectable(true);
        }
        void update(double[] values){
            layoutChart(index,values,data);
            StringBuilder s=new StringBuilder();
            String[] names=Fields.chartLabels[index];
            for(int i=0;i<Math.min(24,n);i++){
                if(i>0)s.append(" · ");
                if(names.length>i)s.append(names[i]).append(' ');
                s.append(fmt.format(data[i]));
            }
            if(n>24)s.append(" …");
            summary.setText(s.toString());
            invalidate();
        }
        @Override protected void onDraw(android.graphics.Canvas canvas){
            super.onDraw(canvas);
            float pad=6*dp,w=getWidth()-2*pad,h=getHeight()-2*pad;
            if(w<=0||h<=0)return;
            brush.setStyle(android.graphics.Paint.Style.FILL);
            if(kind==4||kind==5){
                float r=Math.min(w,h)/2,cx=pad+w/2,cy=pad+h/2,start=-90;
                if(kind==5){
                    brush.setStyle(android.graphics.Paint.Style.STROKE);
                    brush.setStrokeWidth(.4f*r);r*=.8f;
                }
                for(int j=0;j<n;j++){
                    float end=360*(float)data[n+j]-90;
                    brush.setColor(colors[j%colors.length]);
                    if(end>start)canvas.drawArc(cx-r,cy-r,cx+r,cy+r,start,end-start,kind==4,brush);
                    start=end;
                }
                return;
            }
            float base=pad+h*(1-(float)data[2*n]);
            brush.setStrokeWidth(dp);brush.setColor(0x40226755);
            canvas.drawLine(pad,base,w+pad,base,brush);
            brush.setColor(colors[0]);path.rewind();
            for(int j=0;j<n;j++){
                float x=pad+(n==1?w/2:w*j/(n-1)),y=pad+h*(1-(float)data[n+j]);
                if(kind==2){
                    canvas.drawRect(pad+(j+.14f)*w/n,Math.min(base,y),pad+(j+.86f)*w/n,Math.max(base,y),brush);
                    continue;
                }
                if(kind!=3){if(j==0)path.moveTo(x,y);else path.lineTo(x,y);}
                if(kind==3||n==1||(kind!=6&&n<32))canvas.drawCircle(x,y,3*dp,brush);
            }
            if(kind==2||kind==3)return;
            brush.setStyle(android.graphics.Paint.Style.STROKE);brush.setStrokeWidth(2.5f*dp);
            canvas.drawPath(path,brush);
            if(kind==1){
                path.lineTo(pad+w,base);path.lineTo(pad,base);path.close();
                brush.setStyle(android.graphics.Paint.Style.FILL);brush.setAlpha(44);canvas.drawPath(path,brush);
            }
        }
    }
    private TextView add(LinearLayout box,String text,int size){
        TextView label=new TextView(this);
        label.setText(text);label.setTextSize(size);label.setPadding(0,12,0,12);
        label.setTextColor(0xff172722);box.addView(label);return label;
    }
    private void show(CharSequence text){
        double[] values=evaluate(text.toString().getBytes(StandardCharsets.UTF_8));
        for(Plot p:plots)p.update(values);
        for(int i=0;i<labels.length;i++){
            String result=Fields.text[i]?text.toString():fmt.format(values[i]);
            labels[i].setText(Fields.labels[i]+"    "+result+(Fields.bars[i]?"%":""));
            if(bars[i]!=null)bars[i].setProgress((int)Math.round(Math.min(100,Math.max(0,values[i]))));
        }
    }
    // An HTML screen. The other fields and methods are for native ones.
    private PageHost host;
    @Override protected void onActivityResult(int request,int code,android.content.Intent data){
        super.onActivityResult(request,code,data);
        if(host!=null)host.result(request,code,data);
    }
    @Override protected void onDestroy(){
        if(host!=null)host.close();
        super.onDestroy();
    }
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        setTitle(Fields.title);
        if(Fields.page.length>0){
            host=new PageHost(this);
            // A WebView ignores its own padding, so a frame keeps the page clear of the system bars.
            FrameLayout frame=new FrameLayout(this);
            frame.setBackgroundColor(0xfff3f5ef);
            frame.addView(host.view);
            frame.setOnApplyWindowInsetsListener((v,insets)->{
                v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
                return insets.consumeSystemWindowInsets();
            });
            setContentView(frame);
            return;
        }
        ScrollView scroll=new ScrollView(this);
        scroll.setBackgroundColor(0xfff3f5ef);
        scroll.setOnApplyWindowInsetsListener((v,insets)->{
            v.setPadding(0,insets.getSystemWindowInsetTop(),0,insets.getSystemWindowInsetBottom());return insets;
        });
        LinearLayout box=new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        int pad=(int)(24*getResources().getDisplayMetrics().density);
        box.setPadding(pad,pad,pad,pad);
        add(box,Fields.title,34).setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        if(!Fields.subtitle.isEmpty())add(box,Fields.subtitle,16);
        EditText input=new EditText(this);
        input.setId(100);input.setMinLines(5);input.setGravity(Gravity.TOP);
        input.setHint(Fields.prompt);input.setSingleLine(false);
        if(Fields.hasInput)box.addView(input);
        LinearLayout actions=new LinearLayout(this);box.addView(actions);
        if(!Fields.action.isEmpty()){
            Button fill=new Button(this);fill.setText(Fields.action);fill.setAllCaps(false);
            fill.setOnClickListener(v->input.setText(Fields.sample));actions.addView(fill);
        }
        if(!Fields.clear.isEmpty()){
            Button clear=new Button(this);clear.setText(Fields.clear);clear.setAllCaps(false);
            clear.setOnClickListener(v->input.setText(""));actions.addView(clear);
        }
        for(int i=0;i<labels.length;i++){
            labels[i]=add(box,"",19);
            if(Fields.bars[i]){
                bars[i]=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);
                bars[i].setContentDescription(Fields.labels[i]);box.addView(bars[i]);
            }
        }
        for(int i=0;i<plots.length;i++)plots[i]=new Plot(box,i);
        scroll.addView(box);setContentView(scroll);
        input.addTextChangedListener(new TextWatcher(){
            public void beforeTextChanged(CharSequence s,int i,int c,int a){}
            public void onTextChanged(CharSequence s,int i,int b,int c){show(s);}
            public void afterTextChanged(Editable s){}
        });
        show(input.getText());
    }
}
