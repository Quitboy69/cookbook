// Sprache des Programms: Deutsch steht im Quelltext, die Uebersetzungen liegen in texte.json (aus src/i18n).
import Foundation

nonisolated enum Texts {
    /// Die Sprache, die im Cockpit gewaehlt ist
    nonisolated(unsafe) private(set) static var language = UserDefaults.standard.string(forKey: "sprache") ?? "de"
    private static let all: [String: [String: String]] = {
        guard let url = Bundle.main.url(forResource: "texte", withExtension: "json"), let data = try? Data(contentsOf: url) else { return [:] }
        return (try? JSONDecoder().decode([String: [String: String]].self, from: data)) ?? [:]
    }()

    static func use(_ code: String) -> Bool {
        guard code != language, code == "de" || all[code] != nil else { return false }
        language = code
        UserDefaults.standard.set(code, forKey: "sprache")
        return true
    }

    static func find(_ german: String) -> String { all[language]?[german] ?? german }

    static var locale: Locale { Locale(identifier: ["de": "de_AT", "en": "en_GB", "tr": "tr_TR", "bs": "bs_BA"][language] ?? "de_AT") }
}

/// Text in der gewaehlten Sprache. {0}, {1} … werden durch die Werte ersetzt.
nonisolated func T(_ german: String, _ values: CustomStringConvertible...) -> String {
    var text = Texts.find(german)
    for (i, value) in values.enumerated() { text = text.replacingOccurrences(of: "{\(i)}", with: value.description) }
    return text
}

/// Betrag aus dem Cockpit (Cent) als „39 €“ oder „39,50 €“
nonisolated func euro(_ cents: Int) -> String {
    let format = NumberFormatter()
    format.locale = Texts.locale
    format.numberStyle = .decimal
    format.minimumFractionDigits = cents % 100 == 0 ? 0 : 2
    format.maximumFractionDigits = 2
    return "\(format.string(from: NSNumber(value: Double(cents) / 100)) ?? "\(cents / 100)") €"
}
