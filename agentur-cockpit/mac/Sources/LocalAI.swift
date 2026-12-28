// Die KI des Macs (Apple Intelligence, ab macOS 26 mit Apple-Chip). Kostet nichts, und kein Text verlaesst den Mac.
import Foundation
#if canImport(FoundationModels)
import FoundationModels
#endif

enum LocalAI {
    enum State: Equatable {
        case ready
        /// Warum nicht, als Satz fuer die Einstellungen
        case missing(String)
    }

    static var state: State {
        #if canImport(FoundationModels)
        if #available(macOS 26.0, *) {
            let model = SystemLanguageModel.default
            switch model.availability {
            case .available:
                return model.supportedLanguages.contains { $0.languageCode?.identifier == "de" } ? .ready : .missing(T("Apple Intelligence spricht auf diesem Mac noch kein Deutsch."))
            case .unavailable(.appleIntelligenceNotEnabled):
                return .missing(T("Apple Intelligence ist ausgeschaltet. Einschalten: Systemeinstellungen, Apple Intelligence & Siri."))
            case .unavailable(.modelNotReady):
                return .missing(T("Apple Intelligence wird noch geladen."))
            case .unavailable(.deviceNotEligible):
                return .missing(T("Dieser Mac unterstützt Apple Intelligence nicht."))
            case .unavailable:
                return .missing(T("Apple Intelligence ist gerade nicht verfügbar."))
            }
        }
        #endif
        return .missing(T("Apple Intelligence gibt es ab macOS 26."))
    }

    static func answer(_ request: Message) async throws -> String {
        #if canImport(FoundationModels)
        if #available(macOS 26.0, *), state == .ready {
            let session = LanguageModelSession(instructions: request["system"] as? String ?? "")
            let options = GenerationOptions(temperature: request["temperature"] as? Double, maximumResponseTokens: (request["maxOutputTokens"] as? Int).map { min($0, 1400) })
            return try await session.respond(to: request["prompt"] as? String ?? "", options: options).content
        }
        #endif
        throw Failure(T("Apple Intelligence ist gerade nicht verfügbar."))
    }
}
