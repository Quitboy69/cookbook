// Selbsttest fuer den Bau auf GitHub: Agentur-Cockpit.exe --selbsttest <Ordner>
// Laeuft im echten Programm mit echtem Server. Ergebnisse und Bilder landen im Ordner.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace Cockpit
{
    static class SelfTest
    {
        public static int Failures;
        static string folder;
        static readonly StringBuilder lines = new StringBuilder();

        public static async void Start(App app, string where)
        {
            folder = Directory.CreateDirectory(where).FullName;
            // Haengt etwas, endet der Test trotzdem
            Wait.For(170, () => { Note("Rechtzeitig fertig", false); Save(); Environment.Exit(3); });
            try { await Run(app); }
            catch (Exception e) { Note("Ohne Absturz", false, e.ToString()); }
            Save();
            app.Quit();
        }

        static void Save() => File.WriteAllText(Path.Combine(folder, "ergebnis.txt"), lines.ToString(), new UTF8Encoding(false));
        static void Note(string name, bool? ok, object detail = null)
        {
            if (ok == false) Failures++;
            lines.AppendLine($"{(ok == null ? "INFO  " : ok.Value ? "OK    " : "FEHLER")} {name} | {detail}");
        }
        static async Task<bool> Until(double seconds, Func<bool> done)
        {
            for (var watch = Stopwatch.StartNew(); watch.Elapsed.TotalSeconds < seconds; await Task.Delay(50)) if (done()) return true;
            return done();
        }
        static void Shot(string name)
        {
            var r = Screen.PrimaryScreen.Bounds;
            try { using (var image = new Bitmap(r.Width, r.Height)) { using (var g = Graphics.FromImage(image)) g.CopyFromScreen(r.Location, Point.Empty, r.Size); image.Save(Path.Combine(folder, name + ".png"), ImageFormat.Png); } }
            catch (System.ComponentModel.Win32Exception e) { Note("Bild " + name, null, e.Message); }
        }
        /// Wartet auf das Ergebnis von JavaScript, das ein Versprechen liefert
        static async Task<string> Ask(Page page, string script)
        {
            var raw = await page.View.CoreWebView2.CallDevToolsProtocolMethodAsync("Runtime.evaluate", Message.Write(new Message { ["expression"] = $"(async () => {{ {script} }})().then((r) => JSON.stringify(r))", ["awaitPromise"] = true, ["returnByValue"] = true }));
            var answer = Message.Read(raw);
            return answer.Part("result")?.Text("value") is string s && s != "" ? s : raw;
        }

        static async Task Run(App app)
        {
            var watch = Stopwatch.StartNew();
            var ready = await Until(60, () => app.Port > 0 && !app.Main.IsCovered);
            Note("Start bis zur fertigen Seite", ready, $"{watch.Elapsed.TotalSeconds:0.0} s, Port {app.Port}, {app.Problem}");
            if (!ready) { Shot("start-fehler"); return; }
            await Task.Delay(1500);
            var page = app.Main.Page;
            var seen = Message.Read(await Ask(page, "return { pfad: location.pathname, geraet: document.documentElement.dataset.geraet, breite: Math.round(innerWidth * devicePixelRatio), hoehe: Math.round(innerHeight * devicePixelRatio), kann: window.cockpitGeraet?.kann.join() }"));
            Note("Ohne Passwort angemeldet", seen.Text("pfad") == "/admin" && seen.Text("geraet") == "windows", Message.Write(seen));
            Note("Seite fuellt das Fenster", Math.Abs(seen.Number("breite") - app.Main.ClientSize.Width) < 3 && Math.Abs(seen.Number("hoehe") - app.Main.ClientSize.Height) < 3, app.Main.ClientSize);
            Note("Zahlen von heute", app.State.Today > 0 && app.Tray.Lit == app.State.Today, $"{app.State.Today} Termine, {app.State.Done} vorbei, {app.State.Agency}, Menue mit {app.Tray.Entries} Zeilen");
            Shot("fenster");

            // Bon: eine echte Buchung ueber die Buchungsseite eines Betriebs
            var before = app.State.Booked;
            var booked = await Ask(page, @"const key = (await (await fetch('/b/beispiel-salon-schnittpunkt')).text()).match(/data-key=""([^""]+)""/)[1];
                const service = (await (await fetch(`/api/w/${key}/config`)).json()).services[0];
                for (let i = 1; i < 14; i++) {
                  const day = new Date(Date.now() + i * 864e5).toISOString().slice(0, 10);
                  const { slots } = await (await fetch(`/api/w/${key}/slots?service=${service.id}&date=${day}`)).json();
                  if (!slots?.length) continue;
                  const res = await fetch(`/api/w/${key}/buchen`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ service_id: service.id, date: day, start: slots[0], customer_name: 'Test Person', customer_phone: '0660 1234567', consent: true }) });
                  return `${res.status} ${day} ${slots[0]}`;
                }
                return 'kein Termin frei';");
            Note("Buchung druckt einen Bon", await Until(5, () => app.Printer.IsBusy), booked);
            await Task.Delay(1100);
            Shot("bon-druckt");
            await Task.Delay(1700);
            Shot("bon-haengt");
            var middle = app.Printer.Bounds.X + app.Printer.Bounds.Width / 2;
            Note("Bon haengt oben in der Mitte", Math.Abs(middle - Screen.PrimaryScreen.Bounds.Width / 2) < 3 && app.Printer.Bounds.Y == Screen.PrimaryScreen.Bounds.Y, app.Printer.Bounds);
            Note("Farbe des Papiers auf dem Bildschirm", PaperVisible(app.Printer.Bounds), "");
            Note("Bon faellt, der Schlitz schliesst sich", await Until(14, () => !app.Printer.IsBusy));
            Note("Zaehler gestiegen", app.State.Booked > before, app.State.Booked);

            // Texterkennung ueber die ganze Kette
            if (Reader.IsAvailable)
            {
                watch.Restart();
                var read = await Ask(page, $@"const bytes = Uint8Array.from(atob('{Convert.ToBase64String(PriceList(3.2f))}'), (c) => c.charCodeAt(0));
                    const {{ csrf }} = JSON.parse(document.getElementById('cockpit').textContent);
                    const res = await fetch('/admin/einlesen/bild?branche=friseur', {{ method: 'POST', headers: {{ 'content-type': 'image/jpeg', 'x-csrf': csrf }}, body: bytes }});
                    const d = await res.json();
                    return {{ status: res.status, fehler: d.error || '', leistungen: (d.services || []).map((s) => `${{s.name}} | ${{s.minutes}} | ${{s.cents}}`), zeiten: JSON.stringify(d.hours), kontakt: JSON.stringify(d.contact), bild: (d.image || '').length }};");
                Note("Preisliste vom schiefen Foto", System.Text.RegularExpressions.Regex.Matches(read, @"\| \d+ \| \d+").Count >= 5, $"{watch.Elapsed.TotalSeconds:0.0} s, {Reader.LanguageName}: {read}");
            }
            else Note("Texterkennung", null, "auf diesem Rechner nicht eingerichtet");
            Note("Windows Hello", null, await Hello.IsAvailable());

            // Zweites Fenster, Buehne, Sperre
            await page.Run("window.open('/admin/kalender', '_blank', 'width=900,height=700')");
            Note("Zweites Fenster", await Until(12, () => Application.OpenForms.OfType<SideWindow>().Any(f => f.Text.Contains("Kalender"))), string.Join(", ", Application.OpenForms.Cast<Form>().Select(f => f.Text)));
            foreach (var side in Application.OpenForms.OfType<SideWindow>().ToList()) side.Close();
            await app.ShowStage("/admin/live", Screen.PrimaryScreen);
            await Task.Delay(4000);
            Note("Buehne fuellt den Bildschirm", app.Stage != null && app.Stage.Bounds == Screen.PrimaryScreen.Bounds, app.Stage?.Bounds);
            Shot("buehne");
            await app.Stage.Page.Run("location.href = '/admin/show/1/bereit'");
            Note("Buehne schliesst beim Beenden", await Until(5, () => app.Stage == null));
            Options.Lock = true;
            app.Lock();
            await Task.Delay(900);
            Note("Sperre verdeckt die Seite", app.State.Locked && app.Main.IsCovered && !page.View.Visible);
            Shot("sperre");
            Options.Lock = false;
            app.State.Locked = false;
            app.Main.SetCover(false);

            // Server stuerzt ab und kommt von selbst wieder
            var pid = app.Server.Pid;
            Process.GetProcessById(pid).Kill();
            await Until(4, () => app.Port == 0);
            Note("Neustart nach Absturz", await Until(25, () => app.Port > 0 && !app.Main.IsCovered && app.Server.Pid != pid), $"{pid} → {app.Server.Pid}, Port {app.Port}");
            Note("Klaenge", Sounds.Wave(new[] { 0, 0.5, -0.5 }).Length == 50);
        }

        /// Ist das cremefarbene Papier wirklich zu sehen?
        static bool PaperVisible(Rectangle r)
        {
            try
            {
                using (var image = new Bitmap(1, 1)) using (var g = Graphics.FromImage(image))
                {
                    g.CopyFromScreen(r.X + r.Width / 2 - (int)(r.Width * 0.28), r.Y + (int)(r.Height * 0.12), 0, 0, new Size(1, 1));
                    var c = image.GetPixel(0, 0);
                    return c.R > 225 && c.G > 215 && c.B > 195 && c.R > c.B;
                }
            }
            catch (System.ComponentModel.Win32Exception) { return false; }
        }

        /// Preisliste wie im Schaufenster, leicht gedreht auf dunklem Grund
        static byte[] PriceList(float tilt)
        {
            using (var image = new Bitmap(900, 1200)) using (var g = Graphics.FromImage(image)) using (var stream = new MemoryStream())
            {
                g.Clear(Palette.Hex(0x5A4632));
                g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
                g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAlias;
                g.TranslateTransform(450, 600); g.RotateTransform(tilt); g.TranslateTransform(-450, -600);
                using (var paper = new SolidBrush(Palette.Hex(0xFBF8F0))) g.FillRectangle(paper, 110, 90, 680, 1020);
                void Write(string s, float x, float y, float size, bool right = false) { using (var f = new Font("Times New Roman", size, GraphicsUnit.Pixel)) g.DrawString(s, f, Brushes.Black, right ? x - g.MeasureString(s, f).Width : x, y); }
                Write("Salon Mitte", 310, 130, 52);
                Write("Stadtplatz 12, 4600 Wels, Tel. 07242 12 34 56", 210, 205, 22);
                var rows = new[] { ("DAMEN", ""), ("Waschen, Schneiden, Föhnen", "52,00 €"), ("Föhnen", "24,00 €"), ("Ansatzfarbe", "48,00 €"), ("HERREN", ""), ("Haarschnitt", "26,00 €"), ("Bart trimmen", "14,00 €"), ("ÖFFNUNGSZEITEN", ""), ("Di – Fr 9:00 – 18:00 Uhr", ""), ("Sa 8:00 – 13:00 Uhr", "") };
                for (var i = 0; i < rows.Length; i++) { Write(rows[i].Item1, 180, 290 + i * 62, rows[i].Item2 == "" ? 27 : 32); if (rows[i].Item2 != "") Write(rows[i].Item2, 720, 290 + i * 62, 32, true); }
                image.Save(stream, ImageFormat.Jpeg);
                return stream.ToArray();
            }
        }
    }
}
