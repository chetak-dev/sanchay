package com.orgexpense.app.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.app.PendingIntent
import android.widget.RemoteViews
import com.orgexpense.app.MainActivity
import com.orgexpense.app.R

/** A simple home-screen widget showing the last-viewed organization's balance. */
class BalanceWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray,
    ) {
        appWidgetIds.forEach { renderWidget(context, appWidgetManager, it) }
    }

    companion object {
        private const val PREFS = "widget"
        private const val KEY_ORG = "org"
        private const val KEY_BALANCE = "balance"

        /** Cache the latest balance and refresh any placed widgets. */
        fun setData(context: Context, orgName: String, balanceText: String) {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putString(KEY_ORG, orgName)
                .putString(KEY_BALANCE, balanceText)
                .apply()
            refresh(context)
        }

        fun refresh(context: Context) {
            val mgr = AppWidgetManager.getInstance(context)
            val ids = mgr.getAppWidgetIds(
                ComponentName(context, BalanceWidgetProvider::class.java),
            )
            ids.forEach { renderWidget(context, mgr, it) }
        }

        private fun renderWidget(context: Context, mgr: AppWidgetManager, id: Int) {
            val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val org = prefs.getString(KEY_ORG, null) ?: "Open the app"
            val balance = prefs.getString(KEY_BALANCE, null) ?: "—"

            val views = RemoteViews(context.packageName, R.layout.widget_balance)
            views.setTextViewText(R.id.widget_org, org)
            views.setTextViewText(R.id.widget_balance, balance)

            val pending = PendingIntent.getActivity(
                context,
                0,
                Intent(context, MainActivity::class.java),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
            views.setOnClickPendingIntent(R.id.widget_root, pending)

            mgr.updateAppWidget(id, views)
        }
    }
}
