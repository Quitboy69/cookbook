// Ein Bon: was darauf steht und wie er aussieht. Dieselbe Gestaltung wie im Mac-Programm.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Linq;
using static Cockpit.Texts;

namespace Cockpit
{
    sealed class Receipt
    {
        public string Agency, Title, Big = "", AmountLabel = "", Stamp = "", Path = "/admin", Kind = "buchung";
        public List<string> Lines = new List<string>();
        public int Cents, Today;
        public Color Color = Palette.Violet;
        public DateTime Time = DateTime.Now;

        public Receipt(string agency, string title) { Agency = agency; Title = title; }

        public static Receipt From(Message m, State state)
        {
            var r = new Receipt(state.Agency, m.Text("titel")) { Kind = m.Text("art"), Path = m.Text("pfad") == "" ? "/admin" : m.Text("pfad") };
            if (state.Discreet || state.Locked) { r.Lines.Add(T("Einzelheiten im Cockpit")); return r; }
            r.Color = Palette.Brand(m.Text("farbe"));
            r.Big = m.Text("wann");
            r.Lines = new[] { m.Text("was"), m.Text("betrieb") }.Where(s => s != "").ToList();
            r.Cents = m.Number("betrag");
            r.Today = state.Today;
            r.AmountLabel = r.Kind == "zahlung" ? T("Eingegangen") : r.Kind == "gerettet" ? T("Gerettet") : T("Umsatz");
            if (r.Kind == "gerettet") r.Stamp = T("Gerettet");
            return r;
        }

        /// Kurz neben dem Schlitz: „+39 €“
        public string Short => Cents > 0 ? "+" + Euro(Cents) : "";
    }

    static class Paper
    {
        public const float Width = 252, Tooth = 5;
        const float Margin = 20, Inner = Width - 2 * Margin;

        public static Font Face(float size, bool bold = false, bool heavy = false)
        {
            foreach (var name in heavy ? new[] { "Segoe UI Black", "Segoe UI" } : bold ? new[] { "Segoe UI Semibold", "Segoe UI" } : new[] { "Segoe UI" })
            {
                var font = new Font(name, size, name == "Segoe UI" && (bold || heavy) ? FontStyle.Bold : FontStyle.Regular, GraphicsUnit.Pixel);
                if (font.Name == name) return font;
                font.Dispose();
            }
            return new Font(FontFamily.GenericSansSerif, size, bold || heavy ? FontStyle.Bold : FontStyle.Regular, GraphicsUnit.Pixel);
        }

        static StringFormat Wrap() => new StringFormat(StringFormat.GenericTypographic) { Trimming = StringTrimming.EllipsisWord };

        public static Bitmap Draw(Receipt r, float scale)
        {
            var parts = new List<(float Height, Action<Graphics, float> Draw)>();
            using (var probe = new Bitmap(1, 1)) using (var measure = Graphics.FromImage(probe)) using (var wrap = Wrap())
            {
                measure.TextRenderingHint = TextRenderingHint.AntiAlias;
                SizeF Size(string s, Font f, float width = 1000) => measure.MeasureString(s, f, new SizeF(width, 1000), wrap);
                void Space(float h) => parts.Add((h, (_, __) => { }));
                void Dashes() => parts.Add((1.5f, (g, y) => { using (var pen = new Pen(Color.FromArgb(77, Palette.Ink), 1.5f) { DashPattern = new[] { 2.7f, 2.3f } }) g.DrawLine(pen, Margin, y + 0.75f, Width - Margin, y + 0.75f); }));
                void Text(string s, Font f, Color color, int lines = 1)
                {
                    var height = Math.Min((float)Math.Ceiling(Size(s, f, Inner).Height), (float)Math.Ceiling(f.GetHeight(measure)) * lines);
                    parts.Add((height, (g, y) => { using (var b = new SolidBrush(color)) using (var w = Wrap()) g.DrawString(s, f, b, new RectangleF(Margin, y, Inner, height + 1), w); }));
                }
                void Pair(string left, Font lf, string right, Font rf, Color color)
                {
                    SizeF a = Size(left, lf), b = Size(right, rf);
                    var height = (float)Math.Ceiling(Math.Max(a.Height, b.Height));
                    parts.Add((height, (g, y) =>
                    {
                        using (var quiet = new SolidBrush(Palette.InkQuiet)) using (var ink = new SolidBrush(color)) using (var w = Wrap())
                        {
                            w.FormatFlags |= StringFormatFlags.NoWrap;
                            g.DrawString(left, lf, quiet, new RectangleF(Margin, y + height - a.Height - (rf.Size - lf.Size) * 0.12f, Inner - b.Width - 8, a.Height + 1), w);
                            g.DrawString(right, rf, ink, new PointF(Width - Margin - b.Width, y), w);
                        }
                    }));
                }

                Space(Tooth + 13);
                Pair(r.Agency, Face(11.5f), r.Time.ToString("HH:mm"), Face(11.5f), Palette.InkQuiet);
                Space(8); Text(r.Title, Face(18, bold: true), Palette.Ink); Space(8); Dashes(); Space(10);
                if (r.Big != "")
                {
                    // So gross wie moeglich, aber in einer Zeile
                    var size = 28f;
                    while (size > 16 && Size(r.Big, Face(size, heavy: true)).Width > Inner - 4) size--;
                    var font = Face(size, heavy: true);
                    var height = (float)Math.Ceiling(Size(r.Big, font).Height) + 10;
                    parts.Add((height, (g, y) =>
                    {
                        using (var box = Shapes.Round(new RectangleF(Margin - 9, y, Inner + 18, height), 11)) using (var fill = new SolidBrush(Palette.Mix(r.Color, Palette.Paper, 0.24))) g.FillPath(fill, box);
                        using (var ink = new SolidBrush(Palette.Ink)) using (var w = Wrap()) g.DrawString(r.Big, font, ink, new PointF(Margin + 1, y + 5), w);
                    }));
                    Space(10);
                }
                var before = parts.Sum(p => p.Height);
                for (var i = 0; i < r.Lines.Count; i++)
                {
                    if (i > 0) Space(2);
                    Text(r.Lines[i], i == 0 ? Face(15, bold: true) : Face(13), i == 0 ? Palette.Ink : Palette.InkQuiet, 2);
                }
                var after = parts.Sum(p => p.Height);
                if (r.Cents > 0) { Space(11); Dashes(); Space(8); Pair(r.AmountLabel, Face(13), Euro(r.Cents), Face(24, bold: true), Palette.Ink); }
                if (r.Today > 0)
                {
                    Space(10); Dashes(); Space(9);
                    Pair(T("Termine heute"), Face(12), r.Today.ToString(), Face(12, bold: true), Palette.Ink);
                    Space(6);
                    int perRow = (int)((Inner + 3) / 10.1f), shown = Math.Min(r.Today, perRow * 3), rows = (shown + perRow - 1) / perRow;
                    parts.Add((rows * 11 - 3, (g, y) =>
                    {
                        // Das juengste Fenster leuchtet in der Farbe des Betriebs
                        for (var i = 0; i < shown; i++) using (var b = new SolidBrush(i == shown - 1 ? r.Color : Palette.Hex(0xF0B44A))) g.FillRectangle(b, Margin + i % perRow * 10.1f, y + i / perRow * 11, 7, 8);
                    }));
                }
                Space(15 + Tooth);

                var total = (float)Math.Ceiling(parts.Sum(p => p.Height));
                var image = new Bitmap((int)Math.Ceiling(Width * scale), (int)Math.Ceiling(total * scale), PixelFormat.Format32bppPArgb);
                using (var g = Graphics.FromImage(image))
                {
                    g.SmoothingMode = SmoothingMode.AntiAlias;
                    g.TextRenderingHint = TextRenderingHint.AntiAlias;
                    g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                    g.ScaleTransform(scale, scale);
                    using (var outline = Outline(total)) using (var fill = new LinearGradientBrush(new RectangleF(0, -1, Width, total + 2), Palette.Hex(0xFFFAF2), Palette.Hex(0xFBEDDA), 90f))
                    {
                        g.FillPath(fill, outline);
                        // Feine Querlinien, wie sie der Druckkopf hinterlaesst
                        g.SetClip(outline);
                        using (var line = new SolidBrush(Color.FromArgb(6, Palette.Ink))) for (float y = 0; y < total; y += 3) g.FillRectangle(line, 0, y, Width, 1);
                        g.ResetClip();
                    }
                    float top = 0;
                    foreach (var part in parts) { part.Draw(g, top); top += part.Height; }
                    if (r.Stamp != "") DrawStamp(g, r.Stamp, new PointF(Width - 62, (before + after) / 2 + 4));
                }
                return image;
            }
        }

        static void DrawStamp(Graphics g, string text, PointF center)
        {
            using (var font = Face(13, heavy: true)) using (var wrap = Wrap()) using (var pen = new Pen(Color.FromArgb(219, Palette.Stamp), 2.5f)) using (var ink = new SolidBrush(Color.FromArgb(219, Palette.Stamp)))
            {
                var word = text.ToUpper(Culture);
                var size = g.MeasureString(word, font, new SizeF(1000, 100), wrap);
                var state = g.Save();
                g.TranslateTransform(center.X, center.Y);
                g.RotateTransform(-9);
                using (var box = Shapes.Round(new RectangleF(-size.Width / 2 - 8, -size.Height / 2 - 3, size.Width + 16, size.Height + 6), 7)) g.DrawPath(pen, box);
                g.DrawString(word, font, ink, new PointF(-size.Width / 2, -size.Height / 2), wrap);
                g.Restore(state);
            }
        }

        /// Umriss mit Zacken oben und unten
        static GraphicsPath Outline(float height)
        {
            var count = (int)(Width / (Tooth * 2));
            var step = Width / count;
            var points = new List<PointF> { new PointF(0, Tooth) };
            for (var i = 0; i < count; i++) { points.Add(new PointF((i + 0.5f) * step, 0)); points.Add(new PointF((i + 1) * step, Tooth)); }
            for (var i = count - 1; i >= 0; i--) { points.Add(new PointF((i + 1) * step, height - Tooth)); points.Add(new PointF((i + 0.5f) * step, height)); }
            points.Add(new PointF(0, height - Tooth));
            var path = new GraphicsPath();
            path.AddPolygon(points.ToArray());
            return path;
        }
    }

    static class Shapes
    {
        public static GraphicsPath Round(RectangleF r, float radius)
        {
            var path = new GraphicsPath();
            var d = Math.Min(radius * 2, Math.Min(r.Width, r.Height));
            path.AddArc(r.X, r.Y, d, d, 180, 90);
            path.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            path.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
            path.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }
    }
}
