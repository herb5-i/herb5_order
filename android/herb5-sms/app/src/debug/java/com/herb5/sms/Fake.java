package com.herb5.sms;

import android.content.*;
import java.util.*;

/** 시험용(debug)에만: 구글 알림이 온 것처럼 흉내 내요. */
public class Fake extends BroadcastReceiver { @Override public void onReceive(Context c, Intent i) { Map<String, String> m = new HashMap<>(); for (String k : new String[] { "k", "id", "d", "a" }) if (i.hasExtra(k)) m.put(k, i.getStringExtra(k)); PendingResult r = goAsync(); new Thread(() -> { try { Push.take(c, m, i.hasExtra("late") ? System.currentTimeMillis() - 300000 : System.currentTimeMillis()); } finally { r.finish(); } }).start(); } }
