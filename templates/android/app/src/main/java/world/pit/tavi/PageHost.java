package world.pit.tavi;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.graphics.Bitmap;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.util.Base64;
import android.webkit.*;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONException;
import org.json.JSONObject;

/** Shows the app's page and does what a browser does around it: other sites, the file picker and saved files. */
final class PageHost {
    // The page has a fixed secure origin of its own. This class answers for it, and .invalid never resolves.
    private static final Uri HOME=Uri.parse("https://app.tavi.invalid/");
    private static final int PICK=1,SAVE=2;
    private static final class Saving {
        int id;long size,written;String name,type;Uri place;OutputStream out;
    }
    private final Activity app;
    final WebView view;
    private final String token=UUID.randomUUID().toString();
    private final byte[] page;
    private final ExecutorService disk=Executors.newSingleThreadExecutor();
    private final ArrayDeque<Saving> waiting=new ArrayDeque<>();
    private ValueCallback<Uri[]> picked;
    private WebMessagePort port;
    private Saving saving;

    PageHost(Activity app){
        this.app=app;
        page=withScript(new String(Base64.decode(String.join("",Fields.page),Base64.DEFAULT),StandardCharsets.UTF_8));
        // Chrome DevTools can inspect the page of a debug build (chrome://inspect). Release builds stay closed.
        WebView.setWebContentsDebuggingEnabled((app.getApplicationInfo().flags&ApplicationInfo.FLAG_DEBUGGABLE)!=0);
        view=new WebView(app);
        WebSettings settings=view.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        view.setWebViewClient(new Sites());
        view.setWebChromeClient(new Picker());
        view.setDownloadListener((url,agent,disposition,type,length)->openOutside(Uri.parse(url)));
        view.loadUrl(HOME.toString());
    }
    private byte[] withScript(String html){
        String script;
        try(InputStream in=app.getAssets().open("save.js")){
            ByteArrayOutputStream all=new ByteArrayOutputStream();
            byte[] part=new byte[8192];
            for(int n;(n=in.read(part))>0;)all.write(part,0,n);
            script="<script>"+all.toString("UTF-8").replace("__TOKEN__",token)+"</script>";
        }catch(IOException e){throw new IllegalStateException(e);}
        Matcher head=Pattern.compile("^\\s*<!doctype[^>]*>(\\s*<html[^>]*>)?(\\s*<head(\\s[^>]*)?>)?",Pattern.CASE_INSENSITIVE).matcher(html);
        int at=head.find()?head.end():0;
        return (html.substring(0,at)+script+html.substring(at)).getBytes(StandardCharsets.UTF_8);
    }
    private static boolean own(Uri url){return "https".equals(url.getScheme())&&HOME.getHost().equals(url.getHost());}
    private static boolean home(Uri url){return own(url)&&(url.getPath()==null||url.getPath().isEmpty()||url.getPath().equals("/"));}
    private static boolean web(Uri url){return "https".equals(url.getScheme())||"http".equals(url.getScheme());}
    private void say(String text){Toast.makeText(app,text,Toast.LENGTH_LONG).show();}
    // Only these schemes ever leave the app.
    private void openOutside(Uri url){
        if(!web(url)&&!"mailto".equals(url.getScheme())&&!"tel".equals(url.getScheme()))return;
        try{app.startActivity(new Intent(Intent.ACTION_VIEW,url).addCategory(Intent.CATEGORY_BROWSABLE));}
        catch(ActivityNotFoundException e){say("No app can open "+url);}
    }

    private final class Sites extends WebViewClient {
        @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest request){
            if(!own(request.getUrl()))return null;
            boolean found=home(request.getUrl());
            return new WebResourceResponse("text/html","utf-8",found?200:404,found?"OK":"Not Found",
                Collections.singletonMap("Cache-Control","no-store"),new ByteArrayInputStream(found?page:new byte[0]));
        }
        // Frames may show other sites. The app's window does not, except to answer a form the page posted:
        // Android does not ask about a POST, and a redirect follows only from one of those.
        @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest request){
            Uri url=request.getUrl();
            if(own(url))return !home(url);
            if(web(url)&&(!request.isForMainFrame()||request.isRedirect()))return false;
            if(Arrays.asList("about","blob","data").contains(url.getScheme()))return false;
            openOutside(url);
            return true;
        }
        @Override public void onPageStarted(WebView v,String url,Bitmap icon){disconnect();}
        @Override public void onPageFinished(WebView v,String url){if(port==null&&own(Uri.parse(url)))connect();}
    }

    // The page's end of the port goes to the app's own origin only. No object is added to the page, so a frame or
    // another site has nothing to call.
    private void connect(){
        WebMessagePort[] ends=view.createWebMessageChannel();
        WebMessagePort mine=port=ends[0];
        mine.setWebMessageCallback(new WebMessagePort.WebMessageCallback(){
            @Override public void onMessage(WebMessagePort from,WebMessage message){
                if(port==mine)receive(message.getData());
            }
        });
        view.postWebMessage(new WebMessage(token,new WebMessagePort[]{ends[1]}),HOME);
    }
    private void disconnect(){
        if(port!=null)port.close();
        port=null;
        waiting.clear();
        if(saving!=null&&saving.place!=null)finish(saving,false,false);
        saving=null;
    }
    private void receive(String data){
        if(data==null)return;
        if(data.startsWith("{")){
            try{
                JSONObject message=new JSONObject(data);
                if(message.has("failed")){
                    if(saving!=null&&saving.id==message.getInt("failed"))finish(saving,false,true);
                    return;
                }
                Saving next=new Saving();
                next.id=message.getInt("save");
                next.size=message.getLong("size");
                next.name=fileName(message.getString("name"));
                next.type=typeOf(next.name,message.getString("type"));
                waiting.add(next);
                askNext();
            }catch(JSONException e){android.util.Log.w("Tavi","Unexpected message",e);}
            return;
        }
        Saving file=saving;
        int space=data.indexOf(' ');
        if(file==null||file.place==null||!data.substring(0,Math.max(0,space)).equals(String.valueOf(file.id)))return;
        disk.execute(()->{
            try{
                byte[] piece=Base64.decode(data.substring(space+1),Base64.DEFAULT);
                file.out.write(piece);
                file.written+=piece.length;
                if(piece.length==0)throw new IOException("The page sent an empty piece");
                app.runOnUiThread(()->more(file));
            }catch(IOException|RuntimeException e){app.runOnUiThread(()->finish(file,false,true));}
        });
    }
    private void ask(int id,long at){
        if(port!=null)port.postMessage(new WebMessage("{\"id\":"+id+",\"at\":"+at+"}"));
    }
    private void more(Saving file){
        if(file!=saving)return;
        if(file.written<file.size)ask(file.id,file.written);else finish(file,true,true);
    }
    // One file at a time: the person chooses a place, then the pieces are written there.
    private void askNext(){
        if(saving!=null||waiting.isEmpty())return;
        saving=waiting.remove();
        Intent create=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType(saving.type).putExtra(Intent.EXTRA_TITLE,saving.name);
        try{app.startActivityForResult(create,SAVE);}
        catch(ActivityNotFoundException e){finish(saving,false,true);}
    }
    private void finish(Saving file,boolean complete,boolean tell){
        ask(file.id,-1);
        if(file==saving)saving=null;
        disk.execute(()->{
            boolean kept=complete;
            try{if(file.out!=null)file.out.close();}catch(IOException e){kept=false;}
            if(!kept&&file.place!=null)remove(file.place);
            boolean done=kept;
            if(tell)app.runOnUiThread(()->say(done?"Saved "+file.name:"The file was not saved"));
        });
        askNext();
    }
    // The half-written document is one this app has just made.
    private void remove(Uri place){
        try{DocumentsContract.deleteDocument(app.getContentResolver(),place);}catch(IOException|RuntimeException e){android.util.Log.w("Tavi","Could not remove "+place,e);}
    }
    // A name from the page is only a suggestion for the last part of the path.
    static String fileName(String name){
        String last=name.substring(Math.max(name.lastIndexOf('/'),name.lastIndexOf('\\'))+1).replaceAll("\\p{Cntrl}","_").trim();
        return last.isEmpty()||last.equals(".")||last.equals("..")?"download":last;
    }
    // Android adds an ending when the type does not fit the name, so the name decides first.
    private static String typeOf(String name,String type){
        String known=MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substring(name.lastIndexOf('.')+1).toLowerCase(Locale.ROOT));
        if(name.indexOf('.')>=0)return known!=null?known:"application/octet-stream";
        String plain=type.split(";")[0].trim();
        return plain.matches("[\\w.+-]+/[\\w.+-]+")?plain:"application/octet-stream";
    }

    private final class Picker extends WebChromeClient {
        @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> callback,FileChooserParams params){
            if(picked!=null)picked.onReceiveValue(null);
            picked=callback;
            Set<String> types=new LinkedHashSet<>();
            for(String part:String.join(",",params.getAcceptTypes()).split(",")){
                String type=part.trim().toLowerCase(Locale.ROOT);
                if(type.isEmpty())continue;
                if(type.startsWith("."))type=MimeTypeMap.getSingleton().getMimeTypeFromExtension(type.substring(1));
                // An ending Android has no type for: show every file rather than hide the right ones.
                if(type==null){types.clear();break;}
                types.add(type);
            }
            Intent open=new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType(types.size()==1?types.iterator().next():"*/*")
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE,params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
            if(types.size()>1)open.putExtra(Intent.EXTRA_MIME_TYPES,types.toArray(new String[0]));
            try{app.startActivityForResult(open,PICK);}
            catch(ActivityNotFoundException e){picked=null;say("No app can open files");return false;}
            return true;
        }
    }
    void result(int request,int code,Intent data){
        boolean ok=code==Activity.RESULT_OK&&data!=null;
        if(request==PICK&&picked!=null){
            List<Uri> files=new ArrayList<>();
            if(ok&&data.getClipData()!=null)for(int i=0;i<data.getClipData().getItemCount();i++)files.add(data.getClipData().getItemAt(i).getUri());
            else if(ok&&data.getData()!=null)files.add(data.getData());
            // Another app must not hand over this app's own private files.
            files.removeIf(file->file==null||!"content".equals(file.getScheme()));
            picked.onReceiveValue(files.isEmpty()?null:files.toArray(new Uri[0]));
            picked=null;
        }
        if(request==SAVE){
            Saving file=saving;
            Uri place=ok?data.getData():null;
            if(file==null||file.place!=null){if(place!=null)disk.execute(()->remove(place));return;}
            if(place==null){finish(file,false,false);return;}
            file.place=place;
            disk.execute(()->{
                try{
                    file.out=app.getContentResolver().openOutputStream(place,"w");
                    if(file.out==null)throw new IOException("No stream");
                    app.runOnUiThread(()->more(file));
                }catch(IOException|RuntimeException e){app.runOnUiThread(()->finish(file,false,true));}
            });
        }
    }
    void close(){
        disconnect();
        view.destroy();
        disk.shutdown();
    }
}
