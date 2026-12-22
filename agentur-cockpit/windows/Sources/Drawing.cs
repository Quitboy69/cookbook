// Zeichnet beim Bauen die Bilder des Installationsprogramms: Agentur-Cockpit.exe --zeichnen <Ordner>
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;

namespace Cockpit
{
    static class Drawing
    {
        public static void Run(string folder)
        {
            Directory.CreateDirectory(folder);
            foreach (var k in new[] { 1f, 1.5f, 2f })
            {
                Save(new Size((int)(164 * k), (int)(314 * k)), Path.Combine(folder, $"seite-{(int)(k * 100)}.bmp"), (g, s) => Side(g, s, k));
                Save(new Size((int)(55 * k), (int)(55 * k)), Path.Combine(folder, $"klein-{(int)(k * 100)}.bmp"), (g, s) => { g.Clear(Color.White); Mark(g, new RectangleF(3 * k, 3 * k, 49 * k, 49 * k)); });
            }
        }

        static void Save(Size size, string file, System.Action<Graphics, Size> draw)
        {
            using (var image = new Bitmap(size.Width, size.Height, PixelFormat.Format24bppRgb))
            {
                using (var g = Graphics.FromImage(image)) { g.SmoothingMode = SmoothingMode.AntiAlias; g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit; draw(g, size); }
                image.Save(file, ImageFormat.Bmp);
            }
        }

        /// Nacht ueber der Stadt mit dem Zeichen der Marke
        static void Side(Graphics g, Size size, float k)
        {
            var all = new Rectangle(Point.Empty, size);
            using (var sky = new LinearGradientBrush(all, Palette.Hex(0x1A0D38), Palette.Hex(0xD1407F), 90f))
            {
                sky.InterpolationColors = new ColorBlend { Colors = new[] { Palette.Hex(0x1A0D38), Palette.Hex(0x5B2A9D), Palette.Hex(0xD1407F) }, Positions = new[] { 0f, 0.62f, 1f } };
                g.FillRectangle(sky, all);
            }
            var city = (int)(size.Height * 0.42);
            g.TranslateTransform(0, size.Height - city);
            Skyline.City(size.Width, city, 9 * k, 4604).Draw(g, 34, Palette.Hex(0x1C0F3A), Palette.Hex(0x3B1C6C), Palette.Hex(0x2C1A52), Palette.Gold);
            g.ResetTransform();
            Mark(g, new RectangleF(size.Width / 2f - 29 * k, 44 * k, 58 * k, 58 * k));
        }

        public static void Mark(Graphics g, RectangleF r)
        {
            using (var box = Shapes.Round(r, r.Width * 0.27f)) using (var fill = new LinearGradientBrush(r, Palette.Violet, Palette.Pink, 45f)) g.FillPath(fill, box);
            float x = r.X + r.Width / 2, y = r.Y + r.Height / 2, d = r.Width * 0.21f;
            using (var white = new SolidBrush(Color.White)) g.FillPolygon(white, new[] { new PointF(x, y - d), new PointF(x + d, y), new PointF(x, y + d), new PointF(x - d, y) });
        }
    }
}
