// Fenster: Hauptfenster mit Startbild und Sperre, weitere Seiten, Buehne auf dem zweiten Bildschirm.
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.Linq;
using System.Threading.Tasks;
using System.Windows.Forms;
using static Cockpit.Texts;

namespace Cockpit
{
    sealed class MainWindow : Form
    {
        public readonly Page Page;
        readonly Cover cover;
        readonly App app;
        FormWindowState before = FormWindowState.Normal;
        bool full;

        public MainWindow(App app)
        {
            this.app = app;
            Page = new Page(app, Role.Main);
            Text = "Agentur-Cockpit";
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            BackColor = Palette.Night;
            AutoScaleMode = AutoScaleMode.Dpi;
            MinimumSize = new Size(420, 520);
            StartPosition = FormStartPosition.Manual;
            var area = Screen.PrimaryScreen.WorkingArea;
            var size = new Size(Math.Min(1380, area.Width - 60), Math.Min(900, area.Height - 40));
            Bounds = Remembered() ?? new Rectangle(area.X + (area.Width - size.Width) / 2, area.Y + (area.Height - size.Height) / 2, size.Width, size.Height);
            if (Options.Read("maximiert", "0") == "1") WindowState = FormWindowState.Maximized;
            cover = new Cover(app) { Dock = DockStyle.Fill };
            Controls.Add(cover);
            Controls.Add(Page.View);
            cover.BringToFront();
        }

        protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); Native.DarkTitle(Handle, Palette.Side, Palette.Text); }

        public void Bring()
        {
            if (!Visible) Show();
            if (WindowState == FormWindowState.Minimized) WindowState = before;
            Activate();
            BringToFront();
            if (!cover.Visible) Page.View.Focus();
        }

        public bool IsCovered => cover.Visible;
        /// Start, Sperre oder Fehler vor die Seite legen. Waehrend der Sperre ist die Seite wirklich weg.
        public void SetCover(bool on)
        {
            cover.Visible = on;
            Page.View.Visible = !on || !app.State.Locked;
            if (on) { cover.BringToFront(); cover.Restart(); cover.Focus(); } else Page.View.Focus();
        }

        /// Vollbild fuer die Vorfuehrung auf nur einem Bildschirm
        public void SetFull(bool on)
        {
            if (on == full) return;
            full = on;
            if (on) { before = WindowState; WindowState = FormWindowState.Normal; FormBorderStyle = FormBorderStyle.None; WindowState = FormWindowState.Maximized; }
            else { FormBorderStyle = FormBorderStyle.Sizable; WindowState = before; }
        }

        /// Lage fuer den naechsten Start merken
        public void Remember()
        {
            if (full || !Visible) return;
            Options.Write("maximiert", WindowState == FormWindowState.Maximized ? "1" : "0");
            var r = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
            Options.Write("fenster", $"{r.X},{r.Y},{r.Width},{r.Height}");
        }

        /// Fenster zu heisst: weiter in der Taskleiste. Beendet wird ueber das Menue dort.
        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            Remember();
            if (e.CloseReason == CloseReason.UserClosing && !app.Quitting) { e.Cancel = true; Hide(); app.HiddenOnce(); }
            base.OnFormClosing(e);
        }
        protected override void OnResize(EventArgs e) { if (WindowState != FormWindowState.Minimized && !full) before = WindowState; base.OnResize(e); }

        static Rectangle? Remembered()
        {
            var n = Options.Read("fenster", "").Split(',').Select(s => int.TryParse(s, out var v) ? v : -99999).ToArray();
            if (n.Length != 4 || n.Contains(-99999) || n[2] < 400 || n[3] < 400) return null;
            var r = new Rectangle(n[0], n[1], n[2], n[3]);
            // Bildschirm inzwischen abgesteckt?
            return Screen.AllScreens.Any(s => s.WorkingArea.IntersectsWith(Rectangle.Inflate(r, -80, -80))) ? r : (Rectangle?)null;
        }
    }

    /// Startbild mit angehenden Lichtern, Sperre und Fehler beim Start
    sealed class Cover : Control
    {
        readonly App app;
        readonly Timer timer = new Timer { Interval = 60 };
        DateTime started = DateTime.Now;
        Skyline city;
        Size citySize;
        RectangleF main, second;
        bool overMain, overSecond;

        public Cover(App app)
        {
            this.app = app;
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw | ControlStyles.Selectable, true);
            TabStop = true;
            timer.Tick += (_, __) => { Invalidate(); if ((DateTime.Now - started).TotalSeconds > 4) timer.Stop(); };
        }
        public void Restart() { started = DateTime.Now; timer.Start(); Invalidate(); }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            var k = DeviceDpi / 96f;
            if (Width < 2 || Height < 2) return;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
            using (var sky = new LinearGradientBrush(new Rectangle(0, -1, Width, Height + 2), Color.Black, Color.Black, 90f))
            {
                sky.InterpolationColors = new ColorBlend { Colors = new[] { Palette.Hex(0x120A26), Palette.Hex(0x3A1B66), Palette.Hex(0x7A3474) }, Positions = new[] { 0f, 0.55f, 1f } };
                g.FillRectangle(sky, ClientRectangle);
            }
            var part = new Size(Width, (int)(Height * 0.38));
            if (city == null || citySize != part) { city = Skyline.City(part.Width, part.Height, 13 * k); citySize = part; }
            var wanted = app.Problem != null ? 0 : app.State.Locked ? 14 : 90;
            var state = g.Save();
            g.TranslateTransform(0, Height - part.Height);
            city.Draw(g, Math.Min(wanted, (DateTime.Now - started).TotalSeconds * 34), Palette.Hex(0x180D33), Palette.Hex(0x4A2167), Palette.Hex(0x2C1A52), Palette.Gold);
            g.Restore(state);

            float mid = Width / 2f, y = Height * 0.24f;
            Drawing.Mark(g, new RectangleF(mid - 36 * k, y, 72 * k, 72 * k));
            y += 94 * k;
            var title = app.Problem != null ? T("Das Cockpit konnte nicht starten") : app.State.Agency;
            var text = app.Problem ?? (app.State.Locked ? T("Das Cockpit ist gesperrt.") : T("Das Cockpit startet …"));
            using (var center = new StringFormat { Alignment = StringAlignment.Center }) using (var big = Paper.Face(29 * k, bold: true)) using (var small = Paper.Face(15 * k)) using (var bright = new SolidBrush(Palette.Text)) using (var quiet = new SolidBrush(Palette.Quiet))
            {
                g.DrawString(title, big, bright, new RectangleF(20 * k, y, Width - 40 * k, 44 * k), center);
                var width = Math.Min(480 * k, Width - 40 * k);
                var box = new RectangleF(mid - width / 2, y + 46 * k, width, 150 * k);
                var height = g.MeasureString(text, small, box.Size, center).Height;
                g.DrawString(text, small, quiet, box, center);
                y += 46 * k + height + 22 * k;
            }
            main = second = RectangleF.Empty;
            if (app.Problem != null)
            {
                main = new RectangleF(mid - 176 * k, y, 180 * k, 40 * k);
                second = new RectangleF(mid + 14 * k, y, 162 * k, 40 * k);
                Pill(g, main, T("Erneut versuchen"), true, overMain, k);
                Pill(g, second, T("Protokoll zeigen"), false, overSecond, k);
            }
            else if (app.State.Locked) { main = new RectangleF(mid - 80 * k, y, 160 * k, 40 * k); Pill(g, main, T("Entsperren"), true, overMain, k); }
        }

        static void Pill(Graphics g, RectangleF r, string text, bool strong, bool over, float k)
        {
            using (var path = Shapes.Round(r, r.Height / 2)) using (var fill = new SolidBrush(strong ? over ? Color.White : Palette.Paper : Color.FromArgb(over ? 70 : 40, 214, 196, 255))) g.FillPath(fill, path);
            using (var font = Paper.Face(14 * k, bold: true)) using (var ink = new SolidBrush(strong ? Palette.Ink : Palette.Text)) using (var center = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center }) g.DrawString(text, font, ink, r, center);
        }

        void Main() { if (app.Problem != null) app.StartServer(); else if (app.State.Locked) app.Open(null); }
        protected override void OnMouseMove(MouseEventArgs e)
        {
            bool a = main.Contains(e.Location), b = second.Contains(e.Location);
            Cursor = a || b ? Cursors.Hand : Cursors.Default;
            if (a != overMain || b != overSecond) { overMain = a; overSecond = b; Invalidate(); }
        }
        protected override void OnMouseClick(MouseEventArgs e) { Focus(); if (main.Contains(e.Location)) Main(); else if (second.Contains(e.Location)) app.ShowLog(); }
        protected override void OnKeyDown(KeyEventArgs e) { if (e.KeyCode == Keys.Enter || e.KeyCode == Keys.Space) Main(); }
    }

    /// Weitere Fenster: Buchungsseite eines Betriebs, Rechnung, Bericht
    sealed class SideWindow : Form
    {
        public readonly Page Page;
        public SideWindow(App app, Size size)
        {
            Page = new Page(app, Role.Side);
            Text = "Agentur-Cockpit";
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            AutoScaleMode = AutoScaleMode.Dpi;
            StartPosition = FormStartPosition.CenterScreen;
            var k = DeviceDpi / 96f;
            ClientSize = new Size((int)(Math.Max(360, size.Width) * k), (int)(Math.Max(420, size.Height) * k));
            Controls.Add(Page.View);
        }
        protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); Native.DarkTitle(Handle, Palette.Side, Palette.Text); }
        public async Task Prepare()
        {
            await Page.Prepare();
            Page.View.CoreWebView2.DocumentTitleChanged += (_, __) => Text = Page.View.CoreWebView2.DocumentTitle;
        }
    }

    /// Vorfuehrung randlos auf dem zweiten Bildschirm, die Stichworte stehen im Hauptfenster
    sealed class StageWindow : Form
    {
        public readonly Page Page;
        public StageWindow(App app, Screen screen, Action<string> end)
        {
            Page = new Page(app, Role.Stage);
            Page.MayOpen = url =>
            {
                // Beenden fuehrt auf die Seite „Bereit“: Die gehoert zurueck ins Hauptfenster
                if (!url.AbsolutePath.EndsWith("/bereit", StringComparison.Ordinal)) return true;
                BeginInvoke((Action)(() => end(url.AbsolutePath)));
                return false;
            };
            Text = "Vorführung";
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.Manual;
            BackColor = Palette.Night;
            ShowInTaskbar = false;
            TopMost = true;
            Bounds = screen.Bounds;
            Controls.Add(Page.View);
        }
        protected override bool ShowWithoutActivation => true;
        public static Screen Other(Form main) => Screen.AllScreens.FirstOrDefault(s => !s.Equals(Screen.FromControl(main)));
    }
}
