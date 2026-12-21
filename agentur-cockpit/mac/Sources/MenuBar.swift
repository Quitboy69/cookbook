// Die Skyline in der Menueleiste: ein leuchtendes Fenster je Termin. Kommt eine Buchung, geht ein Licht an.
// Ein Klick oeffnet das Schnellfenster, ein Rechtsklick das Menue.
import AppKit
import Combine
import SwiftUI

final class MenuBar: NSObject {
    private let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    private let cockpit: Cockpit
    private let actions: Actions
    private var watching: Set<AnyCancellable> = []
    private var lit = 0.0
    private var frames: [Double] = []
    private var timer: Timer?
    private lazy var quick = QuickWindow(cockpit: cockpit, actions: actions)

    init(cockpit: Cockpit, actions: Actions) {
        self.cockpit = cockpit
        self.actions = actions
        super.init()
        item.autosaveName = "Agentur-Cockpit"
        item.button?.target = self
        item.button?.action = #selector(clicked)
        item.button?.sendAction(on: [.leftMouseUp, .rightMouseUp])
        item.button?.imagePosition = .imageLeft
        item.button?.font = .monospacedDigitSystemFont(ofSize: 12, weight: .semibold)
        show()
        cockpit.$today.combineLatest(cockpit.$done).removeDuplicates { $0 == $1 }.receive(on: RunLoop.main).sink { [weak self] today, _ in self?.light(up: today) }.store(in: &watching)
        cockpit.$locked.receive(on: RunLoop.main).sink { [weak self] _ in self?.show() }.store(in: &watching)
        NotificationCenter.default.publisher(for: UserDefaults.didChangeNotification).receive(on: RunLoop.main).sink { [weak self] _ in self?.show() }.store(in: &watching)
    }

    private func light(up count: Int) {
        let target = Double(count)
        timer?.invalidate()
        if count > Int(lit), target - lit <= 3 {
            // Das neue Licht flackert kurz wie eine Leuchtstoffroehre
            frames = [0.7, 0.1, 0.9, 0.2, 0.2, 1, 0.5].map { target - 1 + $0 } + [target]
        } else {
            let from = lit
            frames = (1...12).map { from + (target - from) * Double($0) / 12 }
        }
        timer = every(0.07) { [weak self] timer in
            guard let self, !self.frames.isEmpty else { return timer.invalidate() }
            self.lit = self.frames.removeFirst()
            self.show()
        }
    }

    private func show() {
        guard let button = item.button else { return }
        button.image = Skyline.menuBarImage(lit: lit)
        button.title = Options.on(Options.number) && cockpit.today > 0 && !cockpit.locked ? " \(cockpit.today)" : ""
        button.toolTip = cockpit.locked ? T("Agentur-Cockpit ist gesperrt") : T("Heute {0} Termine, {1} davon vorbei", cockpit.today, cockpit.done)
        button.setAccessibilityLabel(button.toolTip)
    }

    @objc private func clicked() {
        guard let button = item.button else { return }
        if NSApp.currentEvent?.type == .rightMouseUp || NSApp.currentEvent?.modifierFlags.contains(.control) == true {
            quick.hide()
            item.menu = actions.shortMenu(quit: true)
            button.performClick(nil)
            item.menu = nil
            return
        }
        quick.toggle(below: button)
    }

    func openQuick() { if let button = item.button { quick.show(below: button) } }
    func closeQuick() { quick.hide() }
    var quickWindow: NSWindow { quick.window }
    /// Lage des Zeichens, fuer den Selbsttest
    var frame: CGRect { item.button?.window?.frame ?? .zero }
}

/// Schnellfenster unter der Menueleiste
final class QuickWindow: NSObject {
    let window: NSPanel
    private let cockpit: Cockpit
    private let actions: Actions
    private var outside: Any?
    private var inside: Any?
    private var closedAt = Date.distantPast

    init(cockpit: Cockpit, actions: Actions) {
        self.cockpit = cockpit
        self.actions = actions
        window = KeyPanel(contentRect: CGRect(x: 0, y: 0, width: 348, height: 400), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: true)
        super.init()
        window.level = .popUpMenu
        window.isOpaque = false
        window.backgroundColor = .clear
        window.hasShadow = true
        window.hidesOnDeactivate = false
        window.isReleasedWhenClosed = false
        window.animationBehavior = .utilityWindow
        window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle]
        window.appearance = NSAppearance(named: .darkAqua)
    }

    func toggle(below button: NSView) {
        // Der Klick auf das Zeichen hat das Fenster eben erst geschlossen
        if window.isVisible || Date().timeIntervalSince(closedAt) < 0.25 { return hide() }
        show(below: button)
    }

    func show(below button: NSView) {
        guard let anchor = button.window?.frame, let screen = button.window?.screen ?? NSScreen.main else { return }
        let host = NSHostingView(rootView: QuickView(cockpit: cockpit, actions: actions, opened: Date()))
        let size = host.fittingSize
        window.contentView = Glass.view(around: host, radius: 24)
        let x = min(max(anchor.midX - size.width / 2, screen.visibleFrame.minX + 8), screen.visibleFrame.maxX - size.width - 8)
        window.setFrame(CGRect(x: x, y: anchor.minY - size.height - 7, width: size.width, height: size.height), display: true)
        window.makeKeyAndOrderFront(nil)
        outside = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) { [weak self] _ in self?.hide() }
        inside = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown, .keyDown]) { [weak self] event in
            guard let self else { return event }
            if event.type == .keyDown ? event.keyCode == 53 : event.window !== self.window { self.hide() }
            return event
        }
    }

    func hide() {
        guard window.isVisible else { return }
        closedAt = Date()
        window.orderOut(nil)
        window.contentView = nil
        for monitor in [outside, inside] { if let monitor { NSEvent.removeMonitor(monitor) } }
        outside = nil
        inside = nil
    }
}

/// Randloses Fenster, das trotzdem Tastatureingaben annimmt
final class KeyPanel: NSPanel {
    override var canBecomeKey: Bool { true }
}

enum Glass {
    /// Glas wie im System: ab macOS 26 das neue, davor die bewaehrte Unschaerfe
    static func view(around content: NSView, radius: CGFloat) -> NSView {
        if #available(macOS 26.0, *) {
            let glass = NSGlassEffectView()
            glass.cornerRadius = radius
            glass.tintColor = Palette.night.withAlphaComponent(0.55)
            glass.contentView = content
            return glass
        }
        let blur = NSVisualEffectView()
        blur.material = .hudWindow
        blur.blendingMode = .behindWindow
        blur.state = .active
        blur.wantsLayer = true
        blur.layer?.cornerRadius = radius
        blur.layer?.cornerCurve = .continuous
        blur.layer?.masksToBounds = true
        content.translatesAutoresizingMaskIntoConstraints = false
        blur.addSubview(content)
        NSLayoutConstraint.activate([content.topAnchor.constraint(equalTo: blur.topAnchor), content.bottomAnchor.constraint(equalTo: blur.bottomAnchor), content.leadingAnchor.constraint(equalTo: blur.leadingAnchor), content.trailingAnchor.constraint(equalTo: blur.trailingAnchor)])
        return blur
    }
}
