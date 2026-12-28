// Klaenge, im Programm berechnet statt als Datei mitgeliefert: Glockenton, Bondrucker, Abreissen.
using System;
using System.Collections.Generic;
using System.IO;
using System.Media;
using System.Text;

namespace Cockpit
{
    static class Sounds
    {
        const double Rate = 44100;
        static SoundPlayer playing;

        /// Glockenton beim Oeffnen, danach rattert der Drucker genau dann, wenn das Papier weiterrueckt.
        /// Beides in einem Klang, weil Windows sonst den ersten abschneidet.
        public static void Printing(string kind, Feed feed, double delay)
        {
            var bell = Chime(kind);
            var printer = new double[(int)((feed.Duration + 0.15) * Rate)];
            var dice = new Dice(58);
            foreach (var start in feed.Starts)
            {
                int first = (int)(start * Rate), length = (int)(Feed.Move * 1.15 * Rate);
                for (var i = 0; i < length && first + i < printer.Length; i++)
                {
                    var t = i / Rate;
                    var needle = Math.Sin(t * 2 * Math.PI * 96) > 0 ? 1.0 : 0.3;
                    var fade = Math.Min(1, i / 60.0) * Math.Min(1, (length - i) / 500.0);
                    printer[first + i] += (dice.Next(-1, 1) * needle * 0.8 + Math.Sin(t * 2 * Math.PI * 210) * 0.16) * fade;
                }
            }
            BandPass(printer, 2300, 0.8);
            var offset = (int)(delay * Rate);
            var all = new double[Math.Max(bell.Length, offset + printer.Length)];
            for (var i = 0; i < bell.Length; i++) all[i] += bell[i] * 0.22;
            for (var i = 0; i < printer.Length; i++) all[offset + i] += printer[i] * 0.30;
            Play(all);
        }

        /// Papier reisst: kurzes, raues Rauschen mit einzelnen Fasern
        public static void Tearing()
        {
            var dice = new Dice(11);
            var samples = new double[(int)(0.2 * Rate)];
            for (var i = 0; i < samples.Length; i++)
            {
                var x = i / (double)samples.Length;
                var shape = Math.Pow(Math.Sin(Math.PI * Math.Min(1, x * 1.25)), 0.7) * (1 - x * 0.6);
                if (double.IsNaN(shape)) shape = 0;
                samples[i] = dice.Next(-1, 1) * shape * (dice.Next() > 0.986 ? 2.4 : 1) * 0.7;
            }
            BandPass(samples, 3600, 0.6);
            for (var i = 0; i < samples.Length; i++) samples[i] *= 0.34;
            Play(samples);
        }

        /// Zwei bis vier helle Toene. Eine gerettete Luecke klingt festlicher als eine Buchung.
        static double[] Chime(string kind)
        {
            var steps = kind == "gerettet" ? new[] { 0, 4, 7, 12 } : kind == "zahlung" ? new[] { 0, 5, 9, 12 } : kind == "interessent" ? new[] { 0, 4, 9, 14 }
                : kind == "anfrage" ? new[] { 5, 9 } : kind == "storno" ? new[] { 3, -2 } : kind == "luecke" ? new[] { 3, 0 } : new[] { 0, 7 };
            var samples = new double[(int)((steps.Length * 0.11 + 0.9) * Rate)];
            for (var n = 0; n < steps.Length; n++)
            {
                var pitch = 523.25 * Math.Pow(2, steps[n] / 12.0);
                var first = (int)(n * 0.11 * Rate);
                for (var i = 0; first + i < samples.Length; i++)
                {
                    var t = i / Rate;
                    samples[first + i] += (Math.Sin(2 * Math.PI * pitch * t) + 0.3 * Math.Sin(2 * Math.PI * pitch * 2.003 * t) * Math.Exp(-t * 6)) * Math.Min(1, t / 0.012) * Math.Exp(-t * 5.2) * 0.4;
                }
            }
            return samples;
        }

        static void BandPass(double[] data, double center, double q)
        {
            double w = 2 * Math.PI * center / Rate, alpha = Math.Sin(w) / (2 * q), a0 = 1 + alpha, b0 = alpha / a0, a1 = -2 * Math.Cos(w) / a0, a2 = (1 - alpha) / a0;
            double x1 = 0, x2 = 0, y1 = 0, y2 = 0;
            for (var i = 0; i < data.Length; i++)
            {
                double x = data[i], y = b0 * x - b0 * x2 - a1 * y1 - a2 * y2;
                x2 = x1; x1 = x; y2 = y1; y1 = y;
                data[i] = y;
            }
        }

        /// 16-Bit-WAV im Speicher
        public static MemoryStream Wave(double[] samples)
        {
            var stream = new MemoryStream(44 + samples.Length * 2);
            var w = new BinaryWriter(stream);
            var bytes = samples.Length * 2;
            w.Write(Encoding.ASCII.GetBytes("RIFF")); w.Write(36 + bytes); w.Write(Encoding.ASCII.GetBytes("WAVEfmt "));
            w.Write(16); w.Write((short)1); w.Write((short)1); w.Write((int)Rate); w.Write((int)Rate * 2); w.Write((short)2); w.Write((short)16);
            w.Write(Encoding.ASCII.GetBytes("data")); w.Write(bytes);
            foreach (var s in samples) w.Write((short)(Math.Max(-1, Math.Min(1, s)) * 32000));
            w.Flush();
            stream.Position = 0;
            return stream;
        }

        static void Play(double[] samples)
        {
            try
            {
                playing?.Dispose();
                playing = new SoundPlayer(Wave(samples));
                playing.Play();
            }
            catch (Exception e) when (e is InvalidOperationException || e is IOException) { Log.Write("Ton: " + e.Message); }
        }
    }

    /// Papiervorschub: Zeile fuer Zeile mit winzigen Pausen, wie bei einem echten Bondrucker
    sealed class Feed
    {
        public const double Move = 0.042;
        public readonly List<double> Starts = new List<double>();
        readonly List<(double Time, float Out)> steps = new List<(double, float)> { (0, 0) };
        public readonly double Duration;

        public Feed(float height, float line = 12)
        {
            var dice = new Dice((ulong)height);
            double t = 0;
            float now = 0;
            while (now < height)
            {
                Starts.Add(t);
                now = Math.Min(height, now + line);
                t += Move;
                steps.Add((t, now));
                t += dice.Next(0.012, 0.034);
                steps.Add((t, now));
            }
            Duration = t;
        }

        /// Wie viel Papier zum Zeitpunkt t heraussen ist
        public float At(double t)
        {
            for (var i = 1; i < steps.Count; i++)
            {
                if (t > steps[i].Time) continue;
                var (a, b) = (steps[i - 1], steps[i]);
                return b.Time <= a.Time ? b.Out : a.Out + (b.Out - a.Out) * (float)((t - a.Time) / (b.Time - a.Time));
            }
            return steps[steps.Count - 1].Out;
        }
    }
}
