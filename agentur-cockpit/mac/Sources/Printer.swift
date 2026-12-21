// Der Bondrucker in der Notch: Bei jeder Buchung wird die Notch breiter, zeigt den Betrag und druckt einen Bon.
// Macs ohne Notch bekommen denselben Drucker oben in der Mitte.
//   Maus darueber: bleibt haengen · Klick: im Cockpit oeffnen · nach unten ziehen: abreissen
import AppKit

final class Printer {
    /// Bon angeklickt: Diese Seite im Cockpit oeffnen
    var onOpen: (String) -> Void = { _ in }
    /// Waehrend einer Vorfuehrung druckt nichts: Der Kunde sieht den Bildschirm.
    var paused = false { didSet { if !paused { next() } } }
    private(set) var isBusy = false

    private var queue: [Receipt] = []
    private let panel: NSPanel
    private let view = PrinterView(frame: CGRect(x: 0, y: 0, width: 420, height: 620))

    init() {
        panel = NSPanel(contentRect: view.frame, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: true)
        panel.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.mainMenuWindow)) + 3)
        panel.collectionBehavior = [.canJoinAllSpaces, .stationary, .fullScreenAuxiliary, .ignoresCycle]
        panel.backgroundColor = .clear
        panel.isOpaque = false
        panel.hasShadow = false
        panel.hidesOnDeactivate = false
        panel.isReleasedWhenClosed = false
        panel.ignoresMouseEvents = true
        panel.animationBehavior = .none
        panel.contentView = view
        view.onOpen = { [weak self] path in self?.onOpen(path) }
        view.onDone = { [weak self] in
            self?.isBusy = false
            self?.next()
        }
    }

    func show(_ receipt: Receipt) {
        queue.append(receipt)
        // Viele auf einmal: Die letzten drei drucken, der Rest steht als Zahl darauf
        if queue.count > 4 {
            let hidden = queue.count - 3
            var sum = Receipt(agency: receipt.agency, title: T("Noch {0} weitere", hidden))
            sum.lines = [T("Alle Ereignisse stehen im Cockpit.")]
            sum.cents = queue.prefix(hidden).reduce(0) { $0 + $1.cents }
            sum.amountLabel = T("Zusammen")
            queue = [sum] + queue.suffix(3)
        }
        next()
    }

    private func next() {
        guard !isBusy, !paused, !queue.isEmpty, let screen = Notch.screen else { return }
        isBusy = true
        let receipt = queue.removeFirst()
        let notch = Notch(screen)
        panel.setFrame(CGRect(x: (notch.rect.midX - view.frame.width / 2).rounded(), y: screen.frame.maxY - view.frame.height, width: view.frame.width, height: view.frame.height), display: true)
        panel.orderFrontRegardless()
        view.print(receipt, notch: notch, scale: screen.backingScaleFactor, more: { [weak self] in !(self?.queue.isEmpty ?? true) }) { [weak self] in
            self?.panel.orderOut(nil)
        }
    }
}

/// Lage der Notch auf dem Bildschirm; ohne Notch ein gedachter Platz in der Mitte der Menueleiste
struct Notch {
    let rect: CGRect
    let real: Bool

    static var screen: NSScreen? { NSScreen.screens.first { $0.safeAreaInsets.top > 0 } ?? NSScreen.screens.first }

    init(_ screen: NSScreen) {
        let frame = screen.frame
        if let left = screen.auxiliaryTopLeftArea, let right = screen.auxiliaryTopRightArea, screen.safeAreaInsets.top > 0 {
            rect = CGRect(x: frame.minX + left.width, y: frame.maxY - screen.safeAreaInsets.top, width: frame.width - left.width - right.width, height: screen.safeAreaInsets.top)
            real = true
        } else {
            let bar = max(24, frame.maxY - screen.visibleFrame.maxY)
            rect = CGRect(x: frame.midX - 92, y: frame.maxY - bar, width: 184, height: bar)
            real = false
        }
    }
}

final class PrinterView: NSView {
    var onOpen: (String) -> Void = { _ in }
    var onDone: () -> Void = {}

    private let mouth = CAShapeLayer(), slit = CAGradientLayer(), clip = CALayer(), hinge = CALayer(), paper = CALayer(), shade = CAGradientLayer()
    private let city = CALayer(), amount = CATextLayer(), label = CATextLayer()
    private var receipt = Receipt(agency: "", title: "")
    private var notch = Notch.screen.map(Notch.init)
    private var slitY: CGFloat = 0
    private var hanging = false, held = false
    private var hangUntil = Date.distantPast
    private var timer: Timer?
    private var grab: CGPoint?
    private var pulled: CGFloat = 0
    private var hideWindow: () -> Void = {}
    private var hasMore: () -> Bool = { false }
    private var still: Bool { NSWorkspace.shared.accessibilityDisplayShouldReduceMotion }
    private static let sideWidth: CGFloat = 74, lip: CGFloat = 13, hangTime = 6.0

    override init(frame: NSRect) {
        super.init(frame: frame)
        let root = CALayer()
        layer = root
        wantsLayer = true
        mouth.fillColor = .black
        mouth.shadowColor = .black
        mouth.shadowOpacity = 0
        mouth.shadowRadius = 14
        mouth.shadowOffset = CGSize(width: 0, height: -5)
        slit.colors = [Palette.violet.cgColor, Palette.pink.cgColor, NSColor(hex: 0xFFB36B).cgColor]
        slit.startPoint = CGPoint(x: 0, y: 0.5); slit.endPoint = CGPoint(x: 1, y: 0.5)
        slit.cornerRadius = 1.5
        slit.shadowColor = Palette.pink.cgColor
        slit.shadowRadius = 7; slit.shadowOpacity = 1; slit.shadowOffset = .zero
        slit.opacity = 0
        clip.masksToBounds = true
        var depth = CATransform3DIdentity
        depth.m34 = -1 / 620
        clip.sublayerTransform = depth
        root.sublayerTransform = depth
        paper.anchorPoint = CGPoint(x: 0.5, y: 1)
        paper.shadowColor = .black
        paper.shadowOpacity = 0.34; paper.shadowRadius = 13; paper.shadowOffset = CGSize(width: 0, height: -7)
        shade.colors = [NSColor.black.withAlphaComponent(0.5).cgColor, NSColor.black.withAlphaComponent(0.12).cgColor, NSColor.clear.cgColor]
        shade.locations = [0, 0.35, 1]
        shade.startPoint = CGPoint(x: 0.5, y: 1); shade.endPoint = CGPoint(x: 0.5, y: 0)
        amount.alignmentMode = .center
        amount.foregroundColor = Palette.good.cgColor
        label.alignmentMode = .center
        label.foregroundColor = Palette.text.cgColor
        label.truncationMode = .end
        for l in [city, amount, label] { l.opacity = 0 }
        hinge.addSublayer(paper)
        clip.addSublayer(hinge)
        clip.addSublayer(shade)
        for l in [clip, mouth, slit, city, amount, label] { root.addSublayer(l) }
        // Nur bewegen, was wir ausdruecklich bewegen
        let calm: [String: CAAction] = ["position": NSNull(), "bounds": NSNull(), "contents": NSNull(), "path": NSNull(), "opacity": NSNull(), "transform": NSNull(), "hidden": NSNull(), "string": NSNull()]
        for l in [mouth, slit, clip, hinge, paper, shade, city, amount, label] { l.actions = calm }
    }
    @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }

    // ---------------------------------------------------------------- Ablauf
    func print(_ r: Receipt, notch: Notch, scale: CGFloat, more: @escaping () -> Bool, hide: @escaping () -> Void) {
        guard let drawn = Paper.draw(r, scale: max(2, scale)) else { return onDone() }
        receipt = r
        self.notch = notch
        hasMore = more
        hideWindow = hide
        let top = bounds.height, mid = bounds.midX
        let open = mouth.path == nil
        slitY = top - notch.rect.height - Self.lip + 6
        let mouthWidth = notch.rect.width + 2 * Self.sideWidth

        CATransaction.begin()
        CATransaction.setDisableActions(true)
        for l in [city, amount, label, paper] { l.contentsScale = max(2, scale) }
        slit.bounds = CGRect(x: 0, y: 0, width: Paper.width + 14, height: 3)
        slit.position = CGPoint(x: mid, y: slitY)
        clip.frame = CGRect(x: 0, y: 0, width: bounds.width, height: slitY)
        hinge.bounds = clip.bounds
        hinge.anchorPoint = CGPoint(x: 0.5, y: 1)
        hinge.position = CGPoint(x: clip.bounds.midX, y: clip.bounds.maxY)
        shade.frame = CGRect(x: mid - Paper.width / 2, y: slitY - 40, width: Paper.width, height: 40)
        shade.opacity = 0
        paper.contents = drawn.image
        paper.bounds = CGRect(origin: .zero, size: drawn.size)
        paper.shadowPath = CGPath(rect: CGRect(origin: .zero, size: drawn.size).insetBy(dx: 3, dy: 6), transform: nil)
        paper.position = CGPoint(x: mid, y: slitY + drawn.size.height)
        paper.opacity = 1
        paper.transform = CATransform3DIdentity
        layoutSides(r, notch: notch, mouthWidth: mouthWidth, top: top, scale: max(2, scale))
        CATransaction.commit()

        if open { openMouth(width: mouthWidth, notch: notch) }
        fade(slit, to: 1, after: open ? 0.22 : 0)
        for l in [city, amount, label] { fade(l, to: 1, after: open ? 0.2 : 0) }
        if Options.on(Options.sound), open { Sounds.shared.chime(r.kind) }
        after(open ? 0.42 : 0.1) { self.feed(drawn.size) }
    }

    private func feed(_ size: CGSize) {
        let out = CGPoint(x: bounds.midX, y: slitY + 3)
        fade(shade, to: 1, after: 0.1)
        if still {
            paper.position = out
            fade(paper, from: 0, to: 1)
            return hang(size)
        }
        let feed = Feed(height: size.height - 3)
        let move = CAKeyframeAnimation(keyPath: "position.y")
        move.values = feed.lengths.map { slitY + size.height - $0 }
        move.keyTimes = feed.times.map { NSNumber(value: $0 / feed.duration) }
        move.duration = feed.duration
        paper.position = out
        paper.add(move, forKey: "druck")
        // Das Papier woelbt sich beim Herauskommen leicht nach vorne
        let bend = CABasicAnimation(keyPath: "transform.rotation.x")
        bend.fromValue = 0.42; bend.toValue = 0.1
        bend.duration = feed.duration
        bend.fillMode = .forwards
        bend.isRemovedOnCompletion = false
        hinge.add(bend, forKey: "woelbung")
        if Options.on(Options.sound) { Sounds.shared.printing(feed) }
        after(feed.duration) { self.hang(size) }
    }

    /// Der Bon haengt, pendelt aus und laesst sich anfassen.
    private func hang(_ size: CGSize) {
        hinge.removeAnimation(forKey: "woelbung")
        if !still {
            sway(hinge, "transform.rotation.x", from: 0.1, frequency: 7.5)
            sway(hinge, "transform.rotation.z", from: 0.011, frequency: 5.5)
        }
        hanging = true
        held = false
        pulled = 0
        hangUntil = Date().addingTimeInterval(hasMore() ? 2.2 : Self.hangTime)
        timer = every(1 / 20) { [weak self] _ in self?.watch() }
    }

    /// Nur der Bon selbst faengt Mausklicks ab, daneben bleibt alles bedienbar.
    private func watch() {
        guard hanging, let window else { return }
        let mouse = convert(window.convertPoint(fromScreen: NSEvent.mouseLocation), from: nil)
        let over = paper.frame.insetBy(dx: -4, dy: -4).contains(mouse) && mouse.y < slitY
        window.ignoresMouseEvents = !over && grab == nil
        if over != held {
            held = over
            if over { NSCursor.pointingHand.set() } else { NSCursor.arrow.set() }
        }
        if held || grab != nil { hangUntil = max(hangUntil, Date().addingTimeInterval(1.4)) }
        else if Date() > hangUntil { tear() }
    }

    private func tear(byHand: Bool = false) {
        guard hanging else { return }
        hanging = false
        timer?.invalidate()
        grab = nil
        window?.ignoresMouseEvents = true
        if held { NSCursor.arrow.set() }
        if Options.on(Options.sound) { Sounds.shared.tearing() }
        fade(shade, to: 0)
        fade(slit, to: hasMore() ? 1 : 0)
        let duration = 0.95
        if still {
            fade(paper, to: 0)
        } else {
            // Ab hier faellt eine Kopie; am Schlitz kann schon der naechste Bon kommen
            let falling = CALayer(), start = paper.position, side: CGFloat = byHand ? 10 : 34
            falling.contents = paper.contents
            falling.contentsScale = paper.contentsScale
            falling.anchorPoint = paper.anchorPoint
            falling.bounds = paper.bounds
            falling.position = start
            falling.shadowColor = paper.shadowColor; falling.shadowOpacity = paper.shadowOpacity; falling.shadowRadius = paper.shadowRadius
            falling.shadowOffset = paper.shadowOffset; falling.shadowPath = paper.shadowPath
            layer?.insertSublayer(falling, below: mouth)
            paper.opacity = 0
            let fall = CAKeyframeAnimation(keyPath: "position")
            let steps = 24
            fall.values = (0...steps).map { i -> CGPoint in
                let t = CGFloat(i) / CGFloat(steps) * CGFloat(duration)
                return CGPoint(x: start.x + sin(t * 4.4) * side, y: start.y - (byHand ? 260 : 20) * t - 1180 * t * t)
            }
            fall.duration = duration
            let turn = CAKeyframeAnimation(keyPath: "transform.rotation.z")
            turn.values = [0, 0.05, 0.12, 0.05, -0.1]
            turn.duration = duration
            let flutter = CAKeyframeAnimation(keyPath: "transform.rotation.x")
            flutter.values = [0, 0.35, -0.3, 0.5]
            flutter.duration = duration
            let vanish = CAKeyframeAnimation(keyPath: "opacity")
            vanish.values = [1, 1, 0]; vanish.keyTimes = [0, 0.5, 1]
            vanish.duration = duration
            falling.opacity = 0
            for (i, a) in [fall, turn, flutter, vanish].enumerated() { falling.add(a, forKey: "fallen\(i)") }
            after(duration) { falling.removeFromSuperlayer() }
        }
        let more = hasMore()
        if !more { after(0.3) { self.closeMouth() } }
        after(more ? 0.4 : duration + 0.1) {
            if !self.hasMore() {
                self.mouth.path = nil
                self.hideWindow()
            }
            self.onDone()
        }
    }

    // ---------------------------------------------------------------- Maus
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func mouseDown(with event: NSEvent) { if hanging { grab = event.locationInWindow; pulled = 0 } }
    override func mouseDragged(with event: NSEvent) {
        guard hanging, let grab else { return }
        pulled = max(0, grab.y - event.locationInWindow.y)
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        // Das Papier gibt erst nach und reisst dann
        paper.position.y = slitY + 3 - 34 * (1 - exp(-pulled / 60))
        CATransaction.commit()
        if pulled > 62 {
            NSHapticFeedbackManager.defaultPerformer.perform(.levelChange, performanceTime: .now)
            tear(byHand: true)
        }
    }
    override func mouseUp(with event: NSEvent) {
        guard hanging, grab != nil else { return }
        grab = nil
        if pulled < 5 {
            onOpen(receipt.path)
            return tear()
        }
        let back = CASpringAnimation(keyPath: "position.y")
        back.fromValue = paper.position.y
        back.stiffness = 260; back.damping = 14
        back.duration = back.settlingDuration
        paper.position.y = slitY + 3
        paper.add(back, forKey: "zurueck")
    }

    // ---------------------------------------------------------------- Bausteine
    private func openMouth(width: CGFloat, notch: Notch) {
        let start = shape(width: notch.rect.width, height: notch.real ? notch.rect.height : 0.5, ear: 0.01, radius: notch.real ? 9 : 0.2)
        let end = shape(width: width, height: notch.rect.height + Self.lip, ear: 9, radius: 19)
        mouth.path = end
        mouth.shadowOpacity = 0.3
        guard !still else { return fade(mouth, from: 0, to: 1) }
        let grow = CASpringAnimation(keyPath: "path")
        grow.fromValue = start; grow.toValue = end
        grow.stiffness = 230; grow.damping = 19
        grow.duration = grow.settlingDuration
        mouth.add(grow, forKey: "auf")
    }

    private func closeMouth() {
        guard let notch else { return }
        let end = shape(width: notch.rect.width, height: notch.real ? notch.rect.height : 0.5, ear: 0.01, radius: notch.real ? 9 : 0.2)
        for l in [city, amount, label] { fade(l, to: 0) }
        mouth.shadowOpacity = 0
        let shrink = CABasicAnimation(keyPath: "path")
        shrink.fromValue = mouth.path; shrink.toValue = end
        shrink.duration = still ? 0 : 0.34
        shrink.timingFunction = CAMediaTimingFunction(controlPoints: 0.5, 0, 0.2, 1)
        mouth.path = end
        mouth.add(shrink, forKey: "zu")
    }

    /// Links die Skyline mit den Terminen von heute, rechts der Betrag. Ohne Notch steht dazwischen der Titel.
    private func layoutSides(_ r: Receipt, notch: Notch, mouthWidth: CGFloat, top: CGFloat, scale: CGFloat) {
        let middle = top - notch.rect.height / 2, left = bounds.midX - mouthWidth / 2
        let size = Skyline.iconSize
        if let c = CGContext(data: nil, width: Int(size.width * scale), height: Int(size.height * scale), bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) {
            c.scaleBy(x: scale, y: scale)
            Skyline.icon.draw(in: c, lit: Double(r.today), front: NSColor.white.withAlphaComponent(0.34), corner: 0.6)
            city.contents = c.makeImage()
        }
        city.bounds = CGRect(origin: .zero, size: size)
        city.position = CGPoint(x: left + Self.sideWidth / 2 + 3, y: middle)
        func set(_ l: CATextLayer, _ text: String, _ font: NSFont, x: CGFloat, width: CGFloat) {
            l.font = font
            l.fontSize = font.pointSize
            l.string = text
            let height = ceil(font.ascender - font.descender)
            l.frame = CGRect(x: x, y: (middle - height / 2).rounded(), width: width, height: height)
        }
        set(amount, r.short, rounded(13, .bold), x: left + mouthWidth - Self.sideWidth, width: Self.sideWidth - 6)
        set(label, notch.real ? "" : r.title, rounded(13, .semibold), x: left + Self.sideWidth, width: mouthWidth - 2 * Self.sideWidth)
    }

    /// Form der Notch: oben buendig mit dem Bildschirmrand, aussen ausgerundet, unten abgerundet
    private func shape(width: CGFloat, height: CGFloat, ear: CGFloat, radius: CGFloat) -> CGPath {
        let top = bounds.height, l = bounds.midX - width / 2, r = bounds.midX + width / 2, bottom = top - height
        let p = CGMutablePath()
        p.move(to: CGPoint(x: l - ear, y: top + 1))
        p.addLine(to: CGPoint(x: l - ear, y: top))
        p.addQuadCurve(to: CGPoint(x: l, y: top - ear), control: CGPoint(x: l, y: top))
        p.addLine(to: CGPoint(x: l, y: bottom + radius))
        p.addQuadCurve(to: CGPoint(x: l + radius, y: bottom), control: CGPoint(x: l, y: bottom))
        p.addLine(to: CGPoint(x: r - radius, y: bottom))
        p.addQuadCurve(to: CGPoint(x: r, y: bottom + radius), control: CGPoint(x: r, y: bottom))
        p.addLine(to: CGPoint(x: r, y: top - ear))
        p.addQuadCurve(to: CGPoint(x: r + ear, y: top), control: CGPoint(x: r, y: top))
        p.addLine(to: CGPoint(x: r + ear, y: top + 1))
        p.closeSubpath()
        return p
    }

    private func fade(_ l: CALayer, from: Float? = nil, to: Float, after delay: Double = 0) {
        let a = CABasicAnimation(keyPath: "opacity")
        a.fromValue = from ?? l.presentation()?.opacity ?? l.opacity
        a.toValue = to
        a.duration = 0.22
        a.beginTime = CACurrentMediaTime() + delay
        a.fillMode = .backwards
        l.opacity = to
        l.add(a, forKey: "blende")
    }

    private func sway(_ l: CALayer, _ key: String, from: Double, frequency: Double) {
        let a = CAKeyframeAnimation(keyPath: key)
        a.values = (0...60).map { i in from * exp(-Double(i) / 60 * 4.2) * cos(Double(i) / 60 * 2.6 * frequency) }
        a.duration = 2.6
        l.add(a, forKey: key)
    }
}
