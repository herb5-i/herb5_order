package com.herb5.sms;

import android.content.*;

public class SentIn extends BroadcastReceiver { @Override public void onReceive(Context c, Intent i) { int code = getResultCode(); PendingResult r = goAsync(); H.IO.execute(() -> { try { if (Sender.result(c, String.valueOf(i.getStringExtra("id")), String.valueOf(i.getStringExtra("n")), i.hasExtra("k") ? "m" : "r", code)) H.flush(c); } finally { r.finish(); } }); } }
