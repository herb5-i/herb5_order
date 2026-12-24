package com.herb5.sms;

import android.content.*;
import android.provider.Telephony;
import android.telephony.SmsMessage;

public class SmsIn extends BroadcastReceiver { @Override public void onReceive(Context c, Intent i) { if (!Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(i.getAction())) return; SmsMessage[] L = Telephony.Sms.Intents.getMessagesFromIntent(i); if (L == null || L.length == 0) return; StringBuilder m = new StringBuilder(); for (SmsMessage x : L) if (x != null && x.getMessageBody() != null) m.append(x.getMessageBody()); String n = L[0].getOriginatingAddress();
    PendingResult r = goAsync(); H.IO.execute(() -> { try { In.ev(c, "sms", n, m.toString()); } finally { r.finish(); } }); } }
