// Was das Programm gerade weiss: Zahlen von heute, letzte Ereignisse, Online-Zugang, eigene Einstellungen.
import AppKit
import Combine

extension NSColor {
    convenience init(hex: UInt32, alpha: CGFloat = 1) {
        self.init(srgbRed: CGFloat((hex >> 16) & 255) / 255, green: CGFloat((hex >> 8) & 255) / 255, blue: CGFloat(hex & 255) / 255, alpha: alpha)
    }
    /// „#8b5cf6“ aus dem Cockpit
    static func brand(_ text: String) -> NSColor {
        let digits = text.hasPrefix("#") ? String(text.dropFirst()) : text
        guard digits.count == 6, let value = UInt32(digits, radix: 16) else { return NSColor(hex: 0x8B5CF6) }
        return NSColor(hex: value)
    }
    func mixed(_ share: CGFloat, into base: NSColor) -> NSColor { base.blended(withFraction: share, of: self) ?? base }
}

/// Farben der Nachtstadt, dieselben wie im Cockpit
enum Palette {
    static let night = NSColor(hex: 0x0D0719), dusk = NSColor(hex: 0x2B1547), text = NSColor(hex: 0xF4EFFF), quiet = NSColor(hex: 0xBBAEE0)
    static let violet = NSColor(hex: 0x8B5CF6), pink = NSColor(hex: 0xDB2777), gold = NSColor(hex: 0xFFD28A), good = NSColor(hex: 0x3FE0A5)
    static let paper = NSColor(hex: 0xFFF6EA), ink = NSColor(hex: 0x20123F), inkQuiet = NSColor(hex: 0x5B4B7C), stamp = NSColor(hex: 0xC2185B)
}

struct Event: Identifiable {
    let id = UUID()
    let kind: String, title: String, what: String, when: String, text: String, shop: String, path: String
    let cents: Int
    let color: NSColor
    let at = Date()

    init(_ m: Message) {
        func text(_ key: String) -> String { m[key] as? String ?? "" }
        kind = text("art"); title = text("titel"); what = text("was"); when = text("wann"); self.text = text("text"); shop = text("betrieb")
        path = text("pfad").isEmpty ? "/admin" : text("pfad")
        cents = m["betrag"] as? Int ?? 0
        color = .brand(text("farbe"))
    }
}

struct NextVisit: Equatable { let time: String, service: String, shop: String }

final class Cockpit: ObservableObject {
    enum Phase: Equatable { case starting, running, failed(String) }

    @Published var phase = Phase.starting
    @Published var today = 0
    @Published var done = 0
    @Published var booked = 0
    @Published var rescued = 0
    @Published var shops = 0
    @Published var inquiries = 0
    @Published var next: NextVisit?
    @Published var online = "aus"
    @Published var address = ""
    @Published var agency = "Agentur-Cockpit"
    @Published var configured = false
    @Published var events: [Event] = []
    @Published var discreet = false
    @Published var locked = false
    var port = 0

    var isOnline: Bool { online == "online" }
    var isConnecting: Bool { online == "laedt" || online == "verbindet" }

    /// Neuer Stand vom Server. Rueckgabe: Die Sprache hat gewechselt.
    func take(_ m: Message) -> Bool {
        func number(_ key: String) -> Int { m[key] as? Int ?? 0 }
        today = number("heute"); done = number("erledigt"); booked = number("gebucht"); rescued = number("gerettet")
        shops = number("betriebe"); inquiries = number("anfragen")
        if let n = m["naechster"] as? Message { next = NextVisit(time: n["zeit"] as? String ?? "", service: n["leistung"] as? String ?? "", shop: n["betrieb"] as? String ?? "") } else { next = nil }
        online = m["online"] as? String ?? "aus"
        address = m["adresse"] as? String ?? ""
        if let name = m["agentur"] as? String, !name.isEmpty { agency = name }
        configured = m["eingerichtet"] as? Bool ?? false
        return Texts.use(m["sprache"] as? String ?? "de")
    }

    func add(_ event: Event) {
        events.insert(event, at: 0)
        if events.count > 12 { events.removeLast() }
    }
}

/// Eigene Einstellungen des Programms (nur auf diesem Mac)
enum Options {
    static let receipts = "bons", sound = "druckton", number = "zahl", lock = "sperre", hotKey = "kurzbefehl", desktop = "schreibtisch"
    static func setDefaults() {
        UserDefaults.standard.register(defaults: [receipts: true, sound: true, number: true, lock: false, hotKey: true, desktop: false])
    }
    static func on(_ key: String) -> Bool { UserDefaults.standard.bool(forKey: key) }
}

/// Ordner fuer das Protokoll des Programms
enum Log {
    static let file: URL = {
        let folder = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Logs/Agentur-Cockpit")
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        return folder.appendingPathComponent("Protokoll.txt")
    }()
    private static let stamp: DateFormatter = {
        let f = DateFormatter()
        f.dateFormat = "yyyy-MM-dd HH:mm:ss"
        return f
    }()

    static func write(_ line: String) {
        let text = "\(stamp.string(from: Date()))  \(line)\n"
        if ProcessInfo.processInfo.environment["COCKPIT_LAUT"] != nil { FileHandle.standardError.write(Data(text.utf8)) }
        // Nicht endlos wachsen lassen
        if let size = try? FileManager.default.attributesOfItem(atPath: file.path)[.size] as? Int, size > 2_000_000 { try? FileManager.default.removeItem(at: file) }
        guard let handle = try? FileHandle(forWritingTo: file) else { return (try? Data(text.utf8).write(to: file)) ?? () }
        defer { try? handle.close() }
        _ = try? handle.seekToEnd()
        try? handle.write(contentsOf: Data(text.utf8))
    }
}
