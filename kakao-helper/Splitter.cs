// 창 사이 경계선 — 얇은 노란 막대. 끌면 폭이 바뀌고, 두 번 누르면 처음 비율(50 · 23 · 27)로 돌아가요.
using System;
using System.Drawing;
using System.Windows.Forms;

namespace Herb5Kakao
{
    public class Splitter : Form
    {
        public int Idx;                       // 0 = 사이트 | 카톡,  1 = 카톡 | 대화방
        public Func<int, int, int> Clamp;     // (idx, x) → 허용되는 x
        public Action<int, int> Done;         // 놓았을 때 (idx, 가운데 x)
        public Action<int> Reset;             // 두 번 누르기
        bool drag; int half;

        public Splitter(int idx)
        {
            Idx = idx;
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            TopMost = true;
            BackColor = Color.FromArgb(254, 229, 0);
            Cursor = Cursors.SizeWE;
            Text = "경계선";
            MinimumSize = new Size(1, 1);
            DoubleBuffered = true;
        }

        protected override bool ShowWithoutActivation => true;

        protected override CreateParams CreateParams
        {
            get { var p = base.CreateParams; p.ExStyle |= W.WS_EX_TOOLWINDOW | W.WS_EX_NOACTIVATE | W.WS_EX_TOPMOST; return p; }
        }

        public void Put(int cx, int top, int h, int w)
        {
            half = w / 2;
            if (!Visible) { W.SetWindowPos(Handle, W.HWND_TOPMOST, cx - half, top, w, h, W.SWP_NOACTIVATE); Show(); }   // 자리를 먼저 잡고 보여요 (큰 노란 상자가 잠깐 뜨지 않게)
            W.SetWindowPos(Handle, W.HWND_TOPMOST, cx - half, top, w, h, W.SWP_NOACTIVATE | W.SWP_SHOWWINDOW);
        }

        public void Off() { if (Visible) Hide(); drag = false; }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics; int w = ClientSize.Width, h = ClientSize.Height;
            using (var br = new SolidBrush(drag ? Color.FromArgb(58, 48, 0) : Color.FromArgb(254, 229, 0))) g.FillRectangle(br, 0, 0, w, h);
            using (var dot = new SolidBrush(drag ? Color.FromArgb(254, 229, 0) : Color.FromArgb(120, 100, 0)))
                for (int i = -2; i <= 2; i++) g.FillEllipse(dot, w / 2 - 1.5f, h / 2 + i * 9 - 1.5f, 3, 3);
        }

        protected override void OnMouseDown(MouseEventArgs e) { if (e.Button == MouseButtons.Left) { drag = true; Invalidate(); } base.OnMouseDown(e); }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            if (drag)
            {
                int x = Cursor.Position.X; if (Clamp != null) x = Clamp(Idx, x);
                W.SetWindowPos(Handle, W.HWND_TOPMOST, x - half, W.Rect(Handle).T, 0, 0, W.SWP_NOACTIVATE | W.SWP_NOSIZE);
            }
            base.OnMouseMove(e);
        }

        protected override void OnMouseUp(MouseEventArgs e)
        {
            if (drag && e.Button == MouseButtons.Left)
            {
                drag = false; Invalidate();
                var r = W.Rect(Handle); Done?.Invoke(Idx, r.L + half);
            }
            base.OnMouseUp(e);
        }

        protected override void OnMouseDoubleClick(MouseEventArgs e) { Reset?.Invoke(Idx); base.OnMouseDoubleClick(e); }
    }
}
