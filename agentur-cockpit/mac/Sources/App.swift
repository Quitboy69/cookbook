// Das Mac-Programm: startet den Server, zeigt das Cockpit und verbindet beides mit dem, was nur ein Mac kann.
import AppKit
import Combine
import LocalAuthentication
import SwiftUI
import WebKit

protocol Actions: AnyObject {
    /// Seite im Hauptfenster oeffnen; nil = nur nach vorne holen
    func open(_ path: String?)
    func setOnline(_ on: Bool)
    func copyAddress()
    func startServer()
    func showLog()
    func shortMenu(quit: Bool) -> NSMenu
}

final class AppDelegate: NSObject, NSApplicationDelegate, NSMenuItemValidation, Actions {
    let cockpit = Cockpit()
    let server = Server()
    let printer = Printer()
    let stage = Stage()
    let desktop = Desktop()
    let dictation = Dictation()
    private(set) var main: MainWindow!
    private(set) var menuBar: MenuBar!
    private var hotKey: HotKey?
    private var preferences: NSWindow?
    private var sides: [SideWindow] = []
    private var watching: Set<AnyCancellable> = []
    private var starts: [Date] = []
    private var pageReady = false
    private var wanted: String?
    private var pendingPhoto: Data?
    private var onlineActivity: NSObjectProtocol?
    private var leftAt: Date?
    private var unlocking = false
    private var quitting = false
    private var aiState: LocalAI.State?
    private let environment = ProcessInfo.processInfo.environment

    // ---------------------------------------------------------------- Start und Ende
    func applicationDidFinishLaunching(_ notification: Notification) {
        Options.setDefaults()
        Log.write("Start, \(ProcessInfo.processInfo.operatingSystemVersionString)")
        cockpit.locked = Options.on(Options.lock)
        main = MainWindow(app: self)
        menuBar = MenuBar(cockpit: cockpit, actions: self)
        NSApp.mainMenu = mainMenu()
        NSApp.servicesProvider = self
        main.web.onLoad = { [weak self] in self?.pageLoaded() }
        main.setCover(true)
        printer.onOpen = { [weak self] path in self?.open(path) }
        stage.onEnd = { [weak self] path in
            self?.printer.paused = false
            self?.open(path)
        }
        hotKey = HotKey { [weak self] in self?.quickSearch() }
        connectServer()
        observe()
        // Beim Anmelden am Mac startet das Cockpit still in der Menueleiste
        if !startedAtLogin { main.show() }
        startServer()
        if cockpit.locked, !startedAtLogin { unlock() }
    }

    private var startedAtLogin: Bool {
        guard let event = NSAppleEventManager.shared().currentAppleEvent, event.eventID == kAEOpenApplication else { return false }
        return event.paramDescriptor(forKeyword: keyAEPropData)?.enumCodeValue == keyAELaunchedAsLogInItem
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
        open(nil)
        return false
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }
    func applicationSupportsSecureRestorableState(_ app: NSApplication) -> Bool { true }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        // Beim Herunterfahren nicht aufhalten: Dann nennt macOS einen Grund („why?“)
        let shutdown = NSAppleEventManager.shared().currentAppleEvent?.attributeDescriptor(forKeyword: 0x7768_793F) != nil
        if cockpit.isOnline, !shutdown, !quitting {
            let box = NSAlert()
            box.messageText = T("Das Cockpit ist gerade online")
            box.informativeText = T("Wenn du es beendest, sind die Buchungsseiten und die Kunden-App nicht mehr erreichbar.")
            box.addButton(withTitle: T("Im Hintergrund weiterlaufen"))
            box.addButton(withTitle: T("Trotzdem beenden"))
            box.addButton(withTitle: T("Abbrechen"))
            switch box.runModal() {
            case .alertFirstButtonReturn:
                main.window.close()
                return .terminateCancel
            case .alertSecondButtonReturn: break
            default: return .terminateCancel
            }
        }
        quitting = true
        stage.close()
        server.stop { NSApp.reply(toApplicationShouldTerminate: true) }
        return .terminateLater
    }

    // ---------------------------------------------------------------- Server
    private func connectServer() {
        server.onLog = { Log.write("Server: \($0)") }
        server.onMessage = { [weak self] kind, message in self?.receive(kind, message) }
        server.onExit = { [weak self] status, asked in
            guard let self, !asked, !self.quitting else { return }
            Log.write("Server beendet (\(status))")
            self.pageReady = false
            self.main.setCover(true)
            if case .failed = self.cockpit.phase { return }
            // Von selbst neu starten, aber nicht endlos
            self.starts = self.starts.filter { $0 > Date().addingTimeInterval(-60) }
            if self.starts.count < 4 {
                self.cockpit.phase = .starting
                after(0.6) { self.startServer() }
            } else {
                self.cockpit.phase = .failed(T("Es wurde mehrmals hintereinander beendet. Im Protokoll steht der Grund."))
            }
        }
    }

    func startServer() {
        guard !server.isRunning else { return }
        starts.append(Date())
        cockpit.phase = .starting
        let inside = Bundle.main.bundleURL.appendingPathComponent("Contents")
        let root = environment["COCKPIT_QUELLEN"].map { URL(fileURLWithPath: $0) } ?? inside.appendingPathComponent("Resources/server")
        var env = ["COCKPIT_SHELL": "mac", "PATH": "/usr/bin:/bin:/usr/sbin:/sbin", "COCKPIT_CLOUDFLARED": inside.appendingPathComponent("Helpers/cloudflared").path]
        for key in ["HOME", "USER", "LANG", "TMPDIR", "TZ", "DATA_DIR", "PORT"] { env[key] = environment[key] }
        do {
            try server.start(executable: helper("node", in: inside), arguments: ["--disable-warning=ExperimentalWarning", root.appendingPathComponent("src/desktop.js").path], environment: env)
        } catch {
            Log.write("Server startet nicht: \(error.localizedDescription)")
            cockpit.phase = .failed(error.localizedDescription)
        }
    }

    /// Blockiert macOS das mitgelieferte Programm beim zweiten Versuch immer noch, laeuft eine Kopie ausserhalb des Pakets.
    private func helper(_ name: String, in inside: URL) -> URL {
        let original = inside.appendingPathComponent("Helpers/\(name)")
        guard starts.count > 1, cockpit.port == 0, let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first?.appendingPathComponent("Agentur-Cockpit") else { return original }
        let copy = folder.appendingPathComponent(name)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try? FileManager.default.removeItem(at: copy)
        guard let data = try? Data(contentsOf: original, options: .mappedIfSafe), (try? data.write(to: copy)) != nil else { return original }
        try? FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: copy.path)
        Log.write("Starte Kopie von \(name)")
        return copy
    }

    private func receive(_ kind: String, _ message: Message) {
        switch kind {
        case "bereit":
            cockpit.port = message["port"] as? Int ?? 0
            take(message)
            cockpit.phase = .running
            server.send("kann", ["liste": ["lesen"]])
            aiState = nil
            offerAI()
            signIn(wanted ?? (cockpit.configured ? "/admin" : "/einrichtung"))
        case "stand": take(message)
        case "ereignis":
            let event = Event(message)
            cockpit.add(event)
            if Options.on(Options.receipts) { printer.show(Receipt(event, agency: cockpit.agency, today: cockpit.today, discreet: cockpit.discreet || cockpit.locked)) }
        case "fehler": cockpit.phase = .failed(message["text"] as? String ?? "")
        case "lesen": readPhoto(message)
        case "ki":
            Task {
                do { server.send("antwort", ["id": message["id"] ?? 0, "text": try await LocalAI.answer(message)]) }
                catch { server.send("antwort", ["id": message["id"] ?? 0, "fehler": error.localizedDescription]) }
            }
        default: break
        }
    }

    private func take(_ message: Message) {
        if cockpit.take(message) { NSApp.mainMenu = mainMenu() }
        NSApp.dockTile.badgeLabel = cockpit.inquiries > 0 && !cockpit.locked ? "\(cockpit.inquiries)" : nil
        // Solange Kunden buchen koennen, schlaeft der Mac nicht von selbst ein
        if cockpit.isOnline, onlineActivity == nil {
            onlineActivity = ProcessInfo.processInfo.beginActivity(options: [.idleSystemSleepDisabled, .suddenTerminationDisabled], reason: "Buchungsseiten sind online")
        } else if !cockpit.isOnline, !cockpit.isConnecting, let running = onlineActivity {
            ProcessInfo.processInfo.endActivity(running)
            onlineActivity = nil
        }
    }

    private func readPhoto(_ message: Message) {
        let id = message["id"] ?? 0
        guard let file = message["datei"] as? String, let flat = message["bild"] as? String else { return }
        Task {
            let result = await Task.detached(priority: .userInitiated) { Result { try Reader.read(file: URL(fileURLWithPath: file), flat: URL(fileURLWithPath: flat)) } }.value
            switch result {
            case .success(let pieces): server.send("antwort", ["id": id, "teile": pieces])
            case .failure(let error): server.send("antwort", ["id": id, "fehler": error.localizedDescription])
            }
        }
    }

    private func offerAI() {
        let state = LocalAI.state
        guard state != aiState else { return }
        aiState = state
        server.send("ki", ["bereit": state == .ready, "name": "Apple Intelligence"])
    }

    // ---------------------------------------------------------------- Seiten
    func url(_ path: String) -> URL? { URL(string: path, relativeTo: URL(string: "http://localhost:\(cockpit.port)"))?.absoluteURL }
    func isOwn(host: String?, port: Int?) -> Bool { (host == "localhost" || host == "127.0.0.1") && port == cockpit.port }
    func isOwn(_ url: URL) -> Bool { url.scheme == "http" && isOwn(host: url.host, port: url.port) }

    /// Der Server laeuft unter diesem Benutzerkonto: Beim Start braucht es kein Passwort, die Sperre liegt davor.
    private func signIn(_ path: String) {
        wanted = nil
        server.ask("anmelden", ["ziel": path]) { [weak self] answer in
            guard let self else { return }
            switch answer {
            case .success(let m):
                self.main.web.load(m["pfad"] as? String ?? path)
                if Options.on(Options.desktop) { after(1.5) { self.setDesktop() } }
            case .failure(let error): self.cockpit.phase = .failed(error.localizedDescription)
            }
        }
    }

    private func pageLoaded() {
        pageReady = true
        if !cockpit.locked { main.setCover(false) }
        if let photo = pendingPhoto { deliver(photo) }
    }

    func open(_ path: String?) {
        menuBar.closeQuick()
        main.show()
        if cockpit.locked {
            wanted = path ?? wanted
            return unlock()
        }
        guard let path else { return }
        if pageReady { main.web.load(path) } else { wanted = path }
    }

    func newSide(configuration: WKWebViewConfiguration?, size: CGSize) -> Web {
        let side = SideWindow(app: self, configuration: configuration, size: size) { [weak self] done in self?.sides.removeAll { $0 === done } }
        sides.append(side)
        return side.web
    }
    func openSide(_ url: URL) { newSide(configuration: nil, size: CGSize(width: 1080, height: 780)).view.load(URLRequest(url: url)) }

    /// Seite, die gerade vorne ist
    private var front: Web { sides.first { $0.window.isKeyWindow }?.web ?? main.web }

    private func quickSearch() {
        if NSApp.isActive, main.window.isKeyWindow { return NSApp.hide(nil) }
        open(nil)
        Task { await main.web.run("window.cockpit?.palette()") }
    }

    // ---------------------------------------------------------------- Anfragen der Seite (public/geraet.js)
    func handle(_ kind: String, _ body: Message, in view: WKWebView) async throws -> Any? {
        let zoom = view.pageZoom
        func number(_ key: String) -> CGFloat { CGFloat((body[key] as? NSNumber)?.doubleValue ?? 0) * zoom }
        let place = CGRect(x: number("x"), y: number("y"), width: max(1, number("width")), height: max(1, number("height")))
        switch kind {
        case "aussehen":
            guard view === main.web.view else { return nil }
            main.setLook(dark: body["dunkel"] as? Bool ?? true)
            cockpit.discreet = body["diskret"] as? Bool ?? false
        case "drucken": (sides.first { $0.web.view === view }?.web ?? main.web).printPage()
        case "teilen":
            guard let link = (body["url"] as? String).flatMap({ URL(string: $0, relativeTo: view.url)?.absoluteURL }) else { return nil }
            NSSharingServicePicker(items: [link]).show(relativeTo: place, of: view, preferredEdge: .minY)
        case "iphone": main.importFromPhone(at: place)
        case "anmelden":
            try await confirm(T("die Anmeldung im Cockpit bestätigen"))
            let answer = try await server.ask("anmelden", ["ziel": body["ziel"] as? String ?? "/admin"])
            return ["pfad": answer["pfad"] as? String ?? "/admin"]
        case "buehne":
            guard let path = body["url"] as? String, path.hasPrefix("/admin/show/") else { return nil }
            startStage(path, notes: body["stichworte"] as? String)
        case "diktat":
            if body["an"] as? Bool == false { dictation.stop(); return nil }
            let text = try await dictation.listen(language: body["sprache"] as? String ?? "de") { text in
                Task { _ = try? await view.callAsyncJavaScript("window.cockpitEmpfang?.({ typ: 'diktat', text })", arguments: ["text": text], in: nil, contentWorld: .page) }
            }
            return ["text": text]
        default: throw Failure("Unbekannt: \(kind)")
        }
        return nil
    }

    private func startStage(_ path: String, notes: String?) {
        // Solange der Kunde mitschaut, druckt kein Bon anderer Betriebe
        printer.paused = true
        if let screen = Stage.screen(besides: main.window) {
            stage.open(path, on: screen, app: self)
            if let notes, notes.hasPrefix("/fern/") { main.web.load(notes) }
        } else {
            main.web.load(path)
            if !main.window.styleMask.contains(.fullScreen) { main.window.toggleFullScreen(nil) }
            main.web.mayOpen = { [weak self] url in
                guard let self, url.path.hasSuffix("/bereit") || !url.path.hasPrefix("/admin/show/") else { return true }
                self.main.web.mayOpen = { _ in true }
                self.printer.paused = false
                if self.main.window.styleMask.contains(.fullScreen) { self.main.window.toggleFullScreen(nil) }
                return true
            }
        }
    }

    // ---------------------------------------------------------------- Fotos: iPhone, Dock, Menue
    /// Ein Foto an den Einleser der Seite geben. Kann die Seite nichts damit anfangen, fragt das Programm, wofuer es ist.
    func photo(_ data: Data) {
        Task {
            guard let jpeg = await Task.detached(operation: { Reader.jpeg(from: data) }).value else { return NSSound.beep() }
            open(nil)
            guard pageReady, !cockpit.locked else { return pendingPhoto = jpeg }
            if await main.web.run("return Boolean(document.querySelector('[data-scan]'))") as? Bool == true { return deliver(jpeg) }
            let box = NSAlert()
            box.messageText = T("Wofür ist das Foto?")
            box.informativeText = T("Der Text darauf wird erkannt und eingetragen. Du kannst alles noch ändern.")
            let choices = [(T("Neue Vorführung"), "/admin/show/neu"), (T("Neuer Lead"), "/admin/leads/neu"), (T("Neuer Kunde"), "/admin/kunden/neu")]
            for choice in choices { box.addButton(withTitle: choice.0) }
            box.addButton(withTitle: T("Abbrechen"))
            let index = await box.beginSheetModal(for: main.window).rawValue - NSApplication.ModalResponse.alertFirstButtonReturn.rawValue
            guard choices.indices.contains(index) else { return }
            pendingPhoto = jpeg
            main.web.load(choices[index].1)
        }
    }

    private func deliver(_ jpeg: Data) {
        pendingPhoto = nil
        Task {
            await main.web.run("""
                const m = await import('/assets/scan.js');
                const bytes = Uint8Array.from(atob(daten), (c) => c.charCodeAt(0));
                m.bild(new File([bytes], 'foto.jpg', { type: 'image/jpeg' }));
                """, ["daten": jpeg.base64EncodedString()])
        }
    }

    /// Bilder auf das Dock-Symbol gezogen oder mit „Oeffnen mit“
    func application(_ application: NSApplication, open urls: [URL]) {
        if let file = urls.first(where: \.isFileURL), let data = try? Data(contentsOf: file) { photo(data) }
    }

    @objc private func choosePhoto() {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.image, .pdf]
        panel.message = T("Foto oder PDF mit Preisliste, Türschild oder Visitenkarte")
        if panel.runModal() == .OK, let file = panel.url, let data = try? Data(contentsOf: file) { photo(data) }
    }

    /// Dienste-Menue in jedem Programm: markierte Adresse als Lead uebernehmen
    @objc func leadAnlegen(_ board: NSPasteboard, userData: String?, error: AutoreleasingUnsafeMutablePointer<NSString>) {
        guard let text = board.string(forType: .string), let code = String(text.prefix(1500)).addingPercentEncoding(withAllowedCharacters: .alphanumerics) else { return }
        open("/admin/leads/neu?text=\(code)")
    }

    // ---------------------------------------------------------------- Sperre
    private func confirm(_ reason: String) async throws {
        let context = LAContext()
        guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: nil) else { throw Failure(T("Dieser Mac hat kein Kennwort. Bitte melde dich mit dem Passwort des Cockpits an.")) }
        guard (try? await context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason)) == true else { throw Failure(T("Nicht bestätigt.")) }
    }

    func lock() {
        guard Options.on(Options.lock), !cockpit.locked, cockpit.configured else { return }
        cockpit.locked = true
        menuBar.closeQuick()
        main.setCover(true)
        for side in sides { side.window.close() }
        NSApp.dockTile.badgeLabel = nil
    }

    private func unlock() {
        guard cockpit.locked, !unlocking else { return }
        unlocking = true
        Task {
            defer { unlocking = false }
            // Ohne Kennwort am Mac gibt es nichts zu pruefen: Die Sperre faellt dann weg
            if LAContext().canEvaluatePolicy(.deviceOwnerAuthentication, error: nil) {
                do { try await confirm(T("das Cockpit entsperren")) } catch { return }
            }
            cockpit.locked = false
            main.web.view.isHidden = false
            if pageReady { main.setCover(false) }
            if let path = wanted, pageReady { wanted = nil; main.web.load(path) }
        }
    }

    // ---------------------------------------------------------------- Beobachten
    private func observe() {
        let center = NotificationCenter.default
        center.publisher(for: NSApplication.didBecomeActiveNotification).sink { [weak self] _ in
            guard let self else { return }
            if let left = self.leftAt, Date().timeIntervalSince(left) > 600 { self.lock() }
            self.leftAt = nil
            if self.cockpit.phase == .running { self.offerAI() }
            if self.cockpit.locked, self.main.window.isVisible { self.unlock() }
        }.store(in: &watching)
        center.publisher(for: NSApplication.didResignActiveNotification).sink { [weak self] _ in self?.leftAt = Date() }.store(in: &watching)
        DistributedNotificationCenter.default().publisher(for: Notification.Name("com.apple.screenIsLocked")).receive(on: RunLoop.main).sink { [weak self] _ in self?.lock() }.store(in: &watching)
        center.publisher(for: UserDefaults.didChangeNotification).receive(on: RunLoop.main).sink { [weak self] _ in
            guard let self else { return }
            let want = Options.on(Options.hotKey)
            if self.hotKey?.isOn != want { self.hotKey?.isOn = want }
            self.setDesktop()
        }.store(in: &watching)
        hotKey?.isOn = Options.on(Options.hotKey)
    }

    private func setDesktop() {
        let want = Options.on(Options.desktop) && cockpit.phase == .running && cockpit.configured
        if want, !desktop.isOn { desktop.show(app: self) } else if !want, desktop.isOn { desktop.hide() }
    }

    // ---------------------------------------------------------------- Menuebefehle
    func setOnline(_ on: Bool) { server.send("online", ["an": on]) }
    func copyAddress() {
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(cockpit.address, forType: .string)
    }
    @objc func showLog() { NSWorkspace.shared.open(Log.file) }

    @objc func testReceipt() {
        var receipt = Receipt(agency: cockpit.agency, title: T("Neue Buchung"))
        receipt.big = T("heute {0}", "14:30")
        receipt.lines = [T("Beispiel: Haarschnitt"), T("So kündigt sich eine Buchung an")]
        receipt.cents = 3900
        receipt.amountLabel = T("Umsatz")
        receipt.today = max(cockpit.today, 7)
        printer.show(receipt)
    }

    @objc private func showPreferences() {
        if preferences == nil {
            let window = NSWindow(contentViewController: NSHostingController(rootView: PreferencesView(cockpit: cockpit, app: self)))
            window.styleMask = [.titled, .closable]
            window.title = T("Einstellungen")
            window.isReleasedWhenClosed = false
            window.center()
            preferences = window
        }
        preferences?.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    @objc private func goto(_ item: NSMenuItem) { if let path = item.representedObject as? String { open(path) } }
    @objc private func palette() { open(nil); Task { await main.web.run("window.cockpit?.palette()") } }
    @objc private func discreet() { Task { await main.web.run("window.cockpit?.setDiscreet(!window.cockpit.discreet())") } }
    @objc private func reloadPage() { front.view.reload() }
    @objc private func goBack() { front.view.goBack() }
    @objc private func goForward() { front.view.goForward() }
    @objc private func printPage() { front.printPage() }
    @objc private func bigger() { front.zoom(0.1) }
    @objc private func smaller() { front.zoom(-0.1) }
    @objc private func normal() { front.zoom(nil) }
    @objc private func lockNow() { UserDefaults.standard.set(true, forKey: Options.lock); lock() }

    func validateMenuItem(_ item: NSMenuItem) -> Bool {
        switch item.action {
        case #selector(goBack): return front.view.canGoBack
        case #selector(goForward): return front.view.canGoForward
        case #selector(discreet):
            item.state = cockpit.discreet ? .on : .off
            return pageReady
        case #selector(palette), #selector(printPage), #selector(reloadPage): return pageReady
        default: return true
        }
    }

    // ---------------------------------------------------------------- Menues
    private func item(_ title: String, _ action: Selector?, _ key: String = "", _ modifiers: NSEvent.ModifierFlags = .command, path: String? = nil, symbol: String? = nil) -> NSMenuItem {
        let item = NSMenuItem(title: title, action: action, keyEquivalent: key)
        item.keyEquivalentModifierMask = modifiers
        item.representedObject = path
        if let symbol { item.image = NSImage(systemSymbolName: symbol, accessibilityDescription: nil) }
        if let action, responds(to: action) { item.target = self }
        return item
    }
    private func page(_ title: String, _ path: String, _ key: String = "", _ modifiers: NSEvent.ModifierFlags = .command, symbol: String? = nil) -> NSMenuItem { item(title, #selector(goto), key, modifiers, path: path, symbol: symbol) }
    private func menu(_ title: String, _ items: [NSMenuItem]) -> NSMenuItem {
        let holder = NSMenuItem(), menu = NSMenu(title: title)
        items.forEach(menu.addItem)
        holder.submenu = menu
        return holder
    }

    /// Rechtsklick auf die Skyline und auf das Dock-Symbol
    func shortMenu(quit: Bool) -> NSMenu {
        let menu = NSMenu()
        menu.addItem(page(T("Übersicht"), "/admin", symbol: "square.grid.2x2"))
        menu.addItem(page(T("Kalender"), "/admin/kalender", symbol: "calendar"))
        menu.addItem(page(T("Lead anlegen"), "/admin/leads/neu", symbol: "plus"))
        menu.addItem(page(T("Vorführung"), "/admin/show", symbol: "play.rectangle"))
        menu.addItem(page(T("Stadtpuls"), "/admin/live", symbol: "building.2"))
        if quit {
            menu.addItem(.separator())
            menu.addItem(item(T("Einstellungen …"), #selector(showPreferences), symbol: "gearshape"))
            menu.addItem(item(T("Cockpit beenden"), #selector(NSApplication.terminate(_:)), symbol: "power"))
        }
        return menu
    }
    func applicationDockMenu(_ sender: NSApplication) -> NSMenu? { shortMenu(quit: false) }

    private func mainMenu() -> NSMenu {
        let bar = NSMenu()
        let services = NSMenuItem(title: T("Dienste"), action: nil, keyEquivalent: ""), serviceMenu = NSMenu()
        services.submenu = serviceMenu
        NSApp.servicesMenu = serviceMenu
        let phone = NSMenuItem(title: T("Vom iPhone einfügen"), action: nil, keyEquivalent: "")
        phone.identifier = NSMenuItem.importFromDeviceIdentifier
        bar.addItem(menu("Agentur-Cockpit", [
            item(T("Über Agentur-Cockpit"), #selector(NSApplication.orderFrontStandardAboutPanel(_:))), .separator(),
            item(T("Einstellungen …"), #selector(showPreferences), ","), item(T("Jetzt sperren"), #selector(lockNow), "l", [.command, .control]), .separator(), services, .separator(),
            item(T("Agentur-Cockpit ausblenden"), #selector(NSApplication.hide(_:)), "h"), item(T("Andere ausblenden"), #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]), item(T("Alle einblenden"), #selector(NSApplication.unhideAllApplications(_:))), .separator(),
            item(T("Agentur-Cockpit beenden"), #selector(NSApplication.terminate(_:)), "q"),
        ]))
        bar.addItem(menu(T("Ablage"), [
            page(T("Neuer Lead"), "/admin/leads/neu", "n"), page(T("Neuer Kunde"), "/admin/kunden/neu", "N"), page(T("Neue Vorführung"), "/admin/show/neu", "n", [.command, .option]), page(T("Neues Angebot"), "/admin/angebote/neu", "n", [.command, .control]), .separator(),
            item(T("Foto oder PDF einlesen …"), #selector(choosePhoto), "o"), phone, .separator(),
            item(T("Drucken …"), #selector(printPage), "p"), .separator(), item(T("Fenster schließen"), #selector(NSWindow.performClose(_:)), "w"),
        ]))
        bar.addItem(menu(T("Bearbeiten"), [
            item(T("Widerrufen"), Selector(("undo:")), "z"), item(T("Wiederholen"), Selector(("redo:")), "Z"), .separator(),
            item(T("Ausschneiden"), #selector(NSText.cut(_:)), "x"), item(T("Kopieren"), #selector(NSText.copy(_:)), "c"), item(T("Einsetzen"), #selector(NSText.paste(_:)), "v"), item(T("Alles auswählen"), #selector(NSText.selectAll(_:)), "a"),
        ]))
        bar.addItem(menu(T("Darstellung"), [
            item(T("Neu laden"), #selector(reloadPage), "r"), .separator(), item(T("Größer"), #selector(bigger), "+"), item(T("Kleiner"), #selector(smaller), "-"), item(T("Originalgröße"), #selector(normal), "0"), .separator(),
            item(T("Diskret: Namen und Beträge verstecken"), #selector(discreet), "D"), item(T("Vollbild"), #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control]),
        ]))
        bar.addItem(menu(T("Gehe zu"), [
            item(T("Schnellsuche"), #selector(palette), "k"), .separator(), item(T("Zurück"), #selector(goBack), "["), item(T("Vorwärts"), #selector(goForward), "]"), .separator(),
            page(T("Übersicht"), "/admin", "1"), page(T("Leads"), "/admin/leads", "2"), page(T("Kunden"), "/admin/kunden", "3"), page(T("Kalender"), "/admin/kalender", "4"), page(T("Vorführung"), "/admin/show", "5"), page(T("Finanzen"), "/admin/finanzen", "6"), page(T("Stadtpuls"), "/admin/live", "7"), page(T("Online-Zugang"), "/admin/online", "8"),
        ]))
        let windows = menu(T("Fenster"), [item(T("Im Dock ablegen"), #selector(NSWindow.performMiniaturize(_:)), "m"), item(T("Zoomen"), #selector(NSWindow.performZoom(_:))), .separator(), item(T("Alle nach vorne bringen"), #selector(NSApplication.arrangeInFront(_:)))])
        bar.addItem(windows)
        NSApp.windowsMenu = windows.submenu
        let help = menu(T("Hilfe"), [item(T("Probe-Bon drucken"), #selector(testReceipt)), item(T("Protokoll zeigen"), #selector(showLog))])
        bar.addItem(help)
        NSApp.helpMenu = help.submenu
        return bar
    }
}
