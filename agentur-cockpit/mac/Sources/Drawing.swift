// Zeichnet beim Bauen das Programmsymbol und den Hintergrund des Installationsfensters:
// Agentur-Cockpit --zeichnen <Ordner>
import AppKit

enum Drawing {
    static var folder: URL? {
        guard let i = CommandLine.arguments.firstIndex(of: "--zeichnen"), CommandLine.arguments.count > i + 1 else { return nil }
        return URL(fileURLWithPath: CommandLine.arguments[i + 1])
    }

    static func run(_ folder: URL) throws {
        let icons = folder.appendingPathComponent("Symbol.iconset")
        try FileManager.default.createDirectory(at: icons, withIntermediateDirectories: true)
        for size in [16, 32, 128, 256, 512] {
            for scale in [1, 2] { try png(CGSize(width: size * scale, height: size * scale), scale: 1, to: icons.appendingPathComponent("icon_\(size)x\(size)\(scale == 2 ? "@2x" : "").png")) { icon(in: $0, side: CGFloat(size * scale)) } }
        }
        for scale in [1, 2] { try png(CGSize(width: 660, height: 420), scale: CGFloat(scale), to: folder.appendingPathComponent("fenster\(scale == 2 ? "@2x" : "").png"), installer) }
    }

    private static func png(_ size: CGSize, scale: CGFloat, to file: URL, _ draw: (CGContext) -> Void) throws {
        guard let c = CGContext(data: nil, width: Int(size.width * scale), height: Int(size.height * scale), bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { throw Failure("Kein Bild") }
        c.scaleBy(x: scale, y: scale)
        NSGraphicsContext.current = NSGraphicsContext(cgContext: c, flipped: false)
        draw(c)
        guard let image = c.makeImage() else { throw Failure("Kein Bild") }
        let data = NSBitmapImageRep(cgImage: image)
        data.size = size
        try data.representation(using: .png, properties: [:])?.write(to: file)
    }

    private static func gradient(_ colors: [NSColor], in c: CGContext, from: CGPoint, to: CGPoint) {
        guard let g = CGGradient(colorsSpace: CGColorSpace(name: CGColorSpace.sRGB), colors: colors.map(\.cgColor) as CFArray, locations: nil) else { return }
        c.drawLinearGradient(g, start: from, end: to, options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
    }

    /// Nacht ueber der Stadt, ein Bon haengt aus der Notch, das Zeichen der Marke steht darauf
    private static func icon(in c: CGContext, side: CGFloat) {
        let u = side / 1024, plate = CGRect(x: 100 * u, y: 100 * u, width: 824 * u, height: 824 * u)
        let shape = NSBezierPath(roundedRect: plate, xRadius: 185 * u, yRadius: 185 * u).cgPath
        c.saveGState()
        c.setShadow(offset: CGSize(width: 0, height: -10 * u), blur: 22 * u, color: NSColor.black.withAlphaComponent(0.32).cgColor)
        c.addPath(shape); c.setFillColor(Palette.night.cgColor); c.fillPath()
        c.restoreGState()
        c.saveGState()
        c.addPath(shape); c.clip()
        gradient([NSColor(hex: 0x1A0D38), NSColor(hex: 0x5B2A9D), NSColor(hex: 0xD1407F)], in: c, from: CGPoint(x: plate.midX, y: plate.maxY), to: CGPoint(x: plate.midX, y: plate.minY))
        // Unter 64 Punkten wuerden Haeuser nur flimmern
        if side >= 64 {
            c.saveGState()
            c.translateBy(x: plate.minX, y: plate.minY)
            Skyline.city(width: plate.width, height: 330 * u, unit: 34 * u, seed: 4604).draw(in: c, lit: 26, front: NSColor(hex: 0x1C0F3A), back: NSColor(hex: 0x3B1C6C), light: Palette.gold, corner: 3 * u)
            c.restoreGState()
        }
        // Notch
        let notch = CGRect(x: plate.midX - 190 * u, y: plate.maxY - 92 * u, width: 380 * u, height: 140 * u)
        c.addPath(NSBezierPath(roundedRect: notch, xRadius: 42 * u, yRadius: 42 * u).cgPath)
        c.setFillColor(NSColor(hex: 0x07030F).cgColor); c.fillPath()
        // Bon mit gezackter Kante
        let paper = CGRect(x: plate.midX - 150 * u, y: plate.maxY - 580 * u, width: 300 * u, height: 508 * u), teeth = 10, step = paper.width / CGFloat(teeth)
        let edge = CGMutablePath()
        edge.move(to: CGPoint(x: paper.minX, y: paper.maxY))
        edge.addLine(to: CGPoint(x: paper.minX, y: paper.minY + 18 * u))
        for i in 0..<teeth {
            edge.addLine(to: CGPoint(x: paper.minX + (CGFloat(i) + 0.5) * step, y: paper.minY - 6 * u))
            edge.addLine(to: CGPoint(x: paper.minX + CGFloat(i + 1) * step, y: paper.minY + 18 * u))
        }
        edge.addLine(to: CGPoint(x: paper.maxX, y: paper.maxY))
        edge.closeSubpath()
        c.saveGState()
        c.setShadow(offset: CGSize(width: 0, height: -14 * u), blur: 40 * u, color: NSColor(hex: 0x12071F, alpha: 0.55).cgColor)
        c.addPath(edge); c.setFillColor(Palette.paper.cgColor); c.fillPath()
        c.restoreGState()
        // Schatten der Notch auf dem Papier
        c.saveGState()
        c.addPath(edge); c.clip()
        gradient([NSColor(hex: 0x20123F, alpha: 0.34), NSColor(hex: 0x20123F, alpha: 0)], in: c, from: CGPoint(x: 0, y: paper.maxY - 18 * u), to: CGPoint(x: 0, y: paper.maxY - 74 * u))
        c.restoreGState()
        // Raute auf Verlauf
        let mark = CGRect(x: paper.midX - 82 * u, y: paper.midY - 28 * u, width: 164 * u, height: 164 * u)
        c.saveGState()
        c.addPath(NSBezierPath(roundedRect: mark, xRadius: 46 * u, yRadius: 46 * u).cgPath); c.clip()
        gradient([Palette.violet, Palette.pink], in: c, from: CGPoint(x: mark.minX, y: mark.maxY), to: CGPoint(x: mark.maxX, y: mark.minY))
        c.translateBy(x: mark.midX, y: mark.midY); c.rotate(by: .pi / 4)
        c.setFillColor(.white); c.fill(CGRect(x: -26 * u, y: -26 * u, width: 52 * u, height: 52 * u))
        c.restoreGState()
        // Zwei Zeilen Text
        c.setFillColor(Palette.ink.cgColor)
        for (i, width) in [CGFloat(184), 120].enumerated() {
            c.addPath(NSBezierPath(roundedRect: CGRect(x: paper.midX - width * u / 2, y: paper.minY + (128 - CGFloat(i) * 48) * u, width: width * u, height: 24 * u), xRadius: 12 * u, yRadius: 12 * u).cgPath)
        }
        c.fillPath()
        c.restoreGState()
    }

    /// Hintergrund des Installationsfensters: Programm links, Ordner „Programme“ rechts
    private static func installer(_ c: CGContext) {
        gradient([NSColor(hex: 0xF9F3E9), NSColor(hex: 0xEFE3FF)], in: c, from: CGPoint(x: 0, y: 420), to: CGPoint(x: 0, y: 0))
        Skyline.city(width: 660, height: 74, unit: 7, seed: 4611).draw(in: c, lit: 40, front: NSColor(hex: 0x3B2566), back: NSColor(hex: 0xC9B4EE), light: Palette.gold, corner: 1)
        func write(_ s: String, _ font: NSFont, _ color: NSColor, y: CGFloat) {
            let text = NSAttributedString(string: s, attributes: [.font: font, .foregroundColor: color])
            text.draw(at: CGPoint(x: 330 - text.size().width / 2, y: y))
        }
        write("Agentur-Cockpit", rounded(26, .bold), Palette.ink, y: 352)
        write("Auf den Ordner „Programme“ ziehen", .systemFont(ofSize: 14), Palette.inkQuiet, y: 326)
        c.setStrokeColor(Palette.violet.cgColor)
        c.setLineWidth(5); c.setLineCap(.round); c.setLineJoin(.round)
        c.move(to: CGPoint(x: 296, y: 216)); c.addLine(to: CGPoint(x: 362, y: 216))
        c.move(to: CGPoint(x: 344, y: 234)); c.addLine(to: CGPoint(x: 362, y: 216)); c.addLine(to: CGPoint(x: 344, y: 198))
        c.strokePath()
    }
}
