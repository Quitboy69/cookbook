// Sprechen statt tippen. Der Ton wird nur auf diesem Mac verarbeitet, nie auf Servern von Apple.
// Ab macOS 26 mit der neuen Spracherkennung (laedt die Sprache beim ersten Mal nach), davor mit der bisherigen.
@preconcurrency import AVFoundation
import Speech

final class Dictation {
    private var finish: (() -> Void)?
    var isRunning: Bool { finish != nil }

    /// Hoert zu, bis `stop()` kommt, und liefert dann den ganzen Text. `heard` bekommt laufend den Zwischenstand.
    func listen(language: String, heard: @escaping (String) -> Void) async throws -> String {
        guard finish == nil else { throw Failure(T("Das Diktat läuft schon.")) }
        let (stopped, signal) = AsyncStream<Void>.makeStream()
        finish = { signal.finish() }
        defer { finish = nil }
        guard await AVCaptureDevice.requestAccess(for: .audio) else {
            throw Failure(T("Das Mikrofon ist gesperrt. Freigeben: Systemeinstellungen, Datenschutz & Sicherheit, Mikrofon."))
        }
        let locale = Locale(identifier: ["de": "de-DE", "en": "en-GB", "tr": "tr-TR", "bs": "hr-HR"][language] ?? "de-DE")
        // Nach drei Minuten Schluss, falls jemand das Beenden vergisst
        after(180) { signal.finish() }
        let show: @Sendable (String) -> Void = { text in DispatchQueue.main.async { heard(text) } }
        if #available(macOS 26.0, *), let match = await NewListener.locale(for: locale) {
            return try await NewListener(locale: match).listen(until: stopped, heard: show)
        }
        return try await OldListener(locale: locale).listen(until: stopped, heard: show)
    }

    func stop() { finish?() }
}

/// Mikrofon anzapfen
nonisolated final class Microphone: @unchecked Sendable {
    private let engine = AVAudioEngine()

    func start(_ take: @escaping @Sendable (AVAudioPCMBuffer) -> Void) throws {
        let input = engine.inputNode, format = input.outputFormat(forBus: 0)
        guard format.sampleRate > 0, format.channelCount > 0 else { throw Failure(T("Kein Mikrofon gefunden.")) }
        input.installTap(onBus: 0, bufferSize: 2048, format: format) { buffer, _ in take(buffer) }
        engine.prepare()
        try engine.start()
    }

    func stop() {
        engine.inputNode.removeTap(onBus: 0)
        engine.stop()
    }
}

/// Spracherkennung ab macOS 26
@available(macOS 26.0, *)
nonisolated final class NewListener: @unchecked Sendable {
    private let transcriber: SpeechTranscriber
    private var converter: AVAudioConverter?

    static func locale(for wanted: Locale) async -> Locale? {
        guard SpeechTranscriber.isAvailable else { return nil }
        return await SpeechTranscriber.supportedLocale(equivalentTo: wanted)
    }

    init(locale: Locale) { transcriber = SpeechTranscriber(locale: locale, preset: .progressiveTranscription) }

    func listen(until stopped: AsyncStream<Void>, heard: @escaping @Sendable (String) -> Void) async throws -> String {
        let (analyzer, format) = try await prepare()
        let (sound, feed) = AsyncStream<AnalyzerInput>.makeStream()
        let microphone = Microphone()
        let reading = Task { try await self.read(heard) }
        try await analyzer.start(inputSequence: sound)
        try microphone.start { [self] buffer in if let fitted = fit(buffer, to: format) { feed.yield(AnalyzerInput(buffer: fitted)) } }
        for await _ in stopped {}
        microphone.stop()
        feed.finish()
        try await analyzer.finalizeAndFinishThroughEndOfInput()
        return try await reading.value
    }

    /// Fuer den Selbsttest: eine Tondatei statt des Mikrofons
    func read(file: URL) async throws -> String {
        let (analyzer, _) = try await prepare()
        let reading = Task { try await self.read { _ in } }
        if let end = try await analyzer.analyzeSequence(from: AVAudioFile(forReading: file)) { try await analyzer.finalizeAndFinish(through: end) } else { await analyzer.cancelAndFinishNow() }
        return try await reading.value
    }

    private func prepare() async throws -> (SpeechAnalyzer, AVAudioFormat) {
        if let missing = try await AssetInventory.assetInstallationRequest(supporting: [transcriber]) { try await missing.downloadAndInstall() }
        guard let format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [transcriber]) else { throw Failure(T("Die Spracherkennung ist gerade nicht verfügbar.")) }
        return (SpeechAnalyzer(modules: [transcriber]), format)
    }

    private func read(_ heard: @escaping @Sendable (String) -> Void) async throws -> String {
        var fixed = "", open = ""
        for try await result in transcriber.results {
            let part = String(result.text.characters)
            if result.isFinal { fixed += part; open = "" } else { open = part }
            heard((fixed + open).trimmingCharacters(in: .whitespacesAndNewlines))
        }
        return (fixed + open).trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Ton in das Format bringen, das die Spracherkennung erwartet
    private func fit(_ buffer: AVAudioPCMBuffer, to format: AVAudioFormat) -> AVAudioPCMBuffer? {
        if buffer.format == format { return buffer }
        if converter == nil || converter?.inputFormat != buffer.format {
            converter = AVAudioConverter(from: buffer.format, to: format)
            converter?.primeMethod = .none
        }
        let frames = AVAudioFrameCount((Double(buffer.frameLength) * format.sampleRate / buffer.format.sampleRate).rounded(.up)) + 16
        guard let converter, let out = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames) else { return nil }
        var used = false
        var error: NSError?
        converter.convert(to: out, error: &error) { _, status in
            status.pointee = used ? .noDataNow : .haveData
            defer { used = true }
            return used ? nil : buffer
        }
        return error == nil && out.frameLength > 0 ? out : nil
    }
}

/// Bisherige Spracherkennung, nur wenn sie ohne Internet arbeitet
nonisolated final class OldListener: @unchecked Sendable {
    private let locale: Locale
    init(locale: Locale) { self.locale = locale }

    func listen(until stopped: AsyncStream<Void>, heard: @escaping @Sendable (String) -> Void) async throws -> String {
        guard let recognizer = SFSpeechRecognizer(locale: locale), recognizer.supportsOnDeviceRecognition else {
            throw Failure(T("Diese Sprache ist auf dem Mac noch nicht geladen. Laden: Systemeinstellungen, Tastatur, Diktierfunktion."))
        }
        let allowed = await withCheckedContinuation { next in SFSpeechRecognizer.requestAuthorization { next.resume(returning: $0 == .authorized) } }
        guard allowed else { throw Failure(T("Die Spracherkennung ist gesperrt. Freigeben: Systemeinstellungen, Datenschutz & Sicherheit, Spracherkennung.")) }
        let request = SFSpeechAudioBufferRecognitionRequest()
        request.requiresOnDeviceRecognition = true
        request.shouldReportPartialResults = true
        request.addsPunctuation = true
        let (texts, feed) = AsyncStream<String>.makeStream()
        let task = recognizer.recognitionTask(with: request) { result, error in
            if let result { feed.yield(result.bestTranscription.formattedString) }
            if error != nil || result?.isFinal == true { feed.finish() }
        }
        let microphone = Microphone()
        try microphone.start { request.append($0) }
        let reading = Task { () -> String in
            var last = ""
            for await text in texts { last = text; heard(text) }
            return last
        }
        for await _ in stopped {}
        microphone.stop()
        request.endAudio()
        // Bleibt das Ende aus, gilt nach zwei Sekunden der letzte Stand
        Task { try? await Task.sleep(for: .seconds(2)); feed.finish() }
        let text = await reading.value
        task.cancel()
        return text
    }
}
