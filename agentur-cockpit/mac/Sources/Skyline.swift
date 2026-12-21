// Die Skyline: Jedes Fenster steht fuer einen Termin von heute. Sie ist das Zeichen in der Menueleiste,
// das Bild beim Start und der Kopf des Schnellfensters. Gezeichnet wird von unten nach oben (y zeigt nach oben).
import AppKit

struct Skyline {
    /// `rank`: als wievieltes das Fenster angeht. Verstreut, nicht von links nach rechts.
    struct Window { let frame: CGRect; var rank = 0 }
    struct House { let frame: CGRect; var windows: [Window]; let near: Bool }
    let houses: [House]

    private init(houses: [House], seed: UInt64) {
        var random = Random(seed: seed), houses = houses
        var ranks = Array(0..<houses.reduce(0) { $0 + $1.windows.count }).shuffled(using: &random)
        for h in houses.indices { for w in houses[h].windows.indices { houses[h].windows[w].rank = ranks.removeLast() } }
        self.houses = houses
    }

    /// Klein fuer die Menueleiste, von Hand auf halbe Punkte gesetzt
    static let icon: Skyline = {
        let plan: [(x: CGFloat, columns: Int, rows: Int, height: CGFloat)] = [(0, 2, 3, 9), (7, 2, 4, 14), (14, 3, 3, 10.5), (23.5, 2, 2, 7)]
        let houses = plan.map { house -> House in
            let width = CGFloat(house.columns) * 2.5 + 1
            var windows: [Window] = []
            for row in 0..<house.rows { for column in 0..<house.columns { windows.append(Window(frame: CGRect(x: house.x + 1 + CGFloat(column) * 2.5, y: house.height - 3 - CGFloat(row) * 2.75, width: 1.5, height: 1.5))) } }
            return House(frame: CGRect(x: house.x, y: 0, width: width, height: house.height), windows: windows, near: true)
        }
        return Skyline(houses: houses, seed: 7)
    }()
    static let iconSize = CGSize(width: 29.5, height: 15)

    /// Breites Stadtbild: hinten blasse Haeuser, vorne Haeuser mit Fenstern
    static func city(width: CGFloat, height: CGFloat, unit: CGFloat, seed: UInt64 = 4600) -> Skyline {
        var random = Random(seed: seed)
        var houses: [House] = []
        for near in [false, true] {
            var x: CGFloat = near ? -unit : -unit * 2.4
            while x < width {
                let columns = Int.random(in: 2...4, using: &random)
                let rows = Int.random(in: near ? 2...7 : 5...10, using: &random)
                let house = CGSize(width: (CGFloat(columns) * 1.7 + 0.7) * unit, height: min(height, (CGFloat(rows) * 1.9 + 1.1) * unit))
                var windows: [Window] = []
                if near {
                    for row in 0..<rows { for column in 0..<columns {
                        let y = house.height - (CGFloat(row) * 1.9 + 1.9) * unit
                        if y > unit * 0.4 { windows.append(Window(frame: CGRect(x: x + (0.7 + CGFloat(column) * 1.7) * unit, y: y, width: unit, height: unit * 1.1))) }
                    } }
                }
                houses.append(House(frame: CGRect(origin: CGPoint(x: x, y: 0), size: house), windows: windows, near: near))
                x += house.width + unit * CGFloat(near ? Double.random(in: 0.3...1.2, using: &random) : 0)
            }
        }
        return Skyline(houses: houses, seed: seed)
    }

    /// `lit`: wie viele Fenster leuchten. 4.5 = vier ganz, das fuenfte zur Haelfte.
    func draw(in c: CGContext, lit: Double, front: NSColor, back: NSColor = .clear, dark: NSColor? = nil, light: NSColor = Palette.gold, corner: CGFloat = 0.8) {
        for house in houses where !house.near {
            c.setFillColor(back.cgColor)
            c.fill(house.frame)
        }
        for house in houses where house.near {
            // Dunkle Fenster sind Loecher, solange keine eigene Farbe dafuer angegeben ist
            let shape = CGMutablePath()
            shape.addPath(CGPath(roundedRect: house.frame.insetBy(dx: 0, dy: -corner).offsetBy(dx: 0, dy: -corner), cornerWidth: corner, cornerHeight: corner, transform: nil))
            if dark == nil { for w in house.windows { shape.addRect(w.frame) } }
            c.addPath(shape)
            c.setFillColor(front.cgColor)
            c.fillPath(using: .evenOdd)
            for w in house.windows {
                if let dark {
                    c.setFillColor(dark.cgColor)
                    c.fill(w.frame)
                }
                let strength = min(1, lit - Double(w.rank))
                guard strength > 0 else { continue }
                c.setFillColor(light.withAlphaComponent(strength).cgColor)
                c.fill(w.frame)
            }
        }
    }

    /// Zeichen fuer die Menueleiste. Passt sich heller und dunkler Leiste an.
    static func menuBarImage(lit: Double) -> NSImage {
        let image = NSImage(size: CGSize(width: iconSize.width, height: 18), flipped: false) { _ in
            guard let c = NSGraphicsContext.current?.cgContext else { return false }
            let night = NSAppearance.currentDrawing().bestMatch(from: [.aqua, .darkAqua]) == .darkAqua
            c.translateBy(x: 0, y: 2)
            icon.draw(in: c, lit: lit, front: night ? NSColor.white.withAlphaComponent(0.42) : NSColor.black.withAlphaComponent(0.78), light: night ? Palette.gold : NSColor(hex: 0xFFC247), corner: 0.6)
            return true
        }
        image.isTemplate = false
        return image
    }
}

/// Zufall, der bei gleichem Startwert immer dasselbe liefert
nonisolated struct Random: RandomNumberGenerator {
    private var state: UInt64
    init(seed: UInt64) { state = seed }
    mutating func next() -> UInt64 {
        state &+= 0x9E37_79B9_7F4A_7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
        z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
        return z ^ (z >> 31)
    }
}
