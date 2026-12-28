// Startet den Cockpit-Server als Unterprozess und spricht mit ihm: eine JSON-Nachricht je Zeile.
//   Server   -> Programm   @cockpit {"typ":"ereignis", …}   auf der Standardausgabe
//   Programm -> Server     {"typ":"anmelden","id":7}         auf der Standardeingabe
// Alle Rueckmeldungen kommen auf dem Haupt-Thread an.
import Foundation

typealias Message = [String: Any]

nonisolated struct Failure: LocalizedError {
    let text: String
    init(_ text: String) { self.text = text }
    var errorDescription: String? { text }
}

final class Server {
    /// Nachricht vom Server, die keine Antwort auf eine eigene Frage ist
    var onMessage: (String, Message) -> Void = { _, _ in }
    /// Der Server ist zu Ende. `asked` = wir haben ihn selbst beendet.
    var onExit: (_ status: Int32, _ asked: Bool) -> Void = { _, _ in }
    /// Normale Ausgaben und Fehlermeldungen fuer das Protokoll
    var onLog: (String) -> Void = { _ in }

    private var process: Process?
    private var input: FileHandle?
    private var waiting: [Int: (Result<Message, Error>) -> Void] = [:]
    private var nextId = 1
    private var stopping = false
    private var gone = DispatchSemaphore(value: 0)

    var isRunning: Bool { process?.isRunning ?? false }

    func start(executable: URL, arguments: [String], environment: [String: String], directory: URL? = nil) throws {
        let child = Process()
        let toChild = Pipe(), fromChild = Pipe(), errors = Pipe()
        child.executableURL = executable
        child.arguments = arguments
        child.environment = environment
        child.currentDirectoryURL = directory
        child.standardInput = toChild
        child.standardOutput = fromChild
        child.standardError = errors
        Lines.read(fromChild.fileHandleForReading) { [weak self] line in self?.receive(line) }
        Lines.read(errors.fileHandleForReading) { [weak self] line in self?.onLog(line) }
        let ended: (Process, Int32) -> Void = { [weak self] done, status in self?.finished(child: done, status: status) }
        let over = DispatchSemaphore(value: 0)
        child.terminationHandler = { done in
            over.signal()
            let status = done.terminationReason == .uncaughtSignal ? -done.terminationStatus : done.terminationStatus
            DispatchQueue.main.async { ended(done, status) }
        }
        stopping = false
        try child.run()
        process = child
        gone = over
        input = toChild.fileHandleForWriting
    }

    /// Leitung schliessen und warten: Der Server raeumt auf und endet von selbst. Haengt er, wird er nach kurzer Zeit beendet.
    /// Wartet ohne die Haupt-Warteschlange, denn die kann beim Beenden des Programms schon stehen.
    func stop() {
        guard let child = process, child.isRunning else { return }
        stopping = true
        try? input?.close()
        input = nil
        if gone.wait(timeout: .now() + 3) == .timedOut {
            child.terminate()
            _ = gone.wait(timeout: .now() + 1)
        }
    }

    func send(_ kind: String, _ data: Message = [:]) {
        var message = data
        message["typ"] = kind
        guard let input, JSONSerialization.isValidJSONObject(message), var line = try? JSONSerialization.data(withJSONObject: message) else { return }
        line.append(0x0A)
        try? input.write(contentsOf: line)
    }

    /// Den Server etwas fragen. Kommt in `seconds` keine Antwort, gilt die Frage als gescheitert.
    func ask(_ kind: String, _ data: Message = [:], seconds: Double = 10, then done: @escaping (Result<Message, Error>) -> Void) {
        let id = nextId
        nextId += 1
        guard isRunning else { return done(.failure(Failure(T("Das Cockpit läuft gerade nicht.")))) }
        waiting[id] = done
        DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { [weak self] in
            self?.waiting.removeValue(forKey: id)?(.failure(Failure(T("Das Cockpit antwortet nicht."))))
        }
        var message = data
        message["id"] = id
        send(kind, message)
    }

    func ask(_ kind: String, _ data: Message = [:], seconds: Double = 10) async throws -> Message {
        try await withCheckedThrowingContinuation { next in
            DispatchQueue.main.async { self.ask(kind, data, seconds: seconds) { next.resume(with: $0) } }
        }
    }

    // ---------------------------------------------------------------- innen
    private func receive(_ line: String) {
        let mark = "@cockpit "
        guard line.hasPrefix(mark), let data = line.dropFirst(mark.count).data(using: .utf8),
              let message = (try? JSONSerialization.jsonObject(with: data)) as? Message, let kind = message["typ"] as? String else { return onLog(line) }
        if kind == "antwort", let id = message["id"] as? Int {
            guard let done = waiting.removeValue(forKey: id) else { return }
            if let error = message["fehler"] as? String { done(.failure(Failure(error))) } else { done(.success(message)) }
            return
        }
        onMessage(kind, message)
    }

    private func finished(child: Process, status: Int32) {
        guard child === process else { return }
        process = nil
        input = nil
        for done in waiting.values { done(.failure(Failure(T("Das Cockpit wurde beendet.")))) }
        waiting.removeAll()
        onExit(status, stopping)
    }
}

/// Zeilenweise lesen, auch wenn eine Zeile in mehreren Stuecken ankommt
nonisolated private final class Lines: @unchecked Sendable {
    private var buffer = Data()

    static func read(_ handle: FileHandle, line: @escaping @MainActor (String) -> Void) {
        let lines = Lines()
        handle.readabilityHandler = { source in
            let part = source.availableData
            if part.isEmpty {
                source.readabilityHandler = nil
                return
            }
            for text in lines.add(part) { DispatchQueue.main.async { line(text) } }
        }
    }

    private func add(_ part: Data) -> [String] {
        buffer.append(part)
        var found: [String] = []
        while let end = buffer.firstIndex(of: 0x0A) {
            found.append(String(decoding: buffer[buffer.startIndex..<end], as: UTF8.self))
            buffer.removeSubrange(buffer.startIndex...end)
        }
        return found
    }
}
