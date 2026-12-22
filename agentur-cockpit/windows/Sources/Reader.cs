// Texterkennung mit Windows: liest Preislisten, Tuerschilder und Visitenkarten. Das Bild bleibt auf diesem PC.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using Windows.Globalization;
using Windows.Graphics.Imaging;
using Windows.Media.Ocr;
using Windows.Storage.Streams;
using static Cockpit.Texts;

namespace Cockpit
{
    static class Reader
    {
        /// Deutsch, sonst die Sprachen, die Windows anbietet
        static OcrEngine Engine => OcrEngine.TryCreateFromLanguage(new Language("de-DE")) ?? OcrEngine.TryCreateFromUserProfileLanguages() ?? OcrEngine.AvailableRecognizerLanguages.Select(OcrEngine.TryCreateFromLanguage).FirstOrDefault(e => e != null);
        public static bool IsAvailable { get { try { return Engine != null; } catch (Exception e) when (!(e is OutOfMemoryException)) { return false; } } }
        public static string LanguageName => Engine?.RecognizerLanguage.LanguageTag ?? "";

        /// Liefert Textstuecke mit Lage (0…1 von links oben) und schreibt das geradegerichtete Bild als JPEG nach `flat`.
        public static async Task<List<Message>> Read(string file, string flat)
        {
            var engine = Engine ?? throw new Failure(T("Auf diesem PC ist keine Texterkennung eingerichtet."));
            byte[] bytes;
            using (var stream = File.OpenRead(file)) { bytes = new byte[stream.Length]; await stream.ReadAsync(bytes, 0, bytes.Length); }
            var angle = 0.0;
            var image = await Load(bytes, 0);
            var result = await engine.RecognizeAsync(image);
            // Schief fotografiert: gerade drehen und noch einmal lesen
            if (result.TextAngle is double tilt && Math.Abs(tilt) > 0.4)
            {
                angle = -tilt;
                var turned = Turn(await Pixels(image), image.PixelWidth, image.PixelHeight, angle);
                var again = await engine.RecognizeAsync(turned);
                if (Letters(again) >= Letters(result) * 0.7) { image = turned; result = again; }
            }
            await Save(image, flat);
            return Pieces(result, image.PixelWidth, image.PixelHeight);
        }

        static int Letters(OcrResult r) => r.Lines.Sum(l => l.Text.Length);

        static async Task<SoftwareBitmap> Load(byte[] bytes, uint rotation)
        {
            using (var memory = new InMemoryRandomAccessStream())
            {
                await memory.WriteAsync(System.Runtime.InteropServices.WindowsRuntime.WindowsRuntimeBufferExtensions.AsBuffer(bytes));
                memory.Seek(0);
                BitmapDecoder decoder;
                try { decoder = await BitmapDecoder.CreateAsync(memory); }
                catch (Exception e) when (!(e is OutOfMemoryException)) { throw new Failure(T("Dieses Bild kann Windows nicht öffnen. Bitte als JPEG oder PNG speichern.")); }
                double longest = Math.Max(decoder.PixelWidth, decoder.PixelHeight), factor = Math.Min(1, Math.Min(2600, OcrEngine.MaxImageDimension) / longest);
                var transform = new BitmapTransform { ScaledWidth = (uint)Math.Round(decoder.PixelWidth * factor), ScaledHeight = (uint)Math.Round(decoder.PixelHeight * factor), InterpolationMode = BitmapInterpolationMode.Fant };
                return await decoder.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8, BitmapAlphaMode.Premultiplied, transform, ExifOrientationMode.RespectExifOrientation, ColorManagementMode.DoNotColorManage);
            }
        }

        static Task<byte[]> Pixels(SoftwareBitmap image)
        {
            var bytes = new byte[4 * image.PixelWidth * image.PixelHeight];
            image.CopyToBuffer(System.Runtime.InteropServices.WindowsRuntime.WindowsRuntimeBufferExtensions.AsBuffer(bytes));
            return Task.FromResult(bytes);
        }

        /// Dreht um die Mitte, der Rand wird mit der Farbe der Ecke gefuellt
        static SoftwareBitmap Turn(byte[] data, int width, int height, double degrees)
        {
            using (var from = new System.Drawing.Bitmap(width, height, System.Drawing.Imaging.PixelFormat.Format32bppPArgb)) using (var to = new System.Drawing.Bitmap(width, height, System.Drawing.Imaging.PixelFormat.Format32bppPArgb))
            {
                var all = new System.Drawing.Rectangle(0, 0, width, height);
                var lockA = from.LockBits(all, System.Drawing.Imaging.ImageLockMode.WriteOnly, from.PixelFormat);
                System.Runtime.InteropServices.Marshal.Copy(data, 0, lockA.Scan0, data.Length);
                from.UnlockBits(lockA);
                using (var g = System.Drawing.Graphics.FromImage(to))
                {
                    g.Clear(from.GetPixel(2, 2));
                    g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                    g.TranslateTransform(width / 2f, height / 2f);
                    g.RotateTransform((float)degrees);
                    g.DrawImage(from, -width / 2f, -height / 2f, width, height);
                }
                var lockB = to.LockBits(all, System.Drawing.Imaging.ImageLockMode.ReadOnly, to.PixelFormat);
                System.Runtime.InteropServices.Marshal.Copy(lockB.Scan0, data, 0, data.Length);
                to.UnlockBits(lockB);
            }
            var result = new SoftwareBitmap(BitmapPixelFormat.Bgra8, width, height, BitmapAlphaMode.Premultiplied);
            result.CopyFromBuffer(System.Runtime.InteropServices.WindowsRuntime.WindowsRuntimeBufferExtensions.AsBuffer(data));
            return result;
        }

        static async Task Save(SoftwareBitmap image, string file)
        {
            using (var memory = new InMemoryRandomAccessStream())
            {
                var encoder = await BitmapEncoder.CreateAsync(BitmapEncoder.JpegEncoderId, memory);
                encoder.SetSoftwareBitmap(image);
                var longest = (double)Math.Max(image.PixelWidth, image.PixelHeight);
                if (longest > 1600) { encoder.BitmapTransform.ScaledWidth = (uint)(image.PixelWidth * 1600 / longest); encoder.BitmapTransform.ScaledHeight = (uint)(image.PixelHeight * 1600 / longest); }
                await encoder.FlushAsync();
                var bytes = new byte[memory.Size];
                memory.Seek(0);
                await memory.ReadAsync(System.Runtime.InteropServices.WindowsRuntime.WindowsRuntimeBufferExtensions.AsBuffer(bytes), (uint)bytes.Length, InputStreamOptions.None);
                File.WriteAllBytes(file, bytes);
            }
        }

        /// Windows fasst weit entfernte Woerter manchmal zu einer Zeile zusammen: an grossen Luecken wieder trennen
        static List<Message> Pieces(OcrResult result, double width, double height)
        {
            var list = new List<Message>();
            foreach (var line in result.Lines)
            {
                var part = new List<OcrWord>();
                void Close()
                {
                    if (part.Count == 0) return;
                    double x = part.Min(w => w.BoundingRect.Left), y = part.Min(w => w.BoundingRect.Top), r = part.Max(w => w.BoundingRect.Right), b = part.Max(w => w.BoundingRect.Bottom);
                    list.Add(new Message { ["text"] = string.Join(" ", part.Select(w => w.Text)), ["x"] = x / width, ["y"] = y / height, ["w"] = (r - x) / width, ["h"] = (b - y) / height });
                    part.Clear();
                }
                foreach (var word in line.Words)
                {
                    if (part.Count > 0 && word.BoundingRect.Left - part[part.Count - 1].BoundingRect.Right > 1.6 * Math.Max(word.BoundingRect.Height, part[part.Count - 1].BoundingRect.Height)) Close();
                    part.Add(word);
                }
                Close();
            }
            return list;
        }
    }

    /// Windows Hello: Gesicht, Finger oder PIN
    static class Hello
    {
        [System.Runtime.InteropServices.ComImport, System.Runtime.InteropServices.Guid("39E050C3-4E74-441A-8DC0-B81104DF949C"), System.Runtime.InteropServices.InterfaceType(System.Runtime.InteropServices.ComInterfaceType.InterfaceIsIInspectable)]
        interface IVerifier
        {
            Windows.Foundation.IAsyncOperation<Windows.Security.Credentials.UI.UserConsentVerificationResult> RequestVerificationForWindowAsync(IntPtr window, [System.Runtime.InteropServices.MarshalAs(System.Runtime.InteropServices.UnmanagedType.HString)] string message, [System.Runtime.InteropServices.In] ref Guid id);
        }

        public static async Task<bool> IsAvailable()
        {
            try { return await Windows.Security.Credentials.UI.UserConsentVerifier.CheckAvailabilityAsync() == Windows.Security.Credentials.UI.UserConsentVerifierAvailability.Available; }
            catch (Exception e) when (!(e is OutOfMemoryException)) { return false; }
        }

        public static async Task<bool> Ask(IntPtr window, string reason)
        {
            var id = typeof(Windows.Foundation.IAsyncOperation<Windows.Security.Credentials.UI.UserConsentVerificationResult>).GUID;
            var factory = (IVerifier)System.Runtime.InteropServices.WindowsRuntime.WindowsRuntimeMarshal.GetActivationFactory(typeof(Windows.Security.Credentials.UI.UserConsentVerifier));
            return await factory.RequestVerificationForWindowAsync(window, reason, ref id) == Windows.Security.Credentials.UI.UserConsentVerificationResult.Verified;
        }
    }
}
