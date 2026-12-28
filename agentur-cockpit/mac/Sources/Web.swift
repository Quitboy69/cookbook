// Eine Seite des Cockpits in einem Fenster: Navigation, Dialoge, Downloads, Drucken und die Bruecke zu public/geraet.js.
import AppKit
import WebKit

final class Web: NSObject, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, WKScriptMessageHandlerWithReply {
    enum Role { case main, side, stage, desktop }
    let role: Role
    let view: WKWebView
    /// Seite fertig geladen
    var onLoad: (() -> Void)?
    /// Vor jedem Seitenwechsel im eigenen Fenster. false = nicht laden
    var mayOpen: (URL) -> Bool = { _ in true }
    private unowned let app: AppDelegate
    private var targets: [ObjectIdentifier: URL] = [:]
    private var watching: [NSKeyValueObservation] = []

    init(app: AppDelegate, role: Role, configuration given: WKWebViewConfiguration? = nil) {
        self.app = app
        self.role = role
        let configuration = given ?? WKWebViewConfiguration()
        view = WKWebView(frame: CGRect(x: 0, y: 0, width: 1200, height: 800), configuration: configuration)
        super.init()
        if given == nil {
            configuration.mediaTypesRequiringUserActionForPlayback = []
            configuration.preferences.isElementFullscreenEnabled = true
            configuration.applicationNameForUserAgent = "Version/26.0 Safari/605.1.15"
        }
        // Die Einstellungen haengen am Fenster selbst: WKWebView hat sich beim Anlegen eine Kopie genommen
        let live = view.configuration
        live.mediaTypesRequiringUserActionForPlayback = []
        live.preferences.isElementFullscreenEnabled = true
        if given == nil {
            live.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "cockpit")
            live.userContentController.addUserScript(WKUserScript(source: Self.bridge(role), injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        view.navigationDelegate = self
        view.uiDelegate = self
        view.allowsBackForwardNavigationGestures = role == .main || role == .side
        view.underPageBackgroundColor = Palette.night
    }

    /// Laesst sich der Hintergrund der Seite abschalten, damit das Fenster durchschimmert?
    static let glass = WKWebView.instancesRespond(to: NSSelectorFromString("_setDrawsBackground:"))

    /// Legt window.cockpitGeraet an, bevor die Seite laedt, und meldet Design und Diskret-Modus an das Programm.
    private static func bridge(_ role: Role) -> String {
        let able = role == .main || role == .side ? ["teilen", "buehne", "touchid", "diktat", "iphone"] : []
        let list = able.map { "'\($0)'" }.joined(separator: ",")
        return """
        (() => {
          if (!/^(localhost|127\\.0\\.0\\.1)$/.test(location.hostname)) return;
          const call = (typ, data = {}) => webkit.messageHandlers.cockpit.postMessage({ typ, ...data });
          window.cockpitGeraet = { name: 'mac', kann: [\(list)], randlos: \(role == .main), glas: \(role == .main && glass) };
          window.print = () => { call('drucken'); };
          const html = document.documentElement;
          const look = () => call('aussehen', { dunkel: html.dataset.theme !== 'light', diskret: html.dataset.diskret === '1' }).catch(() => {});
          new MutationObserver(look).observe(html, { attributes: true, attributeFilter: ['data-theme', 'data-diskret'] });
          addEventListener('DOMContentLoaded', look);
        })();
        """
    }

    // ---------------------------------------------------------------- Laden
    func load(_ path: String) {
        guard let url = app.url(path) else { return }
        view.load(URLRequest(url: url))
    }

    @discardableResult func run(_ script: String, _ values: [String: Any] = [:]) async -> Any? {
        do {
            return try await view.callAsyncJavaScript(script, arguments: values, in: nil, contentWorld: .page)
        } catch {
            Log.write("Seite: \(error.localizedDescription)")
            return nil
        }
    }

    // ---------------------------------------------------------------- Navigation
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url else { return .cancel }
        if action.shouldPerformDownload { return .download }
        if action.targetFrame?.isMainFrame == false { return .allow }
        if app.isOwn(url) || ["about", "blob", "data"].contains(url.scheme ?? "") {
            if action.targetFrame != nil, action.navigationType == .linkActivated, action.modifierFlags.contains(.command) {
                app.openSide(url)
                return .cancel
            }
            return action.targetFrame == nil || mayOpen(url) ? .allow : .cancel
        }
        // Fremde Seiten in den Browser, Telefonnummern an FaceTime (ruft ueber das iPhone an), Adressen an Mail
        if ["http", "https", "mailto", "tel", "sms", "facetime", "maps", "whatsapp"].contains(url.scheme ?? "") { NSWorkspace.shared.open(url) }
        return .cancel
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse) async -> WKNavigationResponsePolicy {
        let disposition = (response.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition") ?? ""
        return !response.canShowMIMEType || disposition.lowercased().hasPrefix("attachment") ? .download : .allow
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { onLoad?() }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let code = (error as NSError).code
        // Abgebrochen oder in einen Download verwandelt: kein Fehler
        if code != NSURLErrorCancelled, code != 102 { Log.write("Seite nicht geladen: \(error.localizedDescription)") }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        Log.write("Seite wurde neu geladen, weil der Anzeigeprozess beendet wurde.")
        webView.reload()
    }

    /// Links mit eigenem Fenster
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard let url = action.request.url, app.isOwn(url) || url.absoluteString == "about:blank" || url.absoluteString.isEmpty else { return nil }
        return app.newSide(configuration: configuration, size: CGSize(width: windowFeatures.width?.doubleValue ?? 1080, height: windowFeatures.height?.doubleValue ?? 780)).view
    }

    func webViewDidClose(_ webView: WKWebView) { webView.window?.close() }

    // ---------------------------------------------------------------- Dialoge
    private func alert(_ message: String, buttons: [String], field: NSTextField? = nil) async -> Bool {
        let box = NSAlert()
        box.messageText = message
        for title in buttons { box.addButton(withTitle: title) }
        if let field {
            box.accessoryView = field
            box.window.initialFirstResponder = field
        }
        if let window = view.window { return await box.beginSheetModal(for: window) == .alertFirstButtonReturn }
        return box.runModal() == .alertFirstButtonReturn
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async { _ = await alert(message, buttons: [T("OK")]) }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async -> Bool { await alert(message, buttons: [T("OK"), T("Abbrechen")]) }
    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo) async -> String? {
        let field = NSTextField(string: defaultText ?? "")
        field.frame = CGRect(x: 0, y: 0, width: 280, height: 24)
        return await alert(prompt, buttons: [T("OK"), T("Abbrechen")], field: field) ? field.stringValue : nil
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo) async -> [URL]? {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = parameters.allowsDirectories
        let answer = if let window = view.window { await panel.beginSheetModal(for: window) } else { panel.runModal() }
        return answer == .OK ? panel.urls : nil
    }

    // ---------------------------------------------------------------- Downloads
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String) async -> URL? {
        let folder = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0]
        let name = suggestedFilename.isEmpty ? "Datei" : suggestedFilename as NSString as String
        let base = (name as NSString).deletingPathExtension, ending = (name as NSString).pathExtension
        var target = folder.appendingPathComponent(name), number = 2
        while FileManager.default.fileExists(atPath: target.path) {
            target = folder.appendingPathComponent(ending.isEmpty ? "\(base) \(number)" : "\(base) \(number).\(ending)")
            number += 1
        }
        targets[ObjectIdentifier(download)] = target
        return target
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let target = targets.removeValue(forKey: ObjectIdentifier(download)) else { return }
        // Der Downloads-Stapel im Dock huepft kurz
        DistributedNotificationCenter.default().post(name: Notification.Name("com.apple.DownloadFileFinished"), object: target.path)
        Task { await run("window.cockpit?.toast({ title: titel, text: name })", ["titel": T("In „Downloads“ gespeichert"), "name": target.lastPathComponent]) }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        targets.removeValue(forKey: ObjectIdentifier(download))
        Log.write("Download: \(error.localizedDescription)")
        Task { await run("window.cockpit?.toast({ title: titel, text })", ["titel": T("Download fehlgeschlagen"), "text": error.localizedDescription]) }
    }

    // ---------------------------------------------------------------- Drucken und Vergroessern
    func printPage() {
        guard let window = view.window else { return }
        let info = NSPrintInfo.shared.copy() as? NSPrintInfo ?? NSPrintInfo.shared
        info.isVerticallyCentered = false
        let job = view.printOperation(with: info)
        // Ohne eigene Groesse druckt macOS leere Seiten
        job.view?.frame = CGRect(origin: .zero, size: info.paperSize)
        job.runModal(for: window, delegate: nil, didRun: nil, contextInfo: nil)
    }

    func zoom(_ step: CGFloat?) {
        view.pageZoom = step.map { min(2, max(0.6, ((view.pageZoom + $0) * 10).rounded() / 10)) } ?? 1
        if role == .main { UserDefaults.standard.set(Double(view.pageZoom), forKey: "groesse") }
    }

    // ---------------------------------------------------------------- Bruecke
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) async -> (Any?, String?) {
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, app.isOwn(host: origin.host, port: origin.port),
              let body = message.body as? Message, let kind = body["typ"] as? String else { return (nil, "Nicht erlaubt") }
        do {
            return (try await app.handle(kind, body, in: message.webView ?? view), nil)
        } catch {
            return (nil, error.localizedDescription)
        }
    }
}
