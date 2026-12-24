package com.herb5.sms;

import android.content.*;

public class MmsIn extends BroadcastReceiver { @Override public void onReceive(Context c, Intent i) { if (H.key(c).isEmpty()) return; H.sp(c).edit().putInt("mmsTry", 0).commit(); H.later(c, 2, 8000); } }
