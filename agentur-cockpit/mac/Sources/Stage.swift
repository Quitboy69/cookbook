// Die Buehne: Auf dem zweiten Bildschirm laeuft die Vorfuehrung randlos, auf dem MacBook stehen die Stichworte.
import AppKit

final class Stage: NSObject {
    private var window: NSWindow?
    private var web: Web?
    private var awake: NSObjectProtocol?
    private var watching: NSObjectProtocol?
    /// Vorfuehrung zu Ende; Seite, die danach im Hauptfenster stehen soll
    var onEnd: (String) -> Void = { _ in }
    var isOpen: Bool { window != nil }

    /// Ein Bildschirm, auf dem das Hauptfenster nicht liegt
    static func screen(besides main: NSWindow) -> NSScreen? { NSScreen.screens.first { $0 != (main.screen ?? NSScreen.main) } }

    func open(_ path: String, on screen: NSScreen, app: AppDelegate) {
        close()
        let web = Web(app: app, role: .stage)
        web.mayOpen = { [weak self] url in
            // Beenden fuehrt auf die Seite „Bereit“: Die gehoert zurueck ins Hauptfenster
            guard url.path.hasSuffix("/bereit") else { return true }
            DispatchQueue.main.async { self?.end(url.path) }
            return false
        }
        let window = KeyWindow(contentRect: screen.frame, styleMask: [.borderless], backing: .buffered, defer: false)
        window.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.mainMenuWindow)) + 1)
        window.collectionBehavior = [.fullScreenAuxiliary, .stationary]
        window.backgroundColor = Palette.night
        window.isReleasedWhenClosed = false
        window.contentView = web.view
        window.setFrame(screen.frame, display: true)
        window.alphaValue = 0
        window.orderFrontRegardless()
        NSAnimationContext.runAnimationGroup { context in
            context.duration = 0.5
            window.animator().alphaValue = 1
        }
        self.window = window
        self.web = web
        awake = ProcessInfo.processInfo.beginActivity(options: [.userInitiated, .idleDisplaySleepDisabled], reason: "Vorfuehrung")
        // Kabel abgezogen: nicht ueber dem Hauptfenster stehen bleiben
        watching = NotificationCenter.default.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { if NSScreen.screens.count < 2 { self?.end(nil) } }
        }
        web.load(path)
    }

    private func end(_ path: String?) {
        guard isOpen else { return }
        close()
        onEnd(path ?? "/admin/show")
    }

    func close() {
        window?.orderOut(nil)
        window?.contentView = nil
        window = nil
        web = nil
        if let awake { ProcessInfo.processInfo.endActivity(awake) }
        if let watching { NotificationCenter.default.removeObserver(watching) }
        awake = nil
        watching = nil
    }

    var webForTest: Web? { web }
}

final class KeyWindow: NSWindow {
    override var canBecomeKey: Bool { true }
}

/// Die Live-Stadt als Schreibtischhintergrund: Bei jeder Buchung leuchtet dort das Haus des Betriebs auf.
final class Desktop: NSObject {
    private var window: NSWindow?
    private var web: Web?
    private var watching: NSObjectProtocol?
    var isOn: Bool { window != nil }

    func show(app: AppDelegate) {
        guard window == nil, let screen = NSScreen.screens.first else { return }
        let web = Web(app: app, role: .desktop)
        let window = NSWindow(contentRect: screen.frame, styleMask: [.borderless], backing: .buffered, defer: false)
        window.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopWindow)) + 1)
        window.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle]
        window.ignoresMouseEvents = true
        window.backgroundColor = Palette.night
        window.isReleasedWhenClosed = false
        window.contentView = web.view
        window.setFrame(screen.frame, display: true)
        window.orderFrontRegardless()
        self.window = window
        self.web = web
        watching = NotificationCenter.default.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { if let screen = NSScreen.screens.first { self?.window?.setFrame(screen.frame, display: true) } }
        }
        web.load("/admin/live?schreibtisch=1")
    }

    func hide() {
        window?.orderOut(nil)
        window?.contentView = nil
        window = nil
        web = nil
        if let watching { NotificationCenter.default.removeObserver(watching) }
        watching = nil
    }

    func reload() { web?.load("/admin/live?schreibtisch=1") }
}
