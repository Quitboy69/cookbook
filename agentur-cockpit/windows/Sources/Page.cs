// Eine Seite des Cockpits in einem Fenster (WebView2): Navigation, neue Fenster und die Bruecke zu public/geraet.js.
using System;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Cockpit
{
    enum Role { Main, Side, Stage }

    sealed class Page
    {
        public readonly WebView2 View = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = Palette.Night };
        public event Action Loaded;
        /// Vor jedem Seitenwechsel im eigenen Fenster. false = nicht laden
        public Func<Uri, bool> MayOpen = _ => true;
        readonly App app;
        readonly Role role;
        static Task<CoreWebView2Environment> environment;

        public Page(App app, Role role) { this.app = app; this.role = role; }

        /// Legt window.cockpitGeraet an, bevor die Seite laedt, und meldet Design und Diskret-Modus an das Programm.
        string Bridge => @"(() => {
  if (window.top !== window || !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return;
  const call = (typ, data) => chrome.webview.postMessage({ typ, id: 0, ...data });
  window.cockpitGeraet = { name: 'windows', kann: [" + (role == Role.Stage ? "" : string.Join(",", app.Abilities.Select(a => $"'{a}'"))) + @"] };
  const html = document.documentElement;
  const look = () => call('aussehen', { dunkel: html.dataset.theme !== 'light', diskret: html.dataset.diskret === '1' });
  new MutationObserver(look).observe(html, { attributes: true, attributeFilter: ['data-theme', 'data-diskret'] });
  addEventListener('DOMContentLoaded', look);
})();";

        public async Task Prepare()
        {
            environment = environment ?? CoreWebView2Environment.CreateAsync(null, Path.Combine(Log.Folder, "WebView2"), new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required", Texts.Language));
            await View.EnsureCoreWebView2Async(await environment);
            var core = View.CoreWebView2;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.Settings.IsSwipeNavigationEnabled = true;
            await core.AddScriptToExecuteOnDocumentCreatedAsync(Bridge);
            core.NavigationStarting += (_, e) =>
            {
                if (!Uri.TryCreate(e.Uri, UriKind.Absolute, out var url)) return;
                if (app.IsOwn(url) || url.Scheme == "about" || url.Scheme == "blob" || url.Scheme == "data") { if (!MayOpen(url)) e.Cancel = true; return; }
                e.Cancel = true;
                app.OpenOutside(url);
            };
            core.NavigationCompleted += (_, e) => { if (e.IsSuccess) Loaded?.Invoke(); else if (e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled) Log.Write("Seite nicht geladen: " + e.WebErrorStatus); };
            core.NewWindowRequested += async (_, e) =>
            {
                var known = Uri.TryCreate(e.Uri, UriKind.Absolute, out var url);
                if (known && !app.IsOwn(url) && url.Scheme != "about") { e.Handled = true; app.OpenOutside(url); return; }
                using (e.GetDeferral())
                {
                    e.Handled = true;
                    var wanted = e.WindowFeatures.HasSize ? new Size((int)e.WindowFeatures.Width, (int)e.WindowFeatures.Height) : new Size(1080, 780);
                    e.NewWindow = (await app.NewSide(wanted)).View.CoreWebView2;
                }
            };
            core.WindowCloseRequested += (_, __) => View.FindForm()?.Close();
            core.ProcessFailed += (_, e) => { Log.Write("Anzeige: " + e.ProcessFailedKind); if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) core.Reload(); };
            core.WebMessageReceived += async (_, e) => await Receive(e);
        }

        async Task Receive(CoreWebView2WebMessageReceivedEventArgs e)
        {
            if (!Uri.TryCreate(e.Source, UriKind.Absolute, out var from) || !app.IsOwn(from)) return;
            var message = Message.Read(e.WebMessageAsJson);
            if (message == null) return;
            var answer = new Message { ["antwort"] = message.Number("id") };
            try { answer["daten"] = await app.Handle(message.Text("typ"), message, this); }
            catch (Exception error) when (!(error is OutOfMemoryException)) { answer["fehler"] = error.Message; }
            if (message.Number("id") > 0) Send(answer);
        }

        public void Send(Message message) { if (View.CoreWebView2 != null) View.CoreWebView2.PostWebMessageAsJson(Message.Write(message)); }
        public void Load(string path) => View.CoreWebView2?.Navigate(app.Address(path));

        /// JavaScript ausfuehren. Das Ergebnis kommt als JSON-Text zurueck.
        public async Task<string> Run(string script) => View.CoreWebView2 == null ? "null" : await View.CoreWebView2.ExecuteScriptAsync(script);
    }
}
