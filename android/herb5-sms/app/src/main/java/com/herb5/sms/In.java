package com.herb5.sms;

import android.content.*;
import android.database.Cursor;
import android.net.Uri;
import org.json.*;

/** 온 문자 · 온 전화를 사이트에 알려요. */
final class In {
  static void ev(Context c, String t, String n, String m) { if (n == null || n.isEmpty() || H.key(c).isEmpty() || !H.sw(c, t)) return; H.log(c, t, n, false); try { H.queue(c, "ev", new JSONObject().put("t", t).put("n", n).put("m", m)); } catch (JSONException e) { return; } H.flush(c); }
  static long mmsMax(Context c) { try (Cursor q = c.getContentResolver().query(Uri.parse("content://mms/inbox"), new String[] { "_id" }, null, null, "_id desc limit 1")) { return q != null && q.moveToFirst() ? q.getLong(0) : 0; } catch (Exception e) { return -1; } }
  // 긴 문자(LMS) · 사진 문자의 글: 휴대폰이 다 받은 뒤 문자함에서 읽어요
  static boolean mms(Context c) { SharedPreferences p = H.sp(c); long last = p.getLong("mms", -1); if (last < 0 || !Perm.has(c, Perm.SMS[3])) return true; boolean got = false;
    try (Cursor q = c.getContentResolver().query(Uri.parse("content://mms/inbox"), new String[] { "_id", "m_type" }, "_id > " + last, null, "_id asc limit 20")) { while (q != null && q.moveToNext()) { if (q.getInt(1) != 132) return false; long id = q.getLong(0); String n = "", m = "";   // 132 = 다 받음
        try (Cursor a = c.getContentResolver().query(Uri.parse("content://mms/" + id + "/addr"), new String[] { "address" }, "type=137", null, null)) { if (a != null && a.moveToFirst()) n = String.valueOf(a.getString(0)); }
        try (Cursor t = c.getContentResolver().query(Uri.parse("content://mms/part"), new String[] { "text" }, "mid=" + id + " and ct='text/plain'", null, null)) { while (t != null && t.moveToNext()) if (t.getString(0) != null) m += t.getString(0); }
        p.edit().putLong("mms", id).commit(); got = true; ev(c, "sms", n, m.isEmpty() ? "(사진 문자)" : m); } } catch (Exception e) { return true; }
    return got; }
}
