// Die Skyline: Jedes Fenster steht fuer einen Termin von heute. Zeichen im Infobereich und Bild beim Start.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Linq;
using System.Runtime.InteropServices;

namespace Cockpit
{
    /// Zufall, der bei gleichem Startwert immer dasselbe liefert
    sealed class Dice
    {
        ulong state;
        public Dice(ulong seed) { state = seed; }
        public double Next()
        {
            unchecked
            {
                state += 0x9E3779B97F4A7C15UL;
                var z = state;
                z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9UL;
                z = (z ^ (z >> 27)) * 0x94D049BB133111EBUL;
                return ((z ^ (z >> 31)) >> 11) / (double)(1UL << 53);
            }
        }
        public double Next(double from, double to) => from + Next() * (to - from);
        public int Whole(int from, int to) => from + (int)(Next() * (to - from + 1));
    }

    sealed class Skyline
    {
        sealed class Pane { public RectangleF Frame; public int Rank; }
        sealed class House { public RectangleF Frame; public List<Pane> Panes = new List<Pane>(); public bool Near; }
        readonly List<House> houses;

        Skyline(List<House> houses, ulong seed)
        {
            this.houses = houses;
            // Verstreut angehen lassen, nicht von links nach rechts
            var dice = new Dice(seed);
            var rank = 0;
            foreach (var pane in houses.SelectMany(h => h.Panes).Select(p => (dice.Next(), p)).OrderBy(p => p.Item1).ToList()) pane.p.Rank = rank++;
        }

        public int Windows => houses.Sum(h => h.Panes.Count);

        /// Zeichen fuer den Infobereich, auf 16 × 16 gedacht
        static readonly Skyline icon = Small();
        static Skyline Small()
        {
            var houses = new List<House>();
            foreach (var (x, columns, rows, height) in new[] { (0f, 1, 3, 9f), (4.5f, 2, 5, 15f), (11.5f, 1, 4, 11.5f) })
            {
                var house = new House { Near = true, Frame = new RectangleF(x, 16 - height, columns * 2.5f + 1.5f, height) };
                for (var row = 0; row < rows; row++) for (var c = 0; c < columns; c++) house.Panes.Add(new Pane { Frame = new RectangleF(x + 1 + c * 2.5f, 16 - height + 1.5f + row * 2.75f, 1.5f, 1.75f) });
                houses.Add(house);
            }
            return new Skyline(houses, 7);
        }

        /// Breites Stadtbild am unteren Rand: hinten blasse Haeuser, vorne Haeuser mit Fenstern
        public static Skyline City(float width, float height, float unit, ulong seed = 4600)
        {
            var dice = new Dice(seed);
            var houses = new List<House>();
            foreach (var near in new[] { false, true })
            {
                var x = near ? -unit : -unit * 2.4f;
                while (x < width)
                {
                    int columns = dice.Whole(2, 4), rows = near ? dice.Whole(2, 7) : dice.Whole(5, 10);
                    float w = (columns * 1.7f + 0.7f) * unit, h = Math.Min(height, (rows * 1.9f + 1.1f) * unit);
                    var house = new House { Near = near, Frame = new RectangleF(x, height - h, w, h + 1) };
                    if (near)
                    {
                        for (var row = 0; row < rows; row++) for (var c = 0; c < columns; c++)
                        {
                            var y = height - h + (row * 1.9f + 0.8f) * unit;
                            if (y + unit < height - unit * 0.4f) house.Panes.Add(new Pane { Frame = new RectangleF(x + (0.7f + c * 1.7f) * unit, y, unit, unit * 1.1f) });
                        }
                    }
                    houses.Add(house);
                    x += w + (near ? unit * (float)dice.Next(0.3, 1.2) : 0);
                }
            }
            return new Skyline(houses, seed);
        }

        /// lit: wie viele Fenster leuchten. 4.5 = vier ganz, das fuenfte zur Haelfte.
        public void Draw(Graphics g, double lit, Color front, Color back, Color dark, Color light)
        {
            using (var brush = new SolidBrush(back)) foreach (var h in houses.Where(h => !h.Near)) if (back.A > 0) g.FillRectangle(brush, h.Frame);
            using (var wall = new SolidBrush(front)) using (var off = new SolidBrush(dark))
            {
                foreach (var h in houses.Where(h => h.Near))
                {
                    g.FillRectangle(wall, h.Frame);
                    foreach (var p in h.Panes)
                    {
                        g.FillRectangle(off, p.Frame);
                        var strength = Math.Min(1, lit - p.Rank);
                        if (strength > 0) using (var on = new SolidBrush(Color.FromArgb((int)(255 * strength), light))) g.FillRectangle(on, p.Frame);
                    }
                }
            }
        }

        [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr icon);

        /// Zeichen im Infobereich. Bei vielen Terminen leuchten alle Fenster.
        public static Icon TrayIcon(double lit, int size)
        {
            using (var image = new Bitmap(size, size))
            {
                using (var g = Graphics.FromImage(image))
                {
                    g.SmoothingMode = SmoothingMode.AntiAlias;
                    g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                    g.ScaleTransform(size / 16f, size / 16f);
                    icon.Draw(g, lit, Palette.Hex(0xA78BFA), Color.Transparent, Palette.Hex(0x3B2566), Palette.Gold);
                }
                var handle = image.GetHicon();
                try { using (var raw = Icon.FromHandle(handle)) return (Icon)raw.Clone(); }
                finally { DestroyIcon(handle); }
            }
        }
    }
}
