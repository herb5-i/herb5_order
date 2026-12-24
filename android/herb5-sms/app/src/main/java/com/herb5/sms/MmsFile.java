package com.herb5.sms;

import android.content.*;
import android.database.Cursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import java.io.*;

/** 만든 사진 문자 파일을 휴대폰의 문자 보내기 기능만 읽게 해 줘요 (밖에서는 못 열어요). */
public class MmsFile extends ContentProvider {
  @Override public boolean onCreate() { return true; }
  @Override public ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException { String n = String.valueOf(u.getLastPathSegment()); if (!n.matches("ha[0-9a-f]{12}-\\d\\.pdu") || !"r".equals(mode)) throw new FileNotFoundException(); return ParcelFileDescriptor.open(new File(Mms.dir(getContext()), n), ParcelFileDescriptor.MODE_READ_ONLY); }
  @Override public String getType(Uri u) { return "application/vnd.wap.mms-message"; }
  @Override public Cursor query(Uri u, String[] p, String s, String[] a, String o) { return null; }
  @Override public Uri insert(Uri u, ContentValues v) { return null; }
  @Override public int delete(Uri u, String s, String[] a) { return 0; }
  @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
