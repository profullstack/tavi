package world.pit.tavi;
import android.app.Activity;
import android.os.Bundle;
import android.text.*;
import android.widget.*;
import java.nio.charset.StandardCharsets;
import java.text.DecimalFormat;
public class MainActivity extends Activity {
    static { System.loadLibrary("tavi"); }
    static native double[] evaluate(byte[] data);
    private final DecimalFormat fmt = new DecimalFormat("#,##0.###############");
    private void show(TextView output, CharSequence text){
        double[] values=evaluate(text.toString().getBytes(StandardCharsets.UTF_8));
        StringBuilder lines=new StringBuilder();
        for(int i=0;i<values.length;i++) lines.append(Fields.labels[i]).append("    ").append(Fields.text[i]?text.toString():fmt.format(values[i])).append("\n");
        output.setText(lines);
    }
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        ScrollView scroll=new ScrollView(this);
        scroll.setOnApplyWindowInsetsListener((v,insets)->{
            v.setPadding(0,insets.getSystemWindowInsetTop(),0,insets.getSystemWindowInsetBottom());return insets;
        });
        LinearLayout box=new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        int pad=(int)(24*getResources().getDisplayMetrics().density);
        box.setPadding(pad,pad,pad,pad);
        EditText input=new EditText(this);
        input.setMinLines(5); input.setGravity(48); input.setHint("Type or paste text");
        input.setId(100);
        TextView output=new TextView(this);
        output.setTextSize(21);output.setLineSpacing(0,1.5f);
        box.addView(input); box.addView(output); scroll.addView(box); setContentView(scroll);
        input.addTextChangedListener(new TextWatcher(){
            public void beforeTextChanged(CharSequence s,int i,int c,int a){}
            public void onTextChanged(CharSequence s,int i,int b,int c){show(output,s);}
            public void afterTextChanged(Editable s){}
        });
        show(output,"");
    }
}
