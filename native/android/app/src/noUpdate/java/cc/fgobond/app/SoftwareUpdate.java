package cc.fgobond.app;

import android.app.Activity;
import android.content.Context;
import org.json.JSONObject;

/** No-update build: keeps the bridge signatures but performs no update work. */
public final class SoftwareUpdate {
    public static JSONObject status(Context c) { return new JSONObject(); }
    public static void schedule(Context c, boolean enabled) {}
    public static void start(Context c, String action) {}
    public static void launchCheck(Context c) {}
    public static void install(Activity activity) {}
    public static void resume(Activity a) {}
}
