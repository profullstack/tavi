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

    private TextView add(LinearLayout box,String text,int size){
        TextView label=new TextView(this);
        label.setText(text);label.setTextSize(size);label.setPadding(0,12,0,12);
        label.setTextColor(0xff172722);box.addView(label);return label;
    }
    private void show(CharSequence text){
        double[] values=evaluate(text.toString().getBytes(StandardCharsets.UTF_8));
        for(int i=0;i<values.length;i++){
            String result=Fields.text[i]?text.toString():fmt.format(values[i]);
            labels[i].setText(Fields.labels[i]+"    "+result+(Fields.bars[i]?"%":""));
            if(bars[i]!=null)bars[i].setProgress((int)Math.round(Math.min(100,Math.max(0,values[i]))));
        }
    }
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        setTitle(Fields.title);
        if(Fields.page.length>0){
            android.webkit.WebView web=new android.webkit.WebView(this);
            web.getSettings().setAllowFileAccess(false);
            web.getSettings().setAllowContentAccess(false);
            web.getSettings().setJavaScriptEnabled(true);
            web.setWebViewClient(new android.webkit.WebViewClient());
            web.setOnApplyWindowInsetsListener((v,insets)->{
                v.setPadding(0,insets.getSystemWindowInsetTop(),0,insets.getSystemWindowInsetBottom());
                return insets;
            });
            setContentView(web);
            web.loadData(String.join("",Fields.page),"text/html; charset=utf-8","base64");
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
        box.addView(input);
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
        scroll.addView(box);setContentView(scroll);
        input.addTextChangedListener(new TextWatcher(){
            public void beforeTextChanged(CharSequence s,int i,int c,int a){}
            public void onTextChanged(CharSequence s,int i,int b,int c){show(s);}
            public void afterTextChanged(Editable s){}
        });
        show(input.getText());
    }
}
