// Der Bondrucker am oberen Bildschirmrand: Bei jeder Buchung schiebt sich ein Schlitz heraus und druckt einen Bon.
//   Maus darueber: bleibt haengen · Klick: im Cockpit oeffnen · nach unten ziehen: abreissen
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using static Cockpit.Texts;

namespace Cockpit
{
    sealed class Printer
    {
        public event Action<string> Open;
        readonly List<Receipt> queue = new List<Receipt>();
        PrinterWindow window;
        bool paused;
        public bool IsBusy { get; private set; }
        /// Waehrend einer Vorfuehrung druckt nichts: Der Kunde sieht den Bildschirm.
        public bool Paused { get => paused; set { paused = value; if (!value) Next(); } }
        /// Lage des Fensters, fuer den Selbsttest
        public Rectangle Bounds => window?.Bounds ?? Rectangle.Empty;

        public void Show(Receipt receipt)
        {
            queue.Add(receipt);
            // Viele auf einmal: Die letzten drei drucken, der Rest steht als Zahl darauf
            if (queue.Count > 4)
            {
                var hidden = queue.Count - 3;
                var sum = new Receipt(receipt.Agency, T("Noch {0} weitere", hidden)) { Cents = queue.Take(hidden).Sum(r => r.Cents), AmountLabel = T("Zusammen") };
                sum.Lines.Add(T("Alle Ereignisse stehen im Cockpit."));
                queue.RemoveRange(0, hidden);
                queue.Insert(0, sum);
            }
            Next();
        }

        void Next()
        {
            if (IsBusy || paused || queue.Count == 0) return;
            // Vollbild-Praesentation oder Spiel: spaeter noch einmal versuchen
            if (Native.IsPresenting()) { Wait.For(5, Next); return; }
            IsBusy = true;
            var receipt = queue[0];
            queue.RemoveAt(0);
            if (window == null) { window = new PrinterWindow(); window.Clicked += path => Open?.Invoke(path); }
            window.Print(receipt, () => queue.Count > 0, () => { IsBusy = false; Next(); });
        }
    }

    /// Etwas nach einer Pause auf dem Hauptfaden ausfuehren
    static class Wait
    {
        public static void For(double seconds, Action run)
        {
            var timer = new Timer { Interval = Math.Max(1, (int)(seconds * 1000)) };
            timer.Tick += (_, __) => { timer.Dispose(); run(); };
            timer.Start();
        }
    }

    /// Fenster mit durchsichtigem Rand (Layered Window). Durchsichtige Stellen lassen Klicks durch.
    sealed class PrinterWindow : Form
    {
        const float Wide = 420, High = 640, MouthHeight = 38, MouthWidth = 332;
        enum Phase { Opening, Feeding, Hanging, Falling, Closing }

        public event Action<string> Clicked;
        readonly Timer timer = new Timer { Interval = 15 };
        readonly Stopwatch clock = new Stopwatch();
        Receipt receipt;
        Bitmap paper, canvas, shadow;
        Feed feed;
        Phase phase;
        Func<bool> more;
        Action done;
        float scale = 1, pulled;
        double hangUntil;
        bool held, quiet, opened, byHand;
        Point? grab;

        public PrinterWindow()
        {
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            TopMost = true;
            Text = "Bon";
            timer.Tick += (_, __) => Step();
        }

        protected override bool ShowWithoutActivation => true;
        protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x80000 | 0x8 | 0x80 | 0x08000000; return p; } } // LAYERED, TOPMOST, TOOLWINDOW, NOACTIVATE

        public void Print(Receipt next, Func<bool> hasMore, Action whenDone)
        {
            receipt = next; more = hasMore; done = whenDone;
            var screen = Screen.PrimaryScreen;
            scale = Native.ScaleOf(screen);
            var size = new Size((int)(Wide * scale), (int)(High * scale));
            Bounds = new Rectangle(screen.Bounds.X + (screen.Bounds.Width - size.Width) / 2, screen.Bounds.Y, size.Width, size.Height);
            if (canvas == null || canvas.Size != size) { canvas?.Dispose(); canvas = new Bitmap(size.Width, size.Height, PixelFormat.Format32bppPArgb); }
            paper?.Dispose();
            paper = Paper.Draw(receipt, scale);
            shadow?.Dispose();
            shadow = Shade(paper.Width, paper.Height, (int)(14 * scale));
            feed = new Feed(paper.Height / scale);
            quiet = !SystemInformation.UIEffectsEnabled || Native.ReducedMotion();
            held = false; grab = null; pulled = 0; byHand = false;
            if (Options.Sound) Sounds.Printing(opened ? "" : receipt.Kind, feed, opened ? 0.05 : 0.42);
            phase = opened ? Phase.Feeding : Phase.Opening;
            clock.Restart();
            if (!Visible) Show();
            Native.KeepOnTop(Handle);
            Step();
            timer.Interval = 15;
            timer.Start();
        }

        double Now => clock.Elapsed.TotalSeconds;
        void Go(Phase next) { phase = next; clock.Restart(); }

        void Step()
        {
            if (phase == Phase.Opening && Now > 0.42) { opened = true; Go(Phase.Feeding); }
            if (phase == Phase.Feeding && (quiet || Now > feed.Duration)) { Go(Phase.Hanging); hangUntil = more() ? 2.2 : 6; }
            if (phase == Phase.Hanging)
            {
                if (held || grab != null) hangUntil = Math.Max(hangUntil, Now + 1.4);
                // Ausgependelt: nur noch selten nachsehen, das spart Strom
                if (Now > 2.7 && grab == null) timer.Interval = 60;
                if (Now > hangUntil) Tear();
            }
            if (phase == Phase.Falling && Now > (more() ? 0.4 : 0.95)) { if (more()) { End(); return; } Go(Phase.Closing); }
            if (phase == Phase.Closing && Now > 0.3) { opened = false; Hide(); End(); return; }
            if (phase != Phase.Hanging || Now < 2.8 || grab != null) Paint();
        }

        void End() { timer.Stop(); done(); }

        void Tear()
        {
            timer.Interval = 15;
            grab = null; held = false;
            Cursor = Cursors.Default;
            if (Options.Sound) Sounds.Tearing();
            Go(Phase.Falling);
        }

        // ---------------------------------------------------------------- Zeichnen
        static double Ease(double x) => 1 - Math.Pow(1 - Math.Max(0, Math.Min(1, x)), 3);
        /// Feder: schiesst leicht ueber und beruhigt sich
        static double Spring(double t) => 1 - Math.Exp(-9.5 * t) * Math.Cos(12 * t);

        new void Paint()
        {
            using (var g = Graphics.FromImage(canvas))
            {
                g.Clear(Color.Transparent);
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.TextRenderingHint = TextRenderingHint.AntiAlias;
                var open = phase == Phase.Opening ? (quiet ? 1 : Spring(Now / 0.5)) : phase == Phase.Closing ? 1 - Ease(Now / 0.28) : 1;
                float mid = canvas.Width / 2f, slit = MouthHeight * scale;
                if (phase == Phase.Feeding || phase == Phase.Hanging || phase == Phase.Falling) DrawPaper(g, mid, slit);
                DrawMouth(g, mid, (float)open);
            }
            Native.Push(this, canvas, 255);
        }

        void DrawPaper(Graphics g, float mid, float slit)
        {
            var state = g.Save();
            float x = mid - paper.Width / 2f, y = slit - 3 * scale;
            var alpha = 1f;
            if (phase == Phase.Feeding) y += feed.At(Now) * scale - paper.Height;
            if (phase == Phase.Hanging)
            {
                y -= 34 * scale * (float)(1 - Math.Exp(-pulled / 60)) * -1;
                if (!quiet && Now < 2.6) Turn(g, mid, slit, 0.7 * Math.Exp(-Now * 1.6) * Math.Cos(Now * 5.5));
            }
            if (phase == Phase.Falling)
            {
                var t = Now;
                if (quiet) alpha = (float)Math.Max(0, 1 - t / 0.25);
                else
                {
                    y += (float)((byHand ? 260 * t : 20 * t) + 1180 * t * t) * scale;
                    x += (float)(Math.Sin(t * 4.4) * (byHand ? 10 : 34)) * scale;
                    Turn(g, x + paper.Width / 2f, y, Math.Sin(t * 5) * 7);
                    alpha = (float)Math.Max(0, Math.Min(1, 2 - t / 0.475));
                }
            }
            // Aus dem Schlitz kommt nur, was darunter liegt
            if (phase != Phase.Falling || Now < 0.12) g.SetClip(new RectangleF(0, slit - 2, canvas.Width, canvas.Height), CombineMode.Intersect);
            Put(g, shadow, x - (shadow.Width - paper.Width) / 2f, y - (shadow.Height - paper.Height) / 2f + 7 * scale, alpha);
            Put(g, paper, x, y, alpha);
            g.Restore(state);
            if (phase == Phase.Falling) return;
            // Schatten des Schlitzes auf dem Papier
            var area = new RectangleF(mid - paper.Width / 2f, slit - 2, paper.Width, Math.Min(36 * scale, Math.Max(1, (phase == Phase.Feeding ? feed.At(Now) : 999) * scale)));
            using (var shade = new LinearGradientBrush(new RectangleF(area.X, area.Y - 1, area.Width, 38 * scale), Color.FromArgb(120, 0, 0, 0), Color.Transparent, 90f)) g.FillRectangle(shade, area);
        }

        static void Turn(Graphics g, float x, float y, double degrees) { g.TranslateTransform(x, y); g.RotateTransform((float)degrees); g.TranslateTransform(-x, -y); }

        static void Put(Graphics g, Bitmap image, float x, float y, float alpha)
        {
            var target = new Rectangle((int)Math.Round(x), (int)Math.Round(y), image.Width, image.Height);
            if (alpha >= 1) { g.DrawImage(image, target, 0, 0, image.Width, image.Height, GraphicsUnit.Pixel); return; }
            using (var a = new ImageAttributes())
            {
                a.SetColorMatrix(new ColorMatrix { Matrix33 = alpha });
                g.DrawImage(image, target, 0, 0, image.Width, image.Height, GraphicsUnit.Pixel, a);
            }
        }

        void DrawMouth(Graphics g, float mid, float open)
        {
            float w = (MouthWidth * (0.55f + 0.45f * open)) * scale, h = MouthHeight * open * scale;
            if (h < 1) return;
            var box = new RectangleF(mid - w / 2, -24 * scale, w, h + 24 * scale);
            using (var path = Shapes.Round(box, 18 * scale)) using (var fill = new SolidBrush(Color.FromArgb(255, 9, 5, 18))) g.FillPath(fill, path);
            if (open < 0.6f) return;
            var see = (int)(255 * Math.Min(1, (open - 0.6f) / 0.4f));
            // Leuchtender Schlitz
            var line = new RectangleF(mid - (Paper.Width + 14) / 2 * scale, h - 5 * scale, (Paper.Width + 14) * scale, 3 * scale);
            using (var glow = new LinearGradientBrush(line, Color.FromArgb(see, Palette.Violet), Color.FromArgb(see, Palette.Pink), 0f)) using (var path = Shapes.Round(line, 1.5f * scale)) g.FillPath(glow, path);
            var state = g.Save();
            g.TranslateTransform(mid - w / 2 + 18 * scale, h / 2 - 11 * scale);
            g.ScaleTransform(scale * 1.05f, scale * 1.05f);
            using (var icon = Skyline.TrayIcon(receipt.Today, 32)) using (var image = icon.ToBitmap()) g.DrawImage(image, new RectangleF(0, 0, 16, 16));
            g.Restore(state);
            using (var font = Paper.Face(13 * scale, bold: true)) using (var text = new SolidBrush(Color.FromArgb(see, Palette.Text))) using (var good = new SolidBrush(Color.FromArgb(see, Palette.Good)))
            using (var center = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center, Trimming = StringTrimming.EllipsisCharacter, FormatFlags = StringFormatFlags.NoWrap }) using (var right = new StringFormat(center) { Alignment = StringAlignment.Far })
            {
                g.DrawString(receipt.Title, font, text, new RectangleF(mid - 84 * scale, 0, 168 * scale, h - 6 * scale), center);
                g.DrawString(receipt.Short, font, good, new RectangleF(mid + w / 2 - 92 * scale, 0, 78 * scale, h - 6 * scale), right);
            }
        }

        /// Weicher Schatten: klein zeichnen und gross ziehen
        static Bitmap Shade(int width, int height, int blur)
        {
            const int f = 8;
            int w = (width + 4 * blur) / f, h = (height + 4 * blur) / f;
            using (var small = new Bitmap(w, h, PixelFormat.Format32bppPArgb))
            {
                using (var g = Graphics.FromImage(small))
                {
                    var steps = Math.Max(2, 2 * blur / f);
                    g.SmoothingMode = SmoothingMode.AntiAlias;
                    for (var i = 0; i < steps; i++) using (var b = new SolidBrush(Color.FromArgb(Math.Max(1, 62 / steps), 10, 4, 24))) using (var p = Shapes.Round(new RectangleF(i, i, w - 2 * i, h - 2 * i), steps)) g.FillPath(b, p);
                }
                var big = new Bitmap(width + 4 * blur, height + 4 * blur, PixelFormat.Format32bppPArgb);
                using (var g = Graphics.FromImage(big)) { g.InterpolationMode = InterpolationMode.HighQualityBilinear; g.DrawImage(small, new Rectangle(0, 0, big.Width, big.Height)); }
                return big;
            }
        }

        // ---------------------------------------------------------------- Maus
        protected override void OnMouseMove(MouseEventArgs e)
        {
            if (phase != Phase.Hanging) return;
            held = true;
            Cursor = Cursors.Hand;
            if (grab == null) return;
            pulled = Math.Max(0, (e.Y - grab.Value.Y) / scale);
            if (pulled > 62) { byHand = true; Tear(); }
        }
        protected override void OnMouseLeave(EventArgs e) { held = false; }
        protected override void OnMouseDown(MouseEventArgs e) { if (phase == Phase.Hanging && e.Button == MouseButtons.Left) { grab = e.Location; pulled = 0; timer.Interval = 15; } }
        protected override void OnMouseUp(MouseEventArgs e)
        {
            if (phase != Phase.Hanging || grab == null) return;
            grab = null;
            if (pulled >= 5) { pulled = 0; clock.Restart(); return; } // losgelassen: schnellt zurueck und pendelt
            Clicked?.Invoke(receipt.Path);
            Tear();
        }
    }

    static class Native
    {
        [StructLayout(LayoutKind.Sequential)] struct Pair { public int X, Y; public Pair(int x, int y) { X = x; Y = y; } }
        [StructLayout(LayoutKind.Sequential, Pack = 1)] struct Blend { public byte Op, Flags, Alpha, Format; }
        [DllImport("user32.dll", SetLastError = true)] static extern bool UpdateLayeredWindow(IntPtr window, IntPtr screen, ref Pair at, ref Pair size, IntPtr source, ref Pair from, int key, ref Blend blend, int flags);
        [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr window);
        [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr window, IntPtr dc);
        [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
        [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
        [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc, IntPtr what);
        [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr what);
        [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int w, int h, uint flags);
        [DllImport("user32.dll")] static extern bool SystemParametersInfo(uint what, uint a, ref int value, uint flags);
        [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int state);
        [DllImport("shcore.dll")] static extern int GetDpiForMonitor(IntPtr monitor, int kind, out uint x, out uint y);
        [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(Pair point, uint flags);
        [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr window, int what, ref int value, int size);
        [DllImport("kernel32.dll")] static extern uint SetThreadExecutionState(uint flags);
        [DllImport("user32.dll", SetLastError = true)] public static extern bool RegisterHotKey(IntPtr window, int id, uint modifiers, uint key);
        [DllImport("user32.dll")] public static extern bool UnregisterHotKey(IntPtr window, int id);

        /// Bild mit Durchsichtigkeit auf den Bildschirm bringen
        public static void Push(Form form, Bitmap image, byte alpha)
        {
            var screen = GetDC(IntPtr.Zero);
            var memory = CreateCompatibleDC(screen);
            var handle = image.GetHbitmap(Color.FromArgb(0));
            var old = SelectObject(memory, handle);
            try
            {
                Pair at = new Pair(form.Left, form.Top), size = new Pair(image.Width, image.Height), from = new Pair(0, 0);
                var blend = new Blend { Op = 0, Flags = 0, Alpha = alpha, Format = 1 };
                UpdateLayeredWindow(form.Handle, screen, ref at, ref size, memory, ref from, 0, ref blend, 2);
            }
            finally { SelectObject(memory, old); DeleteObject(handle); DeleteDC(memory); ReleaseDC(IntPtr.Zero, screen); }
        }

        public static void KeepOnTop(IntPtr window) => SetWindowPos(window, new IntPtr(-1), 0, 0, 0, 0, 0x1 | 0x2 | 0x10);
        public static bool ReducedMotion() { var on = 1; SystemParametersInfo(0x1042, 0, ref on, 0); return on == 0; }
        /// Vollbildspiel oder Praesentation im Vordergrund
        public static bool IsPresenting() => SHQueryUserNotificationState(out var state) == 0 && (state == 3 || state == 4);

        public static float ScaleOf(Screen screen)
        {
            try { return GetDpiForMonitor(MonitorFromPoint(new Pair(screen.Bounds.X + 1, screen.Bounds.Y + 1), 2), 0, out var x, out _) == 0 ? x / 96f : 1; }
            catch (DllNotFoundException) { return 1; }
        }

        /// Titelleiste in der Farbe der Seitenleiste (Windows 11), dunkel auf Windows 10
        public static void DarkTitle(IntPtr window, Color bar, Color text)
        {
            int dark = 1, back = ColorTranslator.ToWin32(bar), front = ColorTranslator.ToWin32(text);
            DwmSetWindowAttribute(window, 20, ref dark, 4);
            DwmSetWindowAttribute(window, 35, ref back, 4);
            DwmSetWindowAttribute(window, 36, ref front, 4);
        }

        /// Computer wach halten, solange Kunden buchen koennen; waehrend der Vorfuehrung auch den Bildschirm
        public static void StayAwake(bool system, bool display) => SetThreadExecutionState(0x80000000u | (system ? 1u : 0) | (display ? 2u : 0));
    }
}
