package com.herb5.sms;

import android.app.job.*;

public class Job extends JobService {
  @Override public boolean onStartJob(JobParameters p) { H.IO.execute(() -> { boolean again; if (p.getJobId() == 2) { int n = H.sp(this).getInt("mmsTry", 0) + 1; H.sp(this).edit().putInt("mmsTry", n).commit(); again = !In.mms(this) && n < 6; } else again = !H.flushOnce(this);
      jobFinished(p, again); }); return true; }
  @Override public boolean onStopJob(JobParameters p) { return true; }
}
