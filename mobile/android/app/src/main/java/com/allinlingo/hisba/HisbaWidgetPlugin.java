package com.allinlingo.hisba;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** يستقبل من الموقع ملخص الحدث المعروض ويحدّث ودجت الشاشة الرئيسية */
@CapacitorPlugin(name = "HisbaWidget")
public class HisbaWidgetPlugin extends Plugin {

    @PluginMethod
    public void update(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences.Editor e = ctx.getSharedPreferences(HisbaWidgetProvider.PREFS, Context.MODE_PRIVATE).edit();
        for (String k : new String[] { "eventId", "title", "label", "amount", "caption", "quick", "scan", "empty" }) {
            e.putString(k, call.getString(k, ""));
        }
        e.putInt("pct", call.getInt("pct", 0));
        e.putBoolean("over", Boolean.TRUE.equals(call.getBoolean("over", false)));
        e.putBoolean("rtl", Boolean.TRUE.equals(call.getBoolean("rtl", true)));
        e.apply();
        HisbaWidgetProvider.refreshAll(ctx);
        call.resolve(new JSObject());
    }
}
