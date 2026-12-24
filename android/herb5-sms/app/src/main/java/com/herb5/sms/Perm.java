package com.herb5.sms;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.*;

final class Perm {
  static final String[] SMS = { Manifest.permission.SEND_SMS, Manifest.permission.RECEIVE_SMS, Manifest.permission.RECEIVE_MMS, Manifest.permission.READ_SMS }, CALL = { Manifest.permission.READ_PHONE_STATE, Manifest.permission.READ_CALL_LOG };
  static boolean has(Context c, String... p) { for (String x : p) if (c.checkSelfPermission(x) != PackageManager.PERMISSION_GRANTED) return false; return true; }
  static boolean ok(Context c, String k) { switch (k) { case "sms": return has(c, SMS); case "call": return has(c, CALL); case "noti": return Build.VERSION.SDK_INT < 33 || has(c, "android.permission.POST_NOTIFICATIONS"); default: return c.getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(c.getPackageName()); } }
  static final String[] ALL = { "sms", "call", "noti", "bat" };
  static String bad(Context c) { StringBuilder s = new StringBuilder(); for (String k : ALL) if (!ok(c, k)) s.append(s.length() > 0 ? "," : "").append(k); return s.toString(); }
}
