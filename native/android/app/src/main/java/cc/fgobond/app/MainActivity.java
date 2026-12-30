package cc.fgobond.app;
import android.app.*;
import android.os.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.Manifest;
import android.net.Uri;
import android.provider.MediaStore;
import android.webkit.*;
import androidx.work.*;
import org.json.JSONObject;
import java.io.*;
import java.nio.charset.StandardCharsets;
public final class MainActivity extends Activity {
    private WebView web;
    private ValueCallback<Uri[]> selectedFiles;
    private FileExport fileExports;
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        fileExports=new FileExport(this);
        openBrowser();
        if(Build.VERSION.SDK_INT>=33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},10);
        boolean auto=getSharedPreferences("settings",0).getBoolean("auto",true);
        DataWorker.schedule(this,auto);
        if(!getIntent().getBooleanExtra("tasks",false))SoftwareUpdate.launchCheck(this);
        if(auto && !getIntent().getBooleanExtra("tasks",false))DataWorker.startAutomatically(this,false,false,false);
    }
    private void openBrowser(){
        web=new WebView(this); LocalWeb.setup(web,this,this::rendererExited); web.addJavascriptInterface(new Bridge(),"FgoAndroid");
        fileExports.attach(web);
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> callback,FileChooserParams params){
                if(selectedFiles!=null)selectedFiles.onReceiveValue(null);
                selectedFiles=callback;
                Intent choose=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                choose.putExtra(android.provider.DocumentsContract.EXTRA_INITIAL_URI,Uri.parse("content://com.android.externalstorage.documents/document/primary:Download"));
                try{startActivityForResult(choose,30);}catch(ActivityNotFoundException e){selectedFiles.onReceiveValue(null);selectedFiles=null;}
                return true;
            }
        });
        setContentView(web);
        web.loadUrl(LocalWeb.ROOT+(getIntent().getBooleanExtra("tasks",false)?"native/tasks.html":"index.html"));
    }
    private void rendererExited(WebView view,RenderProcessGoneDetail detail){
        fileExports.abortAll();
        if(web!=view)return;web=null;selectedFiles=null;
        if(isFinishing()||isDestroyed())return;
        android.widget.LinearLayout recovery=new android.widget.LinearLayout(this);recovery.setOrientation(android.widget.LinearLayout.VERTICAL);recovery.setPadding(24,24,24,24);
        android.widget.TextView message=new android.widget.TextView(this);message.setText("计算界面已退出。账号与已保存的计算结果仍在本机，重新打开后可复用。");recovery.addView(message);
        android.widget.Button retry=new android.widget.Button(this);retry.setText("重新打开");retry.setOnClickListener(v->openBrowser());recovery.addView(retry);setContentView(recovery);
    }
    private final class Bridge {
        @JavascriptInterface public String softwareStatus(){return SoftwareUpdate.status(MainActivity.this).toString();}
        @JavascriptInterface public void softwareCommand(String action){if("install".equals(action))SoftwareUpdate.install(MainActivity.this);else SoftwareUpdate.start(MainActivity.this,action);}
        @JavascriptInterface public void softwareAuto(boolean value){SoftwareUpdate.schedule(MainActivity.this,value);}
        @JavascriptInterface public String nativeStatus(){return getSharedPreferences("task-test",0).getString("report","{}");}
        @JavascriptInterface public void command(String json) {
            try { JSONObject c=new JSONObject(json);if("pause".equals(c.optString("action")))DataWorker.pause(MainActivity.this);else if(c.optBoolean("accountOnly"))DataWorker.startAutomatically(MainActivity.this,c.optBoolean("force"),false,true);else DataWorker.start(MainActivity.this,c.optBoolean("force"),false); } catch(Exception ignored){}
        }
        @JavascriptInterface public void openTasks() { runOnUiThread(()->startActivity(new Intent(MainActivity.this,MainActivity.class).putExtra("tasks",true))); }
        @JavascriptInterface public void auto(boolean value) {getSharedPreferences("settings",0).edit().putBoolean("auto",value).apply();DataWorker.schedule(MainActivity.this,value);}
        @JavascriptInterface public void apply() {runOnUiThread(()->{if(getIntent().getBooleanExtra("tasks",false)){startActivity(new Intent(MainActivity.this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP));finish();}else web.reload();});}
        // Called by WebView on a binder thread, so bounded blocking HTTP is safe here.
        @JavascriptInterface public String captureRequest(String url,String body,String userAgent) {
            try {
                java.net.URL target=new java.net.URL(url);
                java.util.Set<String> allowed=new java.util.HashSet<>(java.util.Arrays.asList("line3-sdk-center-login-sh.biligame.net","line3-s2-bili-fate.bilibiligame.net","line3-s2-ios-fate.bilibiligame.net"));
                if(!"https".equals(target.getProtocol())||!allowed.contains(target.getHost())||body==null||body.length()>65536)return new JSONObject().put("error","CAPTURE_DESTINATION_REJECTED").toString();
                java.net.HttpURLConnection connection=(java.net.HttpURLConnection)target.openConnection();
                connection.setInstanceFollowRedirects(false);connection.setConnectTimeout(15000);connection.setReadTimeout(30000);connection.setRequestMethod("POST");connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type","application/x-www-form-urlencoded");connection.setRequestProperty("X-Unity-Version","2019.4.40f1");
                connection.setRequestProperty("User-Agent",userAgent==null||userAgent.length()>300?"Mozilla/5.0 BSGameSDK":userAgent);
                try(OutputStream output=connection.getOutputStream()){output.write(body.getBytes(StandardCharsets.UTF_8));}
                int status=connection.getResponseCode();InputStream input=status>=400?connection.getErrorStream():connection.getInputStream();
                ByteArrayOutputStream buffer=new ByteArrayOutputStream();if(input!=null)try(InputStream stream=input){byte[] chunk=new byte[16384];int count;while((count=stream.read(chunk))>=0){if(buffer.size()+count>64*1024*1024)return new JSONObject().put("error","CAPTURE_RESPONSE_TOO_LARGE").toString();buffer.write(chunk,0,count);}}
                connection.disconnect();
                return new JSONObject().put("status",status).put("body",android.util.Base64.encodeToString(buffer.toByteArray(),android.util.Base64.NO_WRAP)).toString();
            } catch(Exception error) { return "{\"error\":\"CAPTURE_REQUEST_FAILED\"}"; }
        }
        @JavascriptInterface public void openCapturePage(String url) {
            if(url==null||!url.startsWith("https://game.bilibili.com/sdk/scanH5/"))return;
            runOnUiThread(()->startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url))));
        }
        private File captureFolder() {
            File root=getExternalFilesDir(Environment.DIRECTORY_DOCUMENTS); if(root==null)root=getFilesDir();
            File folder=new File(root,"captures"); folder.mkdirs(); return folder;
        }
        private File captureFile(String name) {
            if(name==null||!name.matches("[A-Za-z0-9][A-Za-z0-9._-]{0,119}\\.raw\\.php"))return null;
            return new File(captureFolder(),name);
        }
        @JavascriptInterface public String captureFileFolder(){return captureFolder().getAbsolutePath();}
        @JavascriptInterface public String captureFileSave(String name,String encoded) {
            try {
                File target=captureFile(name);if(target==null)return "{\"error\":\"CAPTURE_FILE_NAME_INVALID\"}";
                if(encoded==null||encoded.length()>90*1024*1024)return "{\"error\":\"CAPTURE_FILE_TOO_LARGE\"}";
                byte[] bytes=android.util.Base64.decode(encoded,android.util.Base64.DEFAULT);
                if(bytes.length>64*1024*1024)return "{\"error\":\"CAPTURE_FILE_TOO_LARGE\"}";
                File temp=new File(target.getParentFile(),name+".tmp");try(FileOutputStream out=new FileOutputStream(temp)){out.write(bytes);out.flush();}
                try(FileOutputStream out=new FileOutputStream(target,false)){out.write(bytes);out.flush();}
                temp.delete();
                return new JSONObject().put("name",name).put("size",bytes.length).put("path",target.getAbsolutePath()).toString();
            } catch(Exception error){return "{\"error\":\"CAPTURE_FILE_SAVE_FAILED\"}";}
        }
        @JavascriptInterface public String captureFileRead(String name) {
            try {
                File target=captureFile(name);if(target==null||!target.isFile())return "{\"error\":\"CAPTURE_FILE_NOT_FOUND\"}";
                if(target.length()>64*1024*1024)return "{\"error\":\"CAPTURE_FILE_TOO_LARGE\"}";
                byte[] bytes=java.nio.file.Files.readAllBytes(target.toPath());
                return new JSONObject().put("name",name).put("size",bytes.length).put("mtime",target.lastModified()).put("body",android.util.Base64.encodeToString(bytes,android.util.Base64.NO_WRAP)).toString();
            } catch(Exception error){return "{\"error\":\"CAPTURE_FILE_READ_FAILED\"}";}
        }
        @JavascriptInterface public String captureFileDelete(String name) {
            try { File target=captureFile(name);if(target!=null)target.delete();return "{}"; }
            catch(Exception error){return "{\"error\":\"CAPTURE_FILE_DELETE_FAILED\"}";}
        }
        @JavascriptInterface public String saveDownloadFile(String name,String encoded) {
            try {
                if(name==null||!name.matches("[A-Za-z0-9][A-Za-z0-9._-]{0,149}\\.(json|png|raw\\.php)"))return "{\"error\":\"EXPORT_FILE_NAME_INVALID\"}";
                if(encoded==null||encoded.length()>90*1024*1024)return "{\"error\":\"EXPORT_FILE_TOO_LARGE\"}";
                byte[] bytes=android.util.Base64.decode(encoded,android.util.Base64.DEFAULT);
                if(bytes.length>64*1024*1024)return "{\"error\":\"EXPORT_FILE_TOO_LARGE\"}";
                String mime=name.endsWith(".json")?"application/json":name.endsWith(".png")?"image/png":"application/octet-stream";
                if(Build.VERSION.SDK_INT>=29){
                    android.content.ContentValues values=new android.content.ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME,name);values.put(MediaStore.MediaColumns.MIME_TYPE,mime);
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/FGO Bond");
                    Uri uri=getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,values);
                    if(uri==null)return "{\"error\":\"EXPORT_DOWNLOAD_FAILED\"}";
                    try(OutputStream out=getContentResolver().openOutputStream(uri)){if(out==null)return "{\"error\":\"EXPORT_DOWNLOAD_FAILED\"}";out.write(bytes);out.flush();}
                    return new JSONObject().put("saved",true).put("downloadStarted",true).put("path","Downloads/FGO Bond/"+name).toString();
                }
                File dir=getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);if(dir==null)dir=getFilesDir();dir.mkdirs();
                File target=new File(dir,name);try(FileOutputStream out=new FileOutputStream(target,false)){out.write(bytes);out.flush();}
                return new JSONObject().put("saved",true).put("downloadStarted",true).put("path",target.getAbsolutePath()).toString();
            } catch(Exception error){return "{\"error\":\"EXPORT_DOWNLOAD_FAILED\"}";}
        }
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request==30 && selectedFiles!=null){selectedFiles.onReceiveValue(result==RESULT_OK && data!=null && data.getData()!=null?new Uri[]{data.getData()}:null);selectedFiles=null;}
        if(request==FileExport.PICK_FILE)fileExports.selected(result==RESULT_OK&&data!=null?data.getData():null);
    }
    @Override public void onBackPressed() {if(getIntent().getBooleanExtra("tasks",false)){super.onBackPressed();return;}if(web!=null&&web.canGoBack())web.goBack();else super.onBackPressed();}
    @Override protected void onResume(){super.onResume();SoftwareUpdate.resume(this);}
    @Override protected void onDestroy(){fileExports.destroy();if(selectedFiles!=null){selectedFiles.onReceiveValue(null);selectedFiles=null;}if(web!=null){web.removeJavascriptInterface("FgoAndroid");web.destroy();web=null;}super.onDestroy();}
}
