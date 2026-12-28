// Skyline im Infobereich neben der Uhr: ein leuchtendes Fenster je Termin, Rechtsklick oeffnet das Menue.
using System;
using System.Drawing;
using System.Windows.Forms;
using static Cockpit.Texts;

namespace Cockpit
{
    sealed class Tray : IDisposable
    {
        readonly App app;
        readonly NotifyIcon icon = new NotifyIcon { Text = "Agentur-Cockpit", Visible = true };
        readonly ContextMenuStrip menu = new ContextMenuStrip();
        ToolStripMenuItem today, next, online, copy;
        int lit = -1;

        public Tray(App app)
        {
            this.app = app;
            icon.ContextMenuStrip = menu;
            icon.MouseClick += (_, e) => { if (e.Button == MouseButtons.Left) app.Open(null); };
            icon.BalloonTipClicked += (_, __) => app.Open(null);
            menu.Opening += (_, __) => Update();
            Rebuild();
            Update();
        }

        ToolStripMenuItem Item(string text, Action run) => new ToolStripMenuItem(text, null, (_, __) => run());
        ToolStripMenuItem Switch(string text, Func<bool> get, Action<bool> set)
        {
            var item = new ToolStripMenuItem(text) { Checked = get(), CheckOnClick = true };
            item.Click += (_, __) => { set(item.Checked); item.Checked = get(); };
            return item;
        }

        /// Menue neu aufbauen, auch wenn die Sprache wechselt
        public void Rebuild()
        {
            menu.Items.Clear();
            today = new ToolStripMenuItem { Enabled = false };
            next = new ToolStripMenuItem { Enabled = false };
            online = Item("", () => app.SetOnline(!app.State.IsOnline && !app.State.IsConnecting));
            copy = Item(T("Adresse kopieren"), () => { if (app.State.Address != "") Clipboard.SetText(app.State.Address); });
            var options = new ToolStripMenuItem(T("Einstellungen"));
            options.DropDownItems.AddRange(new ToolStripItem[]
            {
                Switch(T("Bon bei jeder Buchung"), () => Options.Receipts, v => Options.Receipts = v),
                Switch(T("Mit Ton"), () => Options.Sound, v => Options.Sound = v),
                Item(T("Probe-Bon drucken"), app.TestReceipt), new ToolStripSeparator(),
                Switch(T("Schnellsuche aus jedem Programm mit {0}", T("Strg+Alt+C")), () => Options.HotKey, app.SetHotKey),
                Switch(T("Mit Windows Hello sperren"), () => Options.Lock, v => Options.Lock = v),
                Switch(T("Beim Anmelden an Windows starten"), () => Options.AutoStart, v => Options.AutoStart = v), new ToolStripSeparator(),
                Item(T("Protokoll zeigen"), app.ShowLog),
            });
            menu.Items.AddRange(new ToolStripItem[]
            {
                today, next, new ToolStripSeparator(),
                Item(T("Cockpit öffnen"), () => app.Open("/admin")), Item(T("Kalender"), () => app.Open("/admin/kalender")), Item(T("Lead anlegen"), () => app.Open("/admin/leads/neu")),
                Item(T("Vorführung"), () => app.Open("/admin/show")), Item(T("Stadtpuls"), () => app.Open("/admin/live")), new ToolStripSeparator(),
                online, copy, new ToolStripSeparator(), options, Item(T("Cockpit beenden"), () => app.Quit()),
            });
            Update();
        }

        public void Update()
        {
            var s = app.State;
            var count = s.Locked ? 0 : s.Today;
            if (count != lit)
            {
                lit = count;
                var old = icon.Icon;
                icon.Icon = Skyline.TrayIcon(count, SystemInformation.SmallIconSize.Width);
                old?.Dispose();
            }
            today.Text = s.Locked ? T("Agentur-Cockpit ist gesperrt") : T("Heute {0} Termine, {1} davon vorbei", s.Today, s.Done);
            next.Visible = !s.Locked && s.Next != null;
            if (s.Next != null) next.Text = $"{T("Nächster um {0}", s.Next.Text("zeit"))}: {s.Next.Text("leistung")}, {s.Next.Text("betrieb")}";
            online.Text = s.IsOnline ? T("Online-Zugang ausschalten") : s.IsConnecting ? T("Verbindung wird aufgebaut …") : T("Online gehen");
            online.Checked = s.IsOnline;
            copy.Visible = s.IsOnline && s.Address != "";
            var tip = s.Locked ? "Agentur-Cockpit" : $"{s.Agency}\n{today.Text}";
            icon.Text = tip.Length > 63 ? tip.Substring(0, 62) + "…" : tip;
        }

        public void Hint(string title, string text) => icon.ShowBalloonTip(8000, title, text, ToolTipIcon.None);
        public int Lit => lit;
        public int Entries => menu.Items.Count;
        public void Dispose() { icon.Visible = false; icon.Dispose(); menu.Dispose(); }
    }
}
