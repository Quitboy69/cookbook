// Das Hauptfenster: Die Seite reicht bis unter die Titelleiste, durch die Seitenleiste schimmert der Schreibtisch.
import AppKit
import SwiftUI
import WebKit

final class MainWindow: NSObject, NSWindowDelegate {
    let window: NSWindow
    let web: Web
    private let root = RootView()
    private let strip = DragStrip()
    private var cover: NSView?
    private unowned let app: AppDelegate

    init(app: AppDelegate) {
        self.app = app
        web = Web(app: app, role: .main)
        let room = NSScreen.main?.visibleFrame.size ?? CGSize(width: 1440, height: 860)
        window = NSWindow(contentRect: CGRect(x: 0, y: 0, width: min(1380, room.width - 60), height: min(900, room.height - 50)), styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
        super.init()
        window.title = "Agentur-Cockpit"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.isReleasedWhenClosed = false
        window.minSize = CGSize(width: 420, height: 520)
        window.backgroundColor = Palette.night
        window.tabbingMode = .disallowed
        window.collectionBehavior = [.fullScreenPrimary]
        window.delegate = self

        let glass = NSVisualEffectView()
        glass.material = .hudWindow
        glass.blendingMode = .behindWindow
        glass.appearance = NSAppearance(named: .darkAqua)
        // Die Seite laesst nur ihre Leiste durchscheinen (html[data-geraet=mac] in admin.css)
        if web.view.responds(to: NSSelectorFromString("_setDrawsBackground:")) { web.view.setValue(false, forKey: "drawsBackground") }
        web.view.underPageBackgroundColor = .clear
        let zoom = UserDefaults.standard.double(forKey: "groesse")
        if zoom >= 0.6, zoom <= 2 { web.view.pageZoom = zoom }
        for part in [glass, web.view, strip] {
            part.translatesAutoresizingMaskIntoConstraints = false
            root.addSubview(part)
            NSLayoutConstraint.activate([part.topAnchor.constraint(equalTo: root.topAnchor), part.leadingAnchor.constraint(equalTo: root.leadingAnchor), part.trailingAnchor.constraint(equalTo: root.trailingAnchor)])
        }
        NSLayoutConstraint.activate([glass.bottomAnchor.constraint(equalTo: root.bottomAnchor), web.view.bottomAnchor.constraint(equalTo: root.bottomAnchor), strip.heightAnchor.constraint(equalToConstant: 28)])
        root.onPhoto = { [weak app] data in app?.photo(data) }
        window.contentView = root
        window.center()
        window.setFrameAutosaveName("Hauptfenster")
    }

    func show() {
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        if cover == nil { window.makeFirstResponder(web.view) }
    }

    /// Start, Sperre oder Fehler vor die Seite legen bzw. weich ausblenden
    func setCover(_ on: Bool) {
        if on, cover == nil {
            let view = NSHostingView(rootView: CoverView(cockpit: app.cockpit, actions: app))
            view.translatesAutoresizingMaskIntoConstraints = false
            root.addSubview(view, positioned: .below, relativeTo: strip)
            NSLayoutConstraint.activate([view.topAnchor.constraint(equalTo: root.topAnchor), view.bottomAnchor.constraint(equalTo: root.bottomAnchor), view.leadingAnchor.constraint(equalTo: root.leadingAnchor), view.trailingAnchor.constraint(equalTo: root.trailingAnchor)])
            cover = view
            // Waehrend der Sperre ist die Seite wirklich weg, nicht nur verdeckt
            web.view.isHidden = app.cockpit.locked
            window.makeFirstResponder(view)
        } else if !on, let old = cover {
            cover = nil
            web.view.isHidden = false
            window.makeFirstResponder(web.view)
            NSAnimationContext.runAnimationGroup({ context in
                context.duration = 0.45
                old.animator().alphaValue = 0
            }, completionHandler: { DispatchQueue.main.async { old.removeFromSuperview() } })
        }
    }
    var isCovered: Bool { cover != nil }

    func setLook(dark: Bool) { window.appearance = NSAppearance(named: dark ? .darkAqua : .aqua) }

    /// Kamera des iPhones: Menue „Foto aufnehmen, Dokument scannen“ an dieser Stelle der Seite
    func importFromPhone(at rect: CGRect) {
        window.makeFirstResponder(root)
        let menu = NSMenu()
        let item = NSMenuItem(title: T("Vom iPhone einfügen"), action: nil, keyEquivalent: "")
        item.identifier = NSMenuItem.importFromDeviceIdentifier
        menu.addItem(item)
        menu.popUp(positioning: nil, at: CGPoint(x: rect.minX, y: rect.maxY + 6), in: web.view)
    }

    // Im Vollbild gibt es keine Fensterknoepfe: Der Streifen zum Ziehen darf dann nichts verdecken.
    func windowDidEnterFullScreen(_ notification: Notification) { strip.isHidden = true }
    func windowWillExitFullScreen(_ notification: Notification) { strip.isHidden = false }
}

/// Nimmt Fotos vom iPhone entgegen (Integrationskamera)
final class RootView: NSView, NSServicesMenuRequestor {
    var onPhoto: (Data) -> Void = { _ in }
    private static let types: [NSPasteboard.PasteboardType] = [NSPasteboard.PasteboardType("public.heic"), NSPasteboard.PasteboardType("public.jpeg"), .png, .tiff, .pdf]

    override var acceptsFirstResponder: Bool { true }
    override func validRequestor(forSendType sendType: NSPasteboard.PasteboardType?, returnType: NSPasteboard.PasteboardType?) -> Any? {
        if sendType == nil, let returnType, Self.types.contains(returnType) { return self }
        return super.validRequestor(forSendType: sendType, returnType: returnType)
    }
    func readSelection(from board: NSPasteboard) -> Bool {
        guard let type = board.availableType(from: Self.types), let data = board.data(forType: type) else { return false }
        onPhoto(data)
        return true
    }
}

/// Unsichtbarer Streifen am oberen Rand: Fenster ziehen, Doppelklick wie in den Systemeinstellungen festgelegt
final class DragStrip: NSView {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func mouseDown(with event: NSEvent) {
        guard let window else { return }
        if event.clickCount == 2 {
            if UserDefaults.standard.string(forKey: "AppleActionOnDoubleClick") == "Minimize" { window.miniaturize(nil) } else { window.zoom(nil) }
        } else {
            window.performDrag(with: event)
        }
    }
}

/// Weitere Fenster: Buchungsseite eines Betriebs, Rechnung, Bericht
final class SideWindow: NSObject, NSWindowDelegate {
    let window: NSWindow
    let web: Web
    private var title: NSKeyValueObservation?
    private let closed: (SideWindow) -> Void

    init(app: AppDelegate, configuration: WKWebViewConfiguration?, size: CGSize, closed: @escaping (SideWindow) -> Void) {
        self.closed = closed
        web = Web(app: app, role: .side, configuration: configuration)
        window = NSWindow(contentRect: CGRect(origin: .zero, size: CGSize(width: max(360, size.width), height: max(420, size.height))), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        super.init()
        window.contentView = web.view
        window.isReleasedWhenClosed = false
        window.tabbingMode = .preferred
        window.delegate = self
        window.center()
        title = web.view.observe(\.title) { [weak window] view, _ in MainActor.assumeIsolated { window?.title = view.title ?? "" } }
        window.makeKeyAndOrderFront(nil)
    }

    func windowWillClose(_ notification: Notification) { DispatchQueue.main.async { self.closed(self) } }
}
