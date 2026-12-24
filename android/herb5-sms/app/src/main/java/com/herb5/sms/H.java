package com.herb5.sms;

import android.app.*;
import android.app.job.*;
import android.content.*;
import android.util.Base64;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.concurrent.*;
import javax.crypto.Cipher;
import javax.crypto.spec.*;
import org.json.*;

/** 저장 · 서버와 주고받기 · 오늘 기록. 열쇠와 기록은 이 휴대폰 안에만 있어요. */
final class H {
  static final ExecutorService IO = Executors.newSingleThreadExecutor();
  static SharedPreferences sp(Context c) { return c.getApplicationContext().getSharedPreferences("h5", 0); }
  static String key(Context c) { return sp(c).getString("key", ""); }
  static boolean sw(Context c, String k) { return sp(c).getBoolean("sw_" + k, true); }

  static byte[] sha(String s) { try { return MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)); } catch (Exception e) { throw new RuntimeException(e); } }
  static String hex(byte[] b) { StringBuilder s = new StringBuilder(); for (byte x : b) s.append(String.format("%02x", x)); return s.toString(); }
  static JSONObject open(String key, String b64) throws Exception { byte[] b = Base64.decode(b64, Base64.DEFAULT); Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
    c.init(Cipher.DECRYPT_MODE, new SecretKeySpec(sha("enc|" + key), "AES"), new GCMParameterSpec(128, b, 0, 12)); return new JSONObject(new String(c.doFinal(b, 12, b.length - 12), StandardCharsets.UTF_8)); }

  static final class Res { int code; JSONObject j = new JSONObject(); String msg() { return j.optString("message", code == 0 ? "인터넷이 안 돼요" : "서버가 답하지 않아요 (" + code + ")"); } }
  static Res post(Context c, String path, JSONObject b) { Res r = new Res(); HttpURLConnection h = null;
    try { h = (HttpURLConnection) new URL(BuildConfig.BASE + "/ph/app/" + path).openConnection(); h.setConnectTimeout(4000); h.setReadTimeout(9000); h.setRequestMethod("POST"); h.setDoOutput(true);
      h.setRequestProperty("Content-Type", "application/json"); String k = key(c); if (!k.isEmpty()) h.setRequestProperty("X-Herb5-App", hex(sha("auth|" + k)));
      try (OutputStream o = h.getOutputStream()) { o.write(b.toString().getBytes(StandardCharsets.UTF_8)); }
      r.code = h.getResponseCode(); InputStream in = r.code < 400 ? h.getInputStream() : h.getErrorStream(); ByteArrayOutputStream o = new ByteArrayOutputStream(); if (in != null) { byte[] u = new byte[8192]; int n; while ((n = in.read(u)) > 0) o.write(u, 0, n); }
      try { r.j = new JSONObject(o.toString("UTF-8")); } catch (JSONException e) { /* 글이 아닌 답 */ } } catch (IOException e) { r.code = 0; } finally { if (h != null) h.disconnect(); }
    return r; }

  // 못 보낸 알림(결과 · 온 문자 · 온 전화)은 모아 뒀다가 인터넷이 되면 다시 보내요
  static synchronized void queue(Context c, String path, JSONObject b) { try { JSONArray a = new JSONArray(sp(c).getString("out", "[]")); a.put(new JSONObject().put("p", path).put("b", b)); while (a.length() > 200) a.remove(0); sp(c).edit().putString("out", a.toString()).commit(); } catch (JSONException e) { /* 못 읽으면 새로 */ sp(c).edit().remove("out").commit(); } }
  private static synchronized JSONObject head(Context c) { try { JSONArray a = new JSONArray(sp(c).getString("out", "[]")); return a.length() > 0 ? a.getJSONObject(0) : null; } catch (JSONException e) { return null; } }
  private static synchronized void drop(Context c) { try { JSONArray a = new JSONArray(sp(c).getString("out", "[]")); a.remove(0); sp(c).edit().putString("out", a.toString()).commit(); } catch (JSONException e) { sp(c).edit().remove("out").commit(); } }
  static boolean flush(Context c) { boolean ok = flushOnce(c); if (!ok) later(c, 1, 0); return ok; }
  static boolean flushOnce(Context c) { synchronized (IO) { for (JSONObject x; !key(c).isEmpty() && (x = head(c)) != null; ) { Res r = post(c, x.optString("p"), x.optJSONObject("b")); if (r.code == 401) { cut(c); return true; } if (r.code == 0 || r.code >= 500) return false; drop(c); } return true; } }
  static void later(Context c, int id, long ms) { JobInfo.Builder b = new JobInfo.Builder(id, new ComponentName(c, Job.class)).setBackoffCriteria(15000, JobInfo.BACKOFF_POLICY_LINEAR); if (id == 1) b.setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY); if (ms > 0) b.setMinimumLatency(ms).setOverrideDeadline(ms + 5000); c.getSystemService(JobScheduler.class).schedule(b.build()); }
  static void report(Context c, String id, String s, String e) { try { JSONObject x = new JSONObject().put("id", id).put("s", s); if (!e.isEmpty()) x.put("e", e); queue(c, "st", new JSONObject().put("list", new JSONArray().put(x))); } catch (JSONException er) { /* 없음 */ } }

  // 앱 상태를 서버에 알려요 (알림 번호 · 보내기 꺼짐 · 빠진 권한)
  static Res up(Context c, String tok) { JSONObject b = new JSONObject(); try { if (tok != null) b.put("tok", tok); b.put("v", BuildConfig.VERSION_NAME).put("sw", sw(c, "send") ? "on" : "off").put("bad", Perm.bad(c)); } catch (JSONException e) { /* 없음 */ } Res r = post(c, "up", b); if (r.code == 401) cut(c); return r; }
  static void cut(Context c) { sp(c).edit().remove("key").remove("out").remove("home").commit(); note(c, "사이트와 연결이 끊겼어요", "앱을 열고 연결 번호를 다시 넣어 주세요"); }

  static String day() { return new SimpleDateFormat("yyyyMMdd", Locale.US).format(new Date()); }
  static synchronized void log(Context c, String kind, String n, boolean bad) { SharedPreferences p = sp(c); SharedPreferences.Editor e = p.edit(); boolean same = day().equals(p.getString("day", "")); JSONArray a;
    try { a = new JSONArray(same ? p.getString("log", "[]") : "[]"); JSONArray o = new JSONArray().put(new JSONObject().put("k", kind).put("n", n).put("t", System.currentTimeMillis()).put("b", bad)); for (int i = 0; i < a.length() && i < 99; i++) o.put(a.get(i)); a = o; } catch (JSONException x) { a = new JSONArray(); }
    if (!same) e.putString("day", day()).putInt("c_sent", 0).putInt("c_sms", 0).putInt("c_call", 0);
    String ck = kind.equals("sms") ? "c_sms" : kind.equals("call") ? "c_call" : bad ? "" : "c_sent"; if (!ck.isEmpty()) e.putInt(ck, (same ? p.getInt(ck, 0) : 0) + 1);
    e.putString("log", a.toString()).commit(); }
  static int cnt(Context c, String k) { return day().equals(sp(c).getString("day", "")) ? sp(c).getInt(k, 0) : 0; }
  static String tel(String n) { n = n.replaceFirst("^\\+82", "0"); java.util.regex.Matcher m = java.util.regex.Pattern.compile("^(01\\d|050\\d|02|0\\d{2})(\\d{3,4})(\\d{4})$").matcher(n); return m.matches() ? m.group(1) + "-" + m.group(2) + "-" + m.group(3) : n; }

  static PendingIntent openApp(Context c) { return PendingIntent.getActivity(c, 0, new Intent(c, Main.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT); }
  static void note(Context c, String t, String m) { c.getSystemService(NotificationManager.class).notify(2, new Notification.Builder(c, App.CH_BAD).setSmallIcon(R.drawable.st).setColor(0xFF1F6B43).setContentTitle(t).setContentText(m).setStyle(new Notification.BigTextStyle().bigText(m)).setAutoCancel(true).setContentIntent(openApp(c)).build()); }
}
