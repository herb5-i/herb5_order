package com.herb5.sms;

import android.app.Activity;
import android.content.*;
import android.graphics.*;
import android.graphics.drawable.*;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.text.*;
import android.view.*;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.*;
import com.google.firebase.messaging.FirebaseMessaging;
import java.text.SimpleDateFormat;
import java.util.*;
import org.json.*;

/** 화면 셋: 연결 번호 → 허용 네 가지 → 첫 화면 */
public class Main extends Activity implements SharedPreferences.OnSharedPreferenceChangeListener {
  static final int BG = 0xFFF5F4EC, INK = 0xFF1D2721, MUTE = 0xFF5D675F, ACC = 0xFF1F6B43, LINE = 0xFFDCDFD4, BAD = 0xFFB23A22;
  final Handler ui = new Handler(Looper.getMainLooper()); LinearLayout box; ScrollView sv; String page = ""; boolean busy, asked; String err = ""; long cutAt;
  final Runnable tick = () -> { if (page.equals("home")) draw(); };

  @Override protected void onCreate(Bundle b) { super.onCreate(b); getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR); sv = new ScrollView(this); sv.setFillViewport(true); sv.setFitsSystemWindows(true); sv.setBackgroundColor(BG); sv.setVerticalScrollBarEnabled(false); box = new LinearLayout(this); box.setOrientation(LinearLayout.VERTICAL); box.setPadding(dp(20), dp(10), dp(20), dp(28)); sv.addView(box, new ScrollView.LayoutParams(-1, -2)); setContentView(sv); }
  @Override protected void onResume() { super.onResume(); H.sp(this).registerOnSharedPreferenceChangeListener(this); if (!H.key(this).isEmpty()) { sync(); H.IO.execute(() -> { H.up(this, null); H.flush(this); }); } draw(); }
  @Override protected void onPause() { super.onPause(); H.sp(this).unregisterOnSharedPreferenceChangeListener(this); }
  @Override public void onSharedPreferenceChanged(SharedPreferences p, String k) { ui.post(() -> { if (isDestroyed()) return; if (H.key(this).isEmpty() != page.equals("pair")) draw(); else if (page.equals("home")) { ui.removeCallbacks(tick); ui.postDelayed(tick, 120); } }); }
  void sync() { SharedPreferences p = H.sp(this); if (p.getLong("mms", -1) < 0 && Perm.has(this, Perm.SMS[3])) p.edit().putLong("mms", Math.max(0, In.mmsMax(this))).commit(); }   // 연결하기 전에 온 문자는 안 보내요
  @Override public void onRequestPermissionsResult(int r, String[] p, int[] g) { super.onRequestPermissionsResult(r, p, g); String k = Perm.ALL[r]; if (!Perm.ok(this, k)) { asked = true; if (!shouldShowRequestPermissionRationale(p.length > 0 ? p[0] : "")) startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))); } sync(); draw(); }

  int dp(float v) { return Math.round(v * getResources().getDisplayMetrics().density); }
  GradientDrawable bg(int c, float r) { GradientDrawable d = new GradientDrawable(); d.setColor(c); d.setCornerRadius(dp(r)); return d; }
  TextView tx(String s, float z, int c, boolean b) { TextView t = new TextView(this); t.setText(s); t.setTextSize(z); t.setTextColor(c); if (b) t.setTypeface(Typeface.DEFAULT_BOLD); t.setIncludeFontPadding(false); t.setLineSpacing(0, 1.25f); if (Build.VERSION.SDK_INT >= 33) t.setLineBreakWordStyle(android.graphics.text.LineBreakConfig.LINE_BREAK_WORD_STYLE_PHRASE); return t; }
  LinearLayout row() { LinearLayout r = new LinearLayout(this); r.setGravity(Gravity.CENTER_VERTICAL); return r; }
  LinearLayout.LayoutParams lp(int w, int h, int top) { LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(w, h); p.topMargin = dp(top); return p; }
  static LinearLayout.LayoutParams grow() { return new LinearLayout.LayoutParams(0, -2, 1); }
  void line(ViewGroup v) { View l = new View(this); l.setBackgroundColor(LINE); v.addView(l, new LinearLayout.LayoutParams(-1, Math.max(1, dp(1)))); }
  TextView btn(String s, int bgc, int fg, float r) { TextView t = tx(s, 16, fg, true); t.setGravity(Gravity.CENTER); t.setPadding(dp(16), dp(10), dp(16), dp(10)); t.setMinHeight(dp(44)); t.setBackground(new RippleDrawable(android.content.res.ColorStateList.valueOf(0x33000000), bg(bgc, r), null)); t.setClickable(true); t.setFocusable(true); t.setAccessibilityDelegate(new View.AccessibilityDelegate() { @Override public void onInitializeAccessibilityNodeInfo(View v, AccessibilityNodeInfo i) { super.onInitializeAccessibilityNodeInfo(v, i); i.setClassName("android.widget.Button"); } }); return t; }
  void big(TextView b, boolean on) { b.setEnabled(on); b.setTextColor(on ? 0xFFFFFFFF : MUTE); b.setBackground(new RippleDrawable(android.content.res.ColorStateList.valueOf(0x33000000), bg(on ? ACC : 0xFFC6CCC4, 14), null)); }
  void say(String s) { Toast.makeText(this, s, Toast.LENGTH_SHORT).show(); }

  void head() { LinearLayout r = row(); ImageView i = new ImageView(this); i.setImageResource(R.mipmap.ic); i.setClipToOutline(true); i.setBackground(bg(0xFFFFFFFF, 9)); r.addView(i, new LinearLayout.LayoutParams(dp(32), dp(32))); TextView t = tx("허브아이 문자", 17, INK, true); t.setPadding(dp(10), 0, 0, 0); r.addView(t); box.addView(r, new LinearLayout.LayoutParams(-1, dp(48))); }
  void title(String s) { TextView t = tx(s, 25, INK, true); t.setLineSpacing(0, 1.05f); if (Build.VERSION.SDK_INT >= 28) t.setAccessibilityHeading(true); LinearLayout.LayoutParams p = lp(-1, -2, 32); p.bottomMargin = dp(24); box.addView(t, p); }
  void draw() { SharedPreferences p = H.sp(this); String to = H.key(this).isEmpty() ? "pair" : p.getBoolean("home", false) ? "home" : "perm"; if (to.equals("pair") && page.equals("pair") && box.getChildCount() > 0) return; int y = to.equals(page) ? sv.getScrollY() : 0; page = to; box.removeAllViews(); head(); if (to.equals("pair")) pair(); else if (to.equals("perm")) perm(); else home(); sv.post(() -> sv.scrollTo(0, y)); }

  // ① 연결 번호: 칸은 하나(글자 사이를 벌림) — 붙여 넣기도 돼요
  void pair() { title("사이트에 나온\n연결 번호를 넣어 주세요"); EditText e = new EditText(this); e.setInputType(InputType.TYPE_CLASS_NUMBER); e.setFilters(new InputFilter[] { new InputFilter.LengthFilter(6) }); e.setTextSize(32); e.setTypeface(Typeface.create("monospace", Typeface.BOLD)); e.setLetterSpacing(.32f); e.setGravity(Gravity.CENTER); e.setTextColor(INK); e.setHint("000000"); e.setHintTextColor(0xFFD3D6CC); e.setContentDescription("연결 번호 6자리"); GradientDrawable g = bg(0xFFFFFFFF, 14); g.setStroke(dp(1), 0xFFC9CEC5); e.setBackground(g); e.setPadding(dp(12), 0, dp(4), 0); box.addView(e, new LinearLayout.LayoutParams(-1, dp(72)));
    TextView er = tx(err, 14, BAD, false); er.setMinHeight(dp(24)); er.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE); box.addView(er, lp(-1, -2, 10)); TextView b = btn("연결하기", ACC, 0xFFFFFFFF, 14); big(b, false); box.addView(b, lp(-1, dp(56), 10));
    e.addTextChangedListener(new TextWatcher() { public void beforeTextChanged(CharSequence s, int a, int c, int d) { } public void onTextChanged(CharSequence s, int a, int c, int d) { er.setText(""); big(b, !busy && s.length() == 6); } public void afterTextChanged(Editable s) { } });
    b.setOnClickListener(v -> { if (busy) return; busy = true; big(b, false); er.setText(""); getSystemService(InputMethodManager.class).hideSoftInputFromWindow(e.getWindowToken(), 0); join(e.getText().toString(), m -> { busy = false; if (m.isEmpty()) { draw(); return; } er.setText(m); big(b, e.length() == 6); }); }); e.setOnEditorActionListener((v, a, k) -> { if (b.isEnabled()) b.performClick(); return true; }); e.requestFocus(); }
  interface Done { void on(String err); }
  void join(String code, Done d) { if (BuildConfig.FB_APP.isEmpty()) { if (BuildConfig.DEBUG) joinWith(code, String.join("", Collections.nCopies(10, "test-token")), d); else d.on("이 설치 파일은 아직 시험용이에요"); return; }
    FirebaseMessaging.getInstance().getToken().addOnCompleteListener(t -> { if (t.isSuccessful()) joinWith(code, t.getResult(), d); else d.on("구글 알림 번호를 받지 못했어요 · 인터넷과 플레이 스토어를 확인해 주세요"); }); }
  void joinWith(String code, String tok, Done d) { H.IO.execute(() -> { JSONObject b = new JSONObject(); String n = Settings.Global.getString(getContentResolver(), Settings.Global.DEVICE_NAME); try { b.put("c", code).put("tok", tok).put("name", n == null || n.isEmpty() ? Build.MODEL : n).put("v", BuildConfig.VERSION_NAME); } catch (JSONException e) { /* 없음 */ } H.Res r = H.post(this, "join", b); String k = r.j.optString("key"); boolean ok = r.code == 200 && k.length() == 64; if (ok) H.sp(this).edit().putString("key", k).remove("home").remove("out").remove("mms").commit(); ui.post(() -> { if (!isDestroyed()) d.on(ok ? "" : r.msg()); }); }); }

  // ② 허용 네 가지
  void perm() { title("네 가지를\n허용해 주세요"); String[][] L = { { "sms", "문자", "단체문자를 보내고 온 문자를 받아요" }, { "call", "전화", "누가 전화했는지 사이트에 알려요" }, { "noti", "알림", "보내는 중인지 보여 줘요" }, { "bat", "배터리 절전에서 빼기", "화면이 꺼져 있어도 문자가 나가요" } }; int n = 0;
    for (int i = 0; i < 4; i++) { String[] x = L[i]; int idx = i; line(box); LinearLayout r = row(), t = new LinearLayout(this); t.setOrientation(LinearLayout.VERTICAL); t.addView(tx(x[1], 16, INK, true)); t.addView(tx(x[2], 13.5f, MUTE, false), lp(-1, -2, 3)); r.setMinimumHeight(dp(72)); r.setPadding(0, dp(8), 0, dp(8)); LinearLayout.LayoutParams g = grow(); g.rightMargin = dp(12); r.addView(t, g);
      if (Perm.ok(this, x[0])) { n++; r.addView(tx("허용됨", 14.5f, ACC, true)); } else { TextView b = btn("허용", ACC, 0xFFFFFFFF, 12); b.setContentDescription(x[1] + " 허용"); b.setOnClickListener(v -> ask(idx)); r.addView(b); } box.addView(r); } line(box);
    if (asked && n < 4) box.addView(tx("문자 허용이 막혀 있으면: 휴대폰 설정 › 애플리케이션 › 허브아이 문자 › 오른쪽 위 점 3개 › [제한된 설정 허용]을 누른 뒤 다시 허용해 주세요.", 14, MUTE, false), lp(-1, -2, 16));
    TextView b = btn("시작하기", ACC, 0xFFFFFFFF, 14); big(b, n == 4); b.setOnClickListener(v -> { sync(); H.sp(this).edit().putBoolean("home", true).commit(); H.IO.execute(() -> H.up(this, null)); draw(); }); box.addView(b, lp(-1, dp(56), 20)); }
  @android.annotation.SuppressLint("BatteryLife") void ask(int i) { String k = Perm.ALL[i]; if (k.equals("bat")) { try { startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName()))); } catch (ActivityNotFoundException e) { startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)); } return; } requestPermissions(k.equals("sms") ? Perm.SMS : k.equals("call") ? Perm.CALL : new String[] { "android.permission.POST_NOTIFICATIONS" }, i); }

  // ③ 첫 화면
  void home() { SharedPreferences p = H.sp(this); String bad = Perm.bad(this); boolean off = !H.sw(this, "send"), fresh = System.currentTimeMillis() - p.getLong("pt", 0) < 90000; int q = fresh ? p.getInt("pq", 0) : 0, d = fresh ? p.getInt("pd", 0) : 0; boolean run = q > d, prob = !bad.isEmpty(); int sub = off || prob ? 0xFFE8E6DA : 0xFFD8E8DE;
    LinearLayout w = new LinearLayout(this); w.setOrientation(LinearLayout.VERTICAL); w.setPadding(dp(20), dp(22), dp(20), dp(18)); w.setBackground(bg(prob ? 0xFF8A3420 : off ? 0xFF5B5A50 : 0xFF1F5A3A, 22)); w.addView(tx(prob ? "허용이 꺼져 있어요" : off ? "문자 보내기를 멈췄어요" : run ? "문자를 보내고 있어요" : "문자를 보낼 준비가 됐어요", 21, 0xFFFFFFFF, true)); w.addView(tx(prob ? "다시 허용해야 문자와 전화가 이어져요" : off ? "다시 켜면 사이트에서 보낼 수 있어요" : run ? d + " / " + q + "건" : "사이트와 연결됨", 14.5f, sub, false), lp(-1, -2, 5));
    if (run) { ProgressBar b = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal); b.setMax(q); b.setProgress(d); b.setProgressTintList(android.content.res.ColorStateList.valueOf(0xFFFFFFFF)); b.setProgressBackgroundTintList(android.content.res.ColorStateList.valueOf(0x66FFFFFF)); w.addView(b, lp(-1, dp(8), 12)); ui.removeCallbacks(tick); ui.postDelayed(tick, 30000); }
    if (prob) { TextView b = btn("다시 허용하기", 0xFFFFFFFF, 0xFF8A3420, 12); b.setOnClickListener(v -> { p.edit().putBoolean("home", false).commit(); draw(); }); w.addView(b, lp(-1, -2, 14)); }
    View l = new View(this); l.setBackgroundColor(0x2EFFFFFF); w.addView(l, lp(-1, dp(1), 16)); LinearLayout c = row(); String[][] C = { { "c_sent", "보낸 문자" }, { "c_sms", "온 문자" }, { "c_call", "온 전화" } }; for (String[] x : C) { LinearLayout v = new LinearLayout(this); v.setOrientation(LinearLayout.VERTICAL); v.addView(tx(String.valueOf(H.cnt(this, x[0])), 22, 0xFFFFFFFF, true)); v.addView(tx(x[1], 13.5f, sub, false), lp(-1, -2, 2)); c.addView(v, grow()); } w.addView(c, lp(-1, -2, 12)); box.addView(w, lp(-1, -2, 14));
    String[][] S = { { "send", "문자 보내기" }, { "sms", "온 문자 알리기" }, { "call", "온 전화 알리기" } }; Space sp = new Space(this); box.addView(sp, new LinearLayout.LayoutParams(-1, dp(6)));
    for (int i = 0; i < 3; i++) { String[] x = S[i]; if (i > 0) line(box); Switch s = new Switch(this); s.setText(x[1]); s.setTextSize(16); s.setTextColor(INK); s.setTypeface(Typeface.DEFAULT_BOLD); s.setMinHeight(dp(60)); s.setChecked(H.sw(this, x[0])); int[][] st = { { android.R.attr.state_checked }, {} }; s.setTrackTintList(new android.content.res.ColorStateList(st, new int[] { ACC, 0xFF9AA39A })); s.setThumbTintList(new android.content.res.ColorStateList(st, new int[] { ACC, 0xFFFFFFFF })); s.setOnCheckedChangeListener((v, on) -> { p.edit().putBoolean("sw_" + x[0], on).commit(); if (x[0].equals("send")) H.IO.execute(() -> H.up(this, null)); }); box.addView(s, new LinearLayout.LayoutParams(-1, -2)); }
    line(box); TextView h = tx("오늘 기록", 15.5f, INK, true); if (Build.VERSION.SDK_INT >= 28) h.setAccessibilityHeading(true); LinearLayout.LayoutParams hp = lp(-1, -2, 24); hp.bottomMargin = dp(10); box.addView(h, hp); JSONArray a = new JSONArray(); if (H.day().equals(p.getString("day", ""))) try { a = new JSONArray(p.getString("log", "[]")); } catch (JSONException e) { /* 비어 있음 */ }
    if (a.length() == 0) { line(box); box.addView(tx("아직 없어요", 14.5f, MUTE, false), lp(-1, -2, 12)); } SimpleDateFormat f = new SimpleDateFormat("a h:mm", Locale.KOREA);
    for (int i = 0; i < Math.min(30, a.length()); i++) { JSONObject x = a.optJSONObject(i); if (x == null) continue; line(box); LinearLayout r = row(); r.setMinimumHeight(dp(44)); boolean b = x.optBoolean("b"); String k = x.optString("k"); TextView t = tx(k.equals("sms") ? "온 문자" : k.equals("call") ? "온 전화" : b ? "못 보냄" : "보냄", 14.5f, b ? BAD : MUTE, b); r.addView(t, new LinearLayout.LayoutParams(dp(66), -2)); r.addView(tx(H.tel(x.optString("n")), 15, INK, true), grow()); r.addView(tx(f.format(new Date(x.optLong("t"))), 13.5f, MUTE, false)); box.addView(r); }
    boolean sure = System.currentTimeMillis() - cutAt < 3000; TextView b = btn("연결 끊기", sure ? BAD : 0xFFE4E8DD, sure ? 0xFFFFFFFF : INK, 14); b.setOnClickListener(v -> { if (System.currentTimeMillis() - cutAt > 3000) { cutAt = System.currentTimeMillis(); say("한 번 더 누르면 연결을 끊어요"); draw(); ui.postDelayed(tick, 3100); return; } cutAt = 0; H.IO.execute(() -> { H.post(this, "bye", new JSONObject()); H.sp(this).edit().remove("key").remove("out").remove("home").commit(); }); }); box.addView(b, lp(-1, dp(54), 24));
    TextView v = tx("버전 " + BuildConfig.VERSION_NAME, 12.5f, MUTE, false); v.setGravity(Gravity.CENTER); box.addView(v, lp(-1, -2, 14)); }
}
