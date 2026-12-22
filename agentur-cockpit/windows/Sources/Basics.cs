// Grundlagen: Texte, Nachrichten zwischen Programm und Server, Einstellungen, Protokoll, Farben.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Web.Script.Serialization;
using Microsoft.Win32;

namespace Cockpit
{
    /// Fehler mit einem Text, den man so anzeigen kann
    sealed class Failure : Exception { public Failure(string text) : base(text) { } }

    sealed class Message : Dictionary<string, object>
    {
        public Message() { }
        Message(IDictionary<string, object> other) : base(other) { }

        public string Text(string key) => TryGetValue(key, out var v) && v is string s ? s : "";
        public int Number(string key) => TryGetValue(key, out var v) && v != null && !(v is string) && !(v is bool) ? Convert.ToInt32(v, CultureInfo.InvariantCulture) : 0;
        public double Decimal(string key) => TryGetValue(key, out var v) && v != null && !(v is string) && !(v is bool) ? Convert.ToDouble(v, CultureInfo.InvariantCulture) : 0;
        public bool Flag(string key) => TryGetValue(key, out var v) && v is bool b && b;
        public Message Part(string key) => TryGetValue(key, out var v) && v is IDictionary<string, object> d ? new Message(d) : null;

        static readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        public static string Write(object value) => json.Serialize(value);
        public static Message Read(string text)
        {
            try { return json.DeserializeObject(text) is IDictionary<string, object> d ? new Message(d) : null; }
            catch (ArgumentException) { return null; }
        }
    }

    /// Deutsch steht im Quelltext, die Uebersetzungen liegen in texte.json (aus src/i18n).
    static class Texts
    {
        public static string Language { get; private set; } = Options.Read("sprache", "de");
        static readonly Message all = Load();

        static Message Load()
        {
            try { return Message.Read(File.ReadAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "texte.json"), Encoding.UTF8)) ?? new Message(); }
            catch (IOException) { return new Message(); }
        }

        /// true, wenn sich die Sprache geaendert hat
        public static bool Use(string code)
        {
            if (code == Language || (code != "de" && all.Part(code) == null)) return false;
            Language = code;
            Options.Write("sprache", code);
            return true;
        }

        public static CultureInfo Culture => CultureInfo.GetCultureInfo(new Dictionary<string, string> { ["en"] = "en-GB", ["tr"] = "tr-TR", ["bs"] = "bs-Latn-BA" }.TryGetValue(Language, out var c) ? c : "de-AT");

        /// Text in der gewaehlten Sprache. {0}, {1} … werden durch die Werte ersetzt.
        public static string T(string german, params object[] values)
        {
            var text = all.Part(Language)?.Text(german);
            if (string.IsNullOrEmpty(text)) text = german;
            for (var i = 0; i < values.Length; i++) text = text.Replace("{" + i + "}", Convert.ToString(values[i], Culture));
            return text;
        }

        /// Betrag aus dem Cockpit (Cent) als „39 €“ oder „39,50 €“
        public static string Euro(int cents) => (cents / 100m).ToString(cents % 100 == 0 ? "#,0" : "#,0.00", Culture) + " €";
    }

    /// Einstellungen des Programms auf diesem PC. Alles andere steht im Cockpit selbst.
    static class Options
    {
        const string Key = @"Software\Agentur-Cockpit", RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        public static bool Receipts { get => Read("bons", "1") == "1"; set => Write("bons", value ? "1" : "0"); }
        public static bool Sound { get => Read("druckton", "1") == "1"; set => Write("druckton", value ? "1" : "0"); }
        public static bool HotKey { get => Read("kurzbefehl", "1") == "1"; set => Write("kurzbefehl", value ? "1" : "0"); }
        public static bool Lock { get => Read("sperre", "0") == "1"; set => Write("sperre", value ? "1" : "0"); }

        /// Beim Anmelden an Windows still in der Taskleiste starten
        public static bool AutoStart
        {
            get { using (var k = Registry.CurrentUser.OpenSubKey(RunKey)) return k?.GetValue("Agentur-Cockpit") != null; }
            set
            {
                using (var k = Registry.CurrentUser.CreateSubKey(RunKey))
                {
                    if (value) k.SetValue("Agentur-Cockpit", $"\"{System.Windows.Forms.Application.ExecutablePath}\" --still");
                    else k.DeleteValue("Agentur-Cockpit", false);
                }
            }
        }

        public static string Read(string name, string fallback) { using (var k = Registry.CurrentUser.OpenSubKey(Key)) return k?.GetValue(name) as string ?? fallback; }
        public static void Write(string name, string value) { using (var k = Registry.CurrentUser.CreateSubKey(Key)) k.SetValue(name, value); }
    }

    static class Log
    {
        public static readonly string Folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Agentur-Cockpit");
        public static readonly string File = Path.Combine(Folder, "Protokoll.txt");
        static readonly object door = new object();

        public static void Write(string line)
        {
            lock (door)
            {
                try
                {
                    Directory.CreateDirectory(Folder);
                    if (System.IO.File.Exists(File) && new FileInfo(File).Length > 2_000_000) System.IO.File.Delete(File);
                    System.IO.File.AppendAllText(File, $"{DateTime.Now:yyyy-MM-dd HH:mm:ss}  {line}\r\n", Encoding.UTF8);
                }
                catch (IOException) { /* dann ohne Protokoll */ }
                catch (UnauthorizedAccessException) { }
            }
        }
    }

    /// Farben der Nachtstadt, dieselben wie im Cockpit
    static class Palette
    {
        public static readonly Color Night = Hex(0x0D0719), Side = Hex(0x150C2B), Text = Hex(0xF4EFFF), Quiet = Hex(0xBBAEE0), Violet = Hex(0x8B5CF6), Pink = Hex(0xDB2777), Gold = Hex(0xFFD28A), Good = Hex(0x3FE0A5);
        public static readonly Color Paper = Hex(0xFFF6EA), Ink = Hex(0x20123F), InkQuiet = Hex(0x5B4B7C), Stamp = Hex(0xC2185B);
        public static Color Hex(int rgb, int alpha = 255) => Color.FromArgb(alpha, (rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255);

        /// „#8b5cf6“ aus dem Cockpit
        public static Color Brand(string text) => int.TryParse((text ?? "").TrimStart('#'), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out var v) && text.TrimStart('#').Length == 6 ? Hex(v) : Violet;
        public static Color Mix(Color a, Color b, double share) => Color.FromArgb((int)(a.R * share + b.R * (1 - share)), (int)(a.G * share + b.G * (1 - share)), (int)(a.B * share + b.B * (1 - share)));
    }

    /// Was das Programm gerade weiss
    sealed class State
    {
        public int Today, Done, Booked, Rescued, Shops, Inquiries;
        public string Online = "aus", Address = "", Agency = "Agentur-Cockpit";
        public Message Next;
        public bool Configured, Discreet, Locked;
        public bool IsOnline => Online == "online";
        public bool IsConnecting => Online == "laedt" || Online == "verbindet";

        /// Neuer Stand vom Server. Rueckgabe: Die Sprache hat gewechselt.
        public bool Take(Message m)
        {
            Today = m.Number("heute"); Done = m.Number("erledigt"); Booked = m.Number("gebucht"); Rescued = m.Number("gerettet"); Shops = m.Number("betriebe"); Inquiries = m.Number("anfragen");
            Next = m.Part("naechster");
            Online = m.Text("online") == "" ? "aus" : m.Text("online");
            Address = m.Text("adresse");
            if (m.Text("agentur") != "") Agency = m.Text("agentur");
            Configured = m.Flag("eingerichtet");
            return Texts.Use(m.Text("sprache") == "" ? "de" : m.Text("sprache"));
        }
    }
}
