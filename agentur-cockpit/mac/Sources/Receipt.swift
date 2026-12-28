// Ein Bon: was darauf steht und wie er aussieht.
import AppKit

struct Receipt {
    var agency: String
    var title: String
    /// Gross gedruckt, meist „heute 14:30“
    var big = ""
    var lines: [String] = []
    var cents = 0
    var amountLabel = ""
    var stamp = ""
    var color = Palette.violet
    var today = 0
    var path = "/admin"
    var kind = "buchung"
    var time = Date()

    init(agency: String, title: String) { self.agency = agency; self.title = title }

    init(_ event: Event, agency: String, today: Int, discreet: Bool) {
        self.init(agency: agency, title: event.title)
        kind = event.kind; path = event.path; time = event.at; color = event.color
        if discreet {
            lines = [T("Einzelheiten im Cockpit")]
            color = Palette.violet
            return
        }
        big = event.when
        lines = [event.what, event.shop].filter { !$0.isEmpty }
        cents = event.cents
        self.today = today
        amountLabel = kind == "zahlung" ? T("Eingegangen") : kind == "gerettet" ? T("Gerettet") : T("Umsatz")
        if kind == "gerettet" { stamp = T("Gerettet") }
    }

    /// Kurz neben der Notch: „+39 €“
    var short: String { cents > 0 ? "+\(euro(cents))" : "" }
}

func rounded(_ size: CGFloat, _ weight: NSFont.Weight) -> NSFont {
    let base = NSFont.systemFont(ofSize: size, weight: weight)
    return base.fontDescriptor.withDesign(.rounded).flatMap { NSFont(descriptor: $0, size: size) } ?? base
}

enum Paper {
    static let width: CGFloat = 252
    static let tooth: CGFloat = 5
    private static let margin: CGFloat = 20
    private static var inner: CGFloat { width - 2 * margin }

    /// Zeichnet den Bon und liefert das Bild samt Groesse in Punkten.
    static func draw(_ r: Receipt, scale: CGFloat) -> (image: CGImage, size: CGSize)? {
        var parts: [(height: CGFloat, draw: (CGFloat) -> Void)] = []
        func space(_ h: CGFloat) { parts.append((h, { _ in })) }
        func dashes() {
            parts.append((1.5, { y in
                let line = NSBezierPath()
                line.move(to: CGPoint(x: margin, y: y + 0.75)); line.line(to: CGPoint(x: width - margin, y: y + 0.75))
                line.lineWidth = 1.5
                line.setLineDash([4, 3.5], count: 2, phase: 0)
                Palette.ink.withAlphaComponent(0.3).setStroke()
                line.stroke()
            }))
        }
        func text(_ s: String, _ font: NSFont, _ color: NSColor = Palette.ink, lines: Int = 1) {
            let string = styled(s, font, color)
            let box = string.boundingRect(with: CGSize(width: inner, height: 1000), options: [.usesLineFragmentOrigin])
            let height = min(ceil(box.height), ceil(font.ascender - font.descender + font.leading) * CGFloat(lines))
            parts.append((height, { y in string.draw(with: CGRect(x: margin, y: y, width: inner, height: height), options: [.usesLineFragmentOrigin, .truncatesLastVisibleLine]) }))
        }
        func pair(_ left: String, _ leftFont: NSFont, _ right: String, _ rightFont: NSFont, _ color: NSColor) {
            let a = styled(left, leftFont, Palette.inkQuiet), b = styled(right, rightFont, color)
            let height = ceil(max(a.size().height, b.size().height)), rightWidth = ceil(b.size().width)
            parts.append((height, { y in
                a.draw(with: CGRect(x: margin, y: y + height - ceil(a.size().height) - (rightFont.pointSize - leftFont.pointSize) * 0.12, width: inner - rightWidth - 8, height: ceil(a.size().height)), options: [.usesLineFragmentOrigin, .truncatesLastVisibleLine])
                b.draw(at: CGPoint(x: width - margin - rightWidth, y: y))
            }))
        }

        let clock = DateFormatter()
        clock.dateFormat = "HH:mm"
        space(tooth + 13)
        pair(r.agency, .systemFont(ofSize: 11.5, weight: .medium), clock.string(from: r.time), .monospacedDigitSystemFont(ofSize: 11.5, weight: .medium), Palette.inkQuiet)
        space(9)
        text(r.title, rounded(18, .bold))
        space(9); dashes(); space(10)
        if !r.big.isEmpty {
            // So gross wie moeglich, aber in einer Zeile
            var font = rounded(30, .heavy)
            while styled(r.big, font, Palette.ink).size().width > inner - 4, font.pointSize > 16 { font = rounded(font.pointSize - 1, .heavy) }
            let string = styled(r.big, font, Palette.ink), height = ceil(string.size().height) + 14
            parts.append((height, { y in
                r.color.mixed(0.24, into: Palette.paper).setFill()
                NSBezierPath(roundedRect: CGRect(x: margin - 9, y: y, width: inner + 18, height: height), xRadius: 11, yRadius: 11).fill()
                string.draw(at: CGPoint(x: margin + 1, y: y + 7))
            }))
            space(10)
        }
        let beforeLines = parts.reduce(0) { $0 + $1.height }
        for (i, line) in r.lines.enumerated() {
            if i > 0 { space(2) }
            text(line, i == 0 ? .systemFont(ofSize: 15, weight: .semibold) : .systemFont(ofSize: 13), i == 0 ? Palette.ink : Palette.inkQuiet, lines: 2)
        }
        let afterLines = parts.reduce(0) { $0 + $1.height }
        if r.cents > 0 {
            space(11); dashes(); space(9)
            pair(r.amountLabel, .systemFont(ofSize: 13), euro(r.cents), rounded(24, .bold), Palette.ink)
        }
        if r.today > 0 {
            space(10); dashes(); space(10)
            pair(T("Termine heute"), .systemFont(ofSize: 12), "\(r.today)", .monospacedDigitSystemFont(ofSize: 12, weight: .semibold), Palette.ink)
            space(6)
            let perRow = Int((inner + 3) / 10.1), shown = min(r.today, perRow * 3), rows = (shown + perRow - 1) / perRow
            parts.append((CGFloat(rows) * 11 - 3, { y in
                for i in 0..<shown {
                    // Das juengste Fenster leuchtet in der Farbe des Betriebs
                    (i == shown - 1 ? r.color : NSColor(hex: 0xF0B44A)).setFill()
                    NSBezierPath(rect: CGRect(x: margin + CGFloat(i % perRow) * 10.1, y: y + CGFloat(i / perRow) * 11, width: 7, height: 8)).fill()
                }
            }))
        }
        space(15 + tooth)

        let size = CGSize(width: width, height: ceil(parts.reduce(0) { $0 + $1.height }))
        guard let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(size.width * scale), pixelsHigh: Int(size.height * scale), bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0),
              let base = NSGraphicsContext(bitmapImageRep: rep)?.cgContext else { return nil }
        NSGraphicsContext.saveGraphicsState()
        defer { NSGraphicsContext.restoreGraphicsState() }
        base.scaleBy(x: scale, y: scale)
        base.translateBy(x: 0, y: size.height)
        base.scaleBy(x: 1, y: -1)
        NSGraphicsContext.current = NSGraphicsContext(cgContext: base, flipped: true)
        NSBezierPath(cgPath: outline(size)).addClip()
        NSGradient(starting: NSColor(hex: 0xFFFAF2), ending: NSColor(hex: 0xFBEDDA))?.draw(in: CGRect(origin: .zero, size: size), angle: 90)
        // Feine Querlinien, wie sie der Druckkopf hinterlaesst
        Palette.ink.withAlphaComponent(0.022).setFill()
        for y in stride(from: 0, to: size.height, by: 3) { CGRect(x: 0, y: y, width: size.width, height: 1).fill(using: .sourceOver) }
        var y: CGFloat = 0
        for part in parts { part.draw(y); y += part.height }
        if !r.stamp.isEmpty { drawStamp(r.stamp, center: CGPoint(x: width - 62, y: (beforeLines + afterLines) / 2 + 4)) }
        return rep.cgImage.map { ($0, size) }
    }

    private static func styled(_ s: String, _ font: NSFont, _ color: NSColor) -> NSAttributedString {
        let style = NSMutableParagraphStyle()
        style.lineBreakMode = .byWordWrapping
        return NSAttributedString(string: s, attributes: [.font: font, .foregroundColor: color, .paragraphStyle: style])
    }

    private static func drawStamp(_ s: String, center: CGPoint) {
        guard let c = NSGraphicsContext.current?.cgContext else { return }
        let string = NSAttributedString(string: s.uppercased(with: Texts.locale), attributes: [.font: rounded(13, .heavy), .foregroundColor: Palette.stamp, .kern: 0.8])
        let size = string.size()
        c.saveGState()
        c.translateBy(x: center.x, y: center.y)
        c.rotate(by: -0.16)
        c.setAlpha(0.86)
        let box = NSBezierPath(roundedRect: CGRect(x: -size.width / 2 - 8, y: -size.height / 2 - 4, width: size.width + 16, height: size.height + 8), xRadius: 7, yRadius: 7)
        box.lineWidth = 2.5
        Palette.stamp.setStroke()
        box.stroke()
        string.draw(at: CGPoint(x: -size.width / 2, y: -size.height / 2))
        c.restoreGState()
    }

    /// Umriss mit Zacken oben und unten
    static func outline(_ size: CGSize) -> CGPath {
        let path = CGMutablePath(), count = Int(size.width / (tooth * 2)), step = size.width / CGFloat(count)
        path.move(to: CGPoint(x: 0, y: tooth))
        for i in 0..<count {
            path.addLine(to: CGPoint(x: (CGFloat(i) + 0.5) * step, y: 0))
            path.addLine(to: CGPoint(x: CGFloat(i + 1) * step, y: tooth))
        }
        for i in (0..<count).reversed() {
            path.addLine(to: CGPoint(x: CGFloat(i + 1) * step, y: size.height - tooth))
            path.addLine(to: CGPoint(x: (CGFloat(i) + 0.5) * step, y: size.height))
        }
        path.addLine(to: CGPoint(x: 0, y: size.height - tooth))
        path.closeSubpath()
        return path
    }
}
