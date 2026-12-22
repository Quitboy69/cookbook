// Das Windows-Programm: startet den Server, zeigt das Cockpit und verbindet beides mit Windows.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using static Cockpit.Texts;

namespace Cockpit
{
    static class Program
    {
        [STAThread]
        static int Main(string[] args)
        {
            var test = Array.IndexOf(args, "--selbsttest");
            if (args.Length > 1 && args[0] == "--zeichnen") { Drawing.Run(args[1]); return 0; }
            var name = test < 0 ? "Local\\Agentur-Cockpit" : "Local\\Agentur-Cockpit-Selbsttest";
            using (var first = new Mutex(true, name, out var mine))
            using (var signal = new EventWaitHandle(false, EventResetMode.AutoReset, name + "-Zeigen"))
            {
                // Zweiter Start: das laufende Fenster nach vorne holen
                if (!mine) { signal.Set(); return 0; }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
                Application.ThreadException += (_, e) => Log.Write("Fehler: " + e.Exception);
                AppDomain.CurrentDomain.UnhandledException += (_, e) => Log.Write("Absturz: " + e.ExceptionObject);
                using (var context = new WindowsFormsSynchronizationContext())
                {
                    SynchronizationContext.SetSynchronizationContext(context);
                    var app = new App(context, args.Contains("--still"));
                    ThreadPool.RegisterWaitForSingleObject(signal, (_, __) => context.Post(___ => app.Open(null), null), null, -1, false);
                    if (test >= 0) SelfTest.Start(app, args[test + 1]);
                    Application.Run(app);
                }
                return SelfTest.Failures;
            }
        }
    }

    sealed class App : ApplicationContext
    {
        public readonly State State = new State();
        public readonly Printer Printer = new Printer();
        public readonly List<string> Abilities = new List<string> { "teilen", "buehne" };
        public MainWindow Main { get; private set; }
        public StageWindow Stage { get; private set; }
        public Tray Tray { get; private set; }
        /// Grund, warum das Cockpit nicht laeuft
        public string Problem { get; private set; }
        public bool Quitting { get; private set; }
        public int Port { get; private set; }
        public Server Server { get; }
        readonly List<SideWindow> sides = new List<SideWindow>();
        readonly List<DateTime> starts = new List<DateTime>();
        readonly HotKeyWindow hotKey = new HotKeyWindow();
        string wanted;
        bool pageReady, unlocking, prepared;
        DateTime? leftAt;

        public App(SynchronizationContext ui, bool still)
        {
            Log.Write($"Start, {Environment.OSVersion.VersionString}, Texterkennung {(Reader.IsAvailable ? Reader.LanguageName : "fehlt")}");
            Server = new Server(ui);
            Server.Received += Receive;
            Server.Ended += Ended;
            State.Locked = Options.Lock;
            Main = new MainWindow(this);
            Main.Page.Loaded += PageLoaded;
            Main.SetCover(true);
            Tray = new Tray(this);
            Printer.Open += Open;
            hotKey.Pressed += QuickSearch;
            hotKey.Set(Options.HotKey);
            Main.Activated += (_, __) => { if (leftAt != null && DateTime.Now - leftAt > TimeSpan.FromMinutes(10)) Lock(); leftAt = null; if (State.Locked) Unlock(); };
            Main.Deactivate += (_, __) => leftAt = DateTime.Now;
            Microsoft.Win32.SystemEvents.SessionSwitch += (_, e) => { if (e.Reason == Microsoft.Win32.SessionSwitchReason.SessionLock) ui.Post(__ => Lock(), null); };
            // Abmelden, Herunterfahren oder ein Update des Programms: ohne Rueckfrage beenden
            Microsoft.Win32.SystemEvents.SessionEnding += (_, __) => ui.Post(___ => Quit(false), null);
            // Beim Anmelden an Windows startet das Cockpit still in der Taskleiste
            if (!still) Main.Bring();
            Begin();
        }

        async void Begin()
        {
            try
            {
                if (await Hello.IsAvailable()) Abilities.Add("touchid");
                await Main.Page.Prepare();
                prepared = true;
            }
            catch (Microsoft.Web.WebView2.Core.WebView2RuntimeNotFoundException)
            {
                Problem = T("Auf diesem PC fehlt „Microsoft Edge WebView2“. Es ist kostenlos und kommt von Microsoft: developer.microsoft.com/microsoft-edge/webview2");
                Main.SetCover(true);
                return;
            }
            catch (Exception e) when (!(e is OutOfMemoryException)) { Log.Write("Anzeige: " + e); Problem = e.Message; Main.SetCover(true); return; }
            StartServer();
        }

        // ---------------------------------------------------------------- Server
        public void StartServer()
        {
            if (!prepared) { Problem = null; Begin(); return; }
            if (Server.IsRunning) return;
            starts.Add(DateTime.Now);
            Problem = null;
            Main.SetCover(true);
            var folder = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "server");
            try
            {
                Server.Start(Path.Combine(folder, "node.exe"), $"--disable-warning=ExperimentalWarning \"{Path.Combine(folder, "src", "desktop.js")}\"", new Dictionary<string, string> { ["COCKPIT_SHELL"] = "windows" });
            }
            catch (Exception e) when (e is System.ComponentModel.Win32Exception || e is IOException) { Log.Write("Server startet nicht: " + e.Message); Fail(e.Message); }
        }

        void Fail(string reason) { Problem = reason; Main.SetCover(true); }

        void Ended(int code, bool asked)
        {
            if (asked || Quitting) return;
            Log.Write($"Server beendet ({code})");
            pageReady = false;
            Port = 0;
            if (Problem != null) { Main.SetCover(true); return; }
            // Von selbst neu starten, aber nicht endlos
            starts.RemoveAll(t => t < DateTime.Now.AddMinutes(-1));
            Main.SetCover(true);
            if (starts.Count < 4) Wait.For(0.6, StartServer); else Fail(T("Es wurde mehrmals hintereinander beendet. Im Protokoll steht der Grund."));
        }

        async void Receive(string kind, Message m)
        {
            switch (kind)
            {
                case "bereit":
                    Port = m.Number("port");
                    Take(m);
                    if (Reader.IsAvailable) Server.Send("kann", new Message { ["liste"] = new[] { "lesen" } });
                    SignIn(wanted ?? (State.Configured ? "/admin" : "/einrichtung"));
                    break;
                case "stand": Take(m); break;
                case "ereignis": if (Options.Receipts) Printer.Show(Receipt.From(m, State)); break;
                case "fehler": Fail(m.Text("text")); break;
                case "lesen":
                    try { var pieces = await Task.Run(() => Reader.Read(m.Text("datei"), m.Text("bild"))); Server.Send("antwort", new Message { ["id"] = m.Number("id"), ["teile"] = pieces }); }
                    catch (Exception e) when (!(e is OutOfMemoryException)) { Log.Write("Texterkennung: " + e.Message); Server.Send("antwort", new Message { ["id"] = m.Number("id"), ["fehler"] = e.Message }); }
                    break;
            }
        }

        void Take(Message m)
        {
            if (State.Take(m)) Tray.Rebuild();
            Tray.Update();
            // Solange Kunden buchen koennen, schlaeft der PC nicht von selbst ein
            Native.StayAwake(State.IsOnline || State.IsConnecting || Stage != null, Stage != null);
        }

        // ---------------------------------------------------------------- Seiten
        public string Address(string path) => new Uri(new Uri($"http://localhost:{Port}"), path).AbsoluteUri;
        public bool IsOwn(Uri url) => url.Scheme == "http" && (url.Host == "localhost" || url.Host == "127.0.0.1") && url.Port == Port;

        /// Fremde Seiten in den Browser, Telefonnummern und Mails an das eingestellte Programm
        public void OpenOutside(Uri url)
        {
            if (!new[] { "http", "https", "mailto", "tel", "sms", "whatsapp" }.Contains(url.Scheme)) return;
            try { Process.Start(new ProcessStartInfo(url.AbsoluteUri) { UseShellExecute = true }); }
            catch (System.ComponentModel.Win32Exception e) { Log.Write("Oeffnen: " + e.Message); }
        }

        /// Der Server laeuft unter diesem Benutzerkonto: Beim Start braucht es kein Passwort, die Sperre liegt davor.
        async void SignIn(string path)
        {
            wanted = null;
            try { Main.Page.Load((await Server.Ask("anmelden", new Message { ["ziel"] = path })).Text("pfad")); }
            catch (Failure e) { Fail(e.Message); }
        }

        void PageLoaded() { pageReady = true; if (!State.Locked && Problem == null) Main.SetCover(false); }

        /// Seite im Hauptfenster oeffnen; null = nur nach vorne holen
        public void Open(string path)
        {
            Main.Bring();
            if (State.Locked) { wanted = path ?? wanted; Unlock(); return; }
            if (path == null) return;
            if (pageReady) Main.Page.Load(path); else wanted = path;
        }

        public async Task<Page> NewSide(Size size)
        {
            var side = new SideWindow(this, size);
            side.FormClosed += (_, __) => { sides.Remove(side); side.Dispose(); };
            sides.Add(side);
            side.Show();
            await side.Prepare();
            return side.Page;
        }

        void QuickSearch()
        {
            if (Form.ActiveForm == Main && Main.ContainsFocus) { Main.WindowState = FormWindowState.Minimized; return; }
            Open(null);
            _ = Main.Page.Run("window.cockpit?.palette()");
        }

        // ---------------------------------------------------------------- Anfragen der Seite (public/geraet.js)
        public async Task<object> Handle(string kind, Message m, Page page)
        {
            switch (kind)
            {
                case "aussehen":
                    if (page == Main.Page) State.Discreet = m.Flag("diskret");
                    return null;
                case "teilen": Share(m, page); return null;
                case "anmelden":
                    if (!await Hello.Ask(Main.Handle, T("Anmeldung im Cockpit bestätigen"))) throw new Failure(T("Nicht bestätigt."));
                    return new Message { ["pfad"] = (await Server.Ask("anmelden", new Message { ["ziel"] = m.Text("ziel") })).Text("pfad") };
                case "buehne":
                    if (m.Text("url").StartsWith("/admin/show/", StringComparison.Ordinal)) await StartStage(m.Text("url"), m.Text("stichworte"));
                    return null;
                default: throw new Failure("Unbekannt: " + kind);
            }
        }

        /// Kleines Menue zum Weitergeben eines Links, direkt am Knopf
        void Share(Message m, Page page)
        {
            if (!Uri.TryCreate(page.View.Source, m.Text("url"), out var link)) return;
            var text = m.Text("titel") + "\n" + link.AbsoluteUri;
            var menu = new ContextMenuStrip();
            menu.Items.Add(T("Link kopieren"), null, (_, __) => Clipboard.SetText(link.AbsoluteUri));
            menu.Items.Add("WhatsApp", null, (_, __) => OpenOutside(new Uri("https://wa.me/?text=" + Uri.EscapeDataString(text))));
            menu.Items.Add(T("E-Mail"), null, (_, __) => OpenOutside(new Uri("mailto:?subject=" + Uri.EscapeDataString(m.Text("titel")) + "&body=" + Uri.EscapeDataString(link.AbsoluteUri))));
            menu.Items.Add(T("Im Browser öffnen"), null, (_, __) => OpenOutside(link));
            var k = page.View.ZoomFactor * page.View.DeviceDpi / 96;
            menu.Show(page.View, new Point((int)(m.Decimal("x") * k), (int)((m.Decimal("y") + m.Decimal("height")) * k)));
        }

        public async Task StartStage(string path, string notes)
        {
            // Solange der Kunde mitschaut, druckt kein Bon anderer Betriebe
            Printer.Paused = true;
            var screen = StageWindow.Other(Main);
            if (screen != null)
            {
                await ShowStage(path, screen);
                if (notes.StartsWith("/fern/", StringComparison.Ordinal)) Main.Page.Load(notes);
                return;
            }
            Main.SetFull(true);
            Main.Page.Load(path);
            Main.Page.MayOpen = url =>
            {
                if (!url.AbsolutePath.EndsWith("/bereit", StringComparison.Ordinal) && url.AbsolutePath.StartsWith("/admin/show/", StringComparison.Ordinal)) return true;
                Main.Page.MayOpen = _ => true;
                Printer.Paused = false;
                Main.SetFull(false);
                return true;
            };
        }

        public async Task ShowStage(string path, Screen screen)
        {
            CloseStage();
            Stage = new StageWindow(this, screen, next => { CloseStage(); Printer.Paused = false; Open(next); });
            Stage.Show();
            await Stage.Page.Prepare();
            Stage.Page.Load(path);
            Native.StayAwake(true, true);
        }

        public void CloseStage()
        {
            var old = Stage;
            Stage = null;
            old?.Close();
            old?.Dispose();
            Native.StayAwake(State.IsOnline, false);
        }

        // ---------------------------------------------------------------- Sperre
        public void Lock()
        {
            if (!Options.Lock || State.Locked || !State.Configured) return;
            State.Locked = true;
            foreach (var side in sides.ToList()) side.Close();
            Main.SetCover(true);
            Tray.Update();
        }

        async void Unlock()
        {
            if (!State.Locked || unlocking) return;
            unlocking = true;
            try
            {
                // Ohne Windows Hello gibt es nichts zu pruefen: Die Sperre faellt dann weg
                if (await Hello.IsAvailable() && !await Hello.Ask(Main.Handle, T("Cockpit entsperren"))) return;
                State.Locked = false;
                Tray.Update();
                if (pageReady && Problem == null) Main.SetCover(false); else Main.SetCover(true);
                if (wanted != null && pageReady) { var path = wanted; wanted = null; Main.Page.Load(path); }
            }
            catch (Exception e) when (!(e is OutOfMemoryException)) { Log.Write("Windows Hello: " + e.Message); }
            finally { unlocking = false; }
        }

        // ---------------------------------------------------------------- Befehle
        public void SetOnline(bool on) => Server.Send("online", new Message { ["an"] = on });
        public void SetHotKey(bool on) { Options.HotKey = on; hotKey.Set(on); }
        public void ShowLog() { try { Process.Start(new ProcessStartInfo(Log.File) { UseShellExecute = true }); } catch (System.ComponentModel.Win32Exception e) { Log.Write(e.Message); } }
        /// Beim ersten Schliessen zeigen, wo das Programm geblieben ist
        public void HiddenOnce()
        {
            if (Options.Read("hinweis", "") != "") return;
            Options.Write("hinweis", "1");
            Tray.Hint(T("Das Cockpit läuft weiter"), T("Du findest es unten rechts neben der Uhr. Ein Rechtsklick darauf beendet es."));
        }

        public void TestReceipt()
        {
            var r = new Receipt(State.Agency, T("Neue Buchung")) { Big = T("heute {0}", "14:30"), Cents = 3900, AmountLabel = T("Umsatz"), Today = Math.Max(State.Today, 7) };
            r.Lines.Add(T("Beispiel: Haarschnitt"));
            r.Lines.Add(T("So kündigt sich eine Buchung an"));
            Printer.Show(r);
        }

        public async void Quit(bool ask = true)
        {
            if (Quitting) return;
            if (ask && State.IsOnline && MessageBox.Show(T("Wenn du es beendest, sind die Buchungsseiten und die Kunden-App nicht mehr erreichbar.") + "\n\n" + T("Trotzdem beenden?"), T("Das Cockpit ist gerade online"), MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
            Quitting = true;
            Main.Remember();
            CloseStage();
            Tray.Dispose();
            await Server.Stop();
            ExitThread();
        }
    }

    /// Unsichtbares Fenster, das Strg+Alt+C aus jedem Programm empfaengt
    sealed class HotKeyWindow : NativeWindow
    {
        public event Action Pressed;
        bool on;
        public HotKeyWindow() { CreateHandle(new CreateParams()); }
        public void Set(bool want)
        {
            if (want == on) return;
            if (want) on = Native.RegisterHotKey(Handle, 1, 0x4003, (uint)Keys.C); // Strg + Alt, ohne Wiederholung
            else { Native.UnregisterHotKey(Handle, 1); on = false; }
        }
        protected override void WndProc(ref System.Windows.Forms.Message m) { if (m.Msg == 0x312) Pressed?.Invoke(); base.WndProc(ref m); }
    }
}
