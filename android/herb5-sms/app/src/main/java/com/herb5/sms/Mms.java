package com.herb5.sms;

import android.app.PendingIntent;
import android.content.*;
import android.graphics.*;
import android.net.Uri;
import android.os.*;
import android.telephony.SmsManager;
import android.util.Base64;
import java.io.*;
import java.nio.charset.StandardCharsets;
import org.json.*;

/** 사진 문자(MMS): 사진을 한 번만 받아 두고, 받는 분마다 편지 봉투(PDU)를 만들어 휴대폰에 맡겨요. */
final class Mms {
  static File dir(Context c) { File d = new File(c.getCacheDir(), "mms"); d.mkdirs(); return d; }
  static void clean(Context c) { File[] L = dir(c).listFiles(); if (L != null) for (File f : L) if (f.lastModified() < System.currentTimeMillis() - 2 * 36e5) f.delete(); }

  // 사진 (같은 사진이면 다시 안 받아요)
  static byte[] pic(Context c, String id, int max) throws Exception { File f = new File(dir(c), id); byte[] b;
    if (f.exists()) { f.setLastModified(System.currentTimeMillis()); b = read(f); } else { H.Res r = H.post(c, "pic", new JSONObject().put("id", id)); if (r.code != 200) throw new IOException("net"); b = Base64.decode(r.j.getString("d"), Base64.DEFAULT); write(f, b); }
    return fit(b, max); }
  static byte[] fit(byte[] b, int max) throws IOException { boolean jpg = b.length > 2 && (b[0] & 255) == 0xFF && (b[1] & 255) == 0xD8; if (jpg && b.length <= max) return b;
    Bitmap m = BitmapFactory.decodeByteArray(b, 0, b.length); if (m == null) throw new IOException("pic"); int w = m.getWidth(), h = m.getHeight();
    for (int i = 0; i < 12; i++) { double k = Math.pow(.85, Math.max(0, i - 3)); int W = Math.max(1, (int) (w * k)), Hh = Math.max(1, (int) (h * k)); Bitmap o = Bitmap.createBitmap(W, Hh, Bitmap.Config.ARGB_8888); Canvas v = new Canvas(o); v.drawColor(Color.WHITE); v.drawBitmap(m, null, new Rect(0, 0, W, Hh), new Paint(Paint.FILTER_BITMAP_FLAG)); ByteArrayOutputStream s = new ByteArrayOutputStream(); o.compress(Bitmap.CompressFormat.JPEG, i == 0 ? 85 : i == 1 ? 75 : 65, s); o.recycle(); if (s.size() <= max) return s.toByteArray(); }
    throw new IOException("big"); }

  static void send(Context c, SmsManager s, String id, String n, String text, String pic, PendingIntent pi) throws Exception { clean(c); Bundle g = s.getCarrierConfigValues(); int lim = g == null ? 0 : g.getInt(SmsManager.MMS_CONFIG_MAX_MESSAGE_SIZE, 0); if (lim < 50000) lim = 300 * 1024; lim = Math.min(lim, 1000 * 1024);   // 통신사가 받아 주는 크기
    byte[] t = text.getBytes(StandardCharsets.UTF_8), p = pic(c, pic, lim - t.length - 3000); File f = new File(dir(c), id + ".pdu"); write(f, pdu(id, n, t, p)); s.sendMultimediaMessage(c, Uri.parse("content://" + c.getPackageName() + ".mms/" + f.getName()), null, null, pi); }

  // MMS 규격(OMA MMS 1.2 · M-Send.req): 머리말 + [배치 · 사진 · 글]
  static byte[] pdu(String id, String n, byte[] text, byte[] jpg) throws IOException { O o = new O(); o.b(0x8C, 0x80).b(0x98).s(id).b(0x8D, 0x92).b(0x85).l(System.currentTimeMillis() / 1000).b(0x89, 1, 0x81).b(0x97).s(n + "/TYPE=PLMN").b(0x8A, 0x80).b(0x88, 5, 0x81, 3, 0x03, 0xF4, 0x80).b(0x8F, 0x81).b(0x86, 0x81).b(0x90, 0x81);
    O ct = new O(); ct.b(0xB3).b(0x89).s("application/smil").b(0x8A).s("<smil>"); o.b(0x84).v(ct); String smil = "<smil><head><layout><root-layout/><region id=\"Image\" top=\"0\" left=\"0\" height=\"70%\" width=\"100%\" fit=\"meet\"/><region id=\"Text\" top=\"70%\" left=\"0\" height=\"30%\" width=\"100%\" fit=\"scroll\"/></layout></head><body><par dur=\"5000ms\"><img src=\"photo.jpg\" region=\"Image\"/><text src=\"text.txt\" region=\"Text\"/></par></body></smil>";
    o.u(3); O a = new O(); a.s("application/smil").b(0x85).s("smil.xml"); part(o, a, "smil", "smil.xml", smil.getBytes(StandardCharsets.UTF_8)); a = new O(); a.b(0x9E).b(0x85).s("photo.jpg"); part(o, a, "photo", "photo.jpg", jpg); a = new O(); a.b(0x83).b(0x85).s("text.txt").b(0x81, 0xEA); part(o, a, "text", "text.txt", text); return o.toByteArray(); }
  private static void part(O o, O type, String cid, String loc, byte[] d) throws IOException { O h = new O(); h.v(type).b(0xC0, 0x22).s("<" + cid + ">").b(0x8E).s(loc); o.u(h.size()).u(d.length); h.writeTo(o); o.write(d); }
  static final class O extends ByteArrayOutputStream { O b(int... v) { for (int x : v) write(x); return this; } O s(String x) { byte[] d = x.getBytes(StandardCharsets.US_ASCII); write(d, 0, d.length); write(0); return this; }
    O l(long v) { b(4, (int) (v >> 24), (int) (v >> 16), (int) (v >> 8), (int) v); return this; } O u(int v) { int k = 28; while (k > 0 && (v >> k) == 0) k -= 7; for (; k > 0; k -= 7) write(((v >> k) & 0x7F) | 0x80); write(v & 0x7F); return this; }
    O v(O x) throws IOException { if (x.size() < 31) write(x.size()); else { write(31); u(x.size()); } x.writeTo(this); return this; } }

  static byte[] read(File f) throws IOException { byte[] b = new byte[(int) f.length()]; try (DataInputStream i = new DataInputStream(new FileInputStream(f))) { i.readFully(b); } return b; }
  static void write(File f, byte[] b) throws IOException { File t = new File(f.getPath() + ".t"); try (FileOutputStream o = new FileOutputStream(t)) { o.write(b); } if (!t.renameTo(f)) throw new IOException("file"); }
}
