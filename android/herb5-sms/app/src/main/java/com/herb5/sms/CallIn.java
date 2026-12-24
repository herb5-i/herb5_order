package com.herb5.sms;

import android.content.*;
import android.telephony.TelephonyManager;

public class CallIn extends BroadcastReceiver { @Override public void onReceive(Context c, Intent i) { if (!TelephonyManager.EXTRA_STATE_RINGING.equals(i.getStringExtra(TelephonyManager.EXTRA_STATE))) return; @SuppressWarnings("deprecation") String n = i.getStringExtra(TelephonyManager.EXTRA_INCOMING_NUMBER); if (n == null || n.isEmpty()) return;
    SharedPreferences p = H.sp(c); long now = System.currentTimeMillis(); if (n.equals(p.getString("lastCall", "")) && now - p.getLong("lastCallT", 0) < 15000) return; p.edit().putString("lastCall", n).putLong("lastCallT", now).commit();   // 벨이 울리는 동안 두 번 알려 와요
    PendingResult r = goAsync(); H.IO.execute(() -> { try { In.ev(c, "call", n, ""); } finally { r.finish(); } }); } }
