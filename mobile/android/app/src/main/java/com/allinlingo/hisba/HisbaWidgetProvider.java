package com.allinlingo.hisba;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;

/** ودجت حسبة: المتبقي من ميزانية آخر حدث فتحته، وأزرار سريعة للقطة والمسح */
public class HisbaWidgetProvider extends AppWidgetProvider {

    static final String PREFS = "hisba_widget";
    private static final String SITE = "https://qatta.allinlingo.com/";

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        for (int id : ids) mgr.updateAppWidget(id, build(ctx));
    }

    static void refreshAll(Context ctx) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, HisbaWidgetProvider.class));
        if (ids.length == 0) return;
        RemoteViews v = build(ctx);
        for (int id : ids) mgr.updateAppWidget(id, v);
    }

    private static PendingIntent open(Context ctx, String path, int code) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(SITE + path));
        i.setClass(ctx, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(ctx, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static RemoteViews build(Context ctx) {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_hisba);
        boolean rtl = p.getBoolean("rtl", true);
        v.setInt(R.id.widget_root, "setLayoutDirection", rtl ? View.LAYOUT_DIRECTION_RTL : View.LAYOUT_DIRECTION_LTR);

        String eventId = p.getString("eventId", "");
        boolean has = eventId != null && !eventId.isEmpty();
        v.setViewVisibility(R.id.widget_body, has ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.widget_empty, has ? View.GONE : View.VISIBLE);
        String empty = p.getString("empty", "");
        v.setTextViewText(R.id.widget_empty, empty.isEmpty() ? ctx.getString(R.string.widget_empty) : empty);
        if (has) {
            v.setTextViewText(R.id.widget_title, p.getString("title", ""));
            v.setTextViewText(R.id.widget_label, p.getString("label", ""));
            v.setTextViewText(R.id.widget_amount, p.getString("amount", ""));
            v.setTextViewText(R.id.widget_caption, p.getString("caption", ""));
            boolean over = p.getBoolean("over", false);
            v.setTextColor(R.id.widget_amount, over ? 0xFFFF9B7A : 0xFFFFFFFF);
            v.setProgressBar(R.id.widget_progress, 100, p.getInt("pct", 0), false);
        }
        String quick = p.getString("quick", ""), scan = p.getString("scan", "");
        v.setTextViewText(R.id.widget_quick, quick.isEmpty() ? ctx.getString(R.string.shortcut_quick_short) : quick);
        v.setTextViewText(R.id.widget_scan, scan.isEmpty() ? ctx.getString(R.string.shortcut_scan_short) : scan);

        v.setOnClickPendingIntent(R.id.widget_root, open(ctx, has ? "?event=" + Uri.encode(eventId) : "", 1));
        v.setOnClickPendingIntent(R.id.widget_quick, open(ctx, "?quick=split", 2));
        v.setOnClickPendingIntent(R.id.widget_scan, open(ctx, "?scan=1", 3));
        return v;
    }
}
