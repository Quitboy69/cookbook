// Selbsttest fuer den Bau auf GitHub: Agentur-Cockpit --selbsttest <Ordner>
// Laeuft im echten Programm mit echtem Server. Ergebnisse und Bilder landen im Ordner, der Bau wertet sie aus.
import AppKit
import CoreImage
import WebKit
#if canImport(FoundationModels)
import FoundationModels
#endif
import Speech

enum SelfTest {
    static var folder: URL? {
        guard let i = CommandLine.arguments.firstIndex(of: "--selbsttest"), CommandLine.arguments.count > i + 1 else { return nil }
        return URL(fileURLWithPath: CommandLine.arguments[i + 1])
    }
    private static var results: [[String: Any]] = []

    static func start(_ app: AppDelegate, folder: URL) {
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        Task {
            await run(app, folder)
            let bad = results.filter { $0["ok"] as? Bool == false }.count
            try? JSONSerialization.data(withJSONObject: ["fehler": bad, "pruefungen": results], options: [.prettyPrinted, .sortedKeys]).write(to: folder.appendingPathComponent("ergebnis.json"))
            NSApp.terminate(nil)
        }
        // Haengt etwas, endet der Test trotzdem. Eigener Thread, falls der Haupt-Thread steht
        Thread.detachNewThread {
            sleep(170)
            print("ABGEBROCHEN nach 170 Sekunden")
            exit(3)
        }
    }

    private static func note(_ name: String, _ ok: Bool?, _ detail: Any = "") {
        results.append(["name": name, "ok": ok ?? NSNull(), "detail": "\(detail)"])
        print(ok == nil ? "INFO  " : ok! ? "OK    " : "FEHLER", name, "|", detail)
        fflush(stdout)
    }

    private static func wait(_ seconds: Double, until done: () -> Bool) async -> Bool {
        let end = Date().addingTimeInterval(seconds)
        while Date() < end {
            if done() { return true }
            try? await Task.sleep(for: .milliseconds(60))
        }
        return done()
    }
    private static func pause(_ seconds: Double) async { try? await Task.sleep(for: .seconds(seconds)) }

    /// Das Bildschirmfoto macht das Bauskript, denn nur die Shell hat auf GitHub die Erlaubnis dazu.
    private static func shot(_ name: String, _ folder: URL) async {
        let wish = folder.appendingPathComponent("\(name).bitte")
        try? Data().write(to: wish)
        if await !wait(6, until: { !FileManager.default.fileExists(atPath: wish.path) }) { note("Bild \(name)", nil, "kein Bildschirmfoto") }
    }

    private static func run(_ app: AppDelegate, _ folder: URL) async {
        // Start
        let begin = Date()
        let ready = await wait(40) { app.cockpit.phase == .running && !app.main.isCovered }
        note("Start bis zur fertigen Seite", ready, String(format: "%.1f s, Port \(app.cockpit.port), \(app.cockpit.phase)", Date().timeIntervalSince(begin)))
        guard ready else { return await shot("start-fehler", folder) }
        await pause(1.5)
        let web = app.main.web
        let page = await web.run("""
            const side = document.querySelector('.side');
            return { pfad: location.pathname, geraet: document.documentElement.dataset.geraet, hoehe: innerHeight, breite: innerWidth,
              leiste: side ? getComputedStyle(side).paddingTop : '', hintergrund: side ? getComputedStyle(side).backgroundImage.slice(0, 60) : '', knoepfe: Boolean(window.cockpitGeraet) };
            """) as? Message ?? [:]
        note("Ohne Passwort angemeldet", page["pfad"] as? String == "/admin", page)
        note("Seite fuellt das Fenster bis oben", abs((page["hoehe"] as? Double ?? 0) - Double(web.view.bounds.height)) < 2, "\(page["hoehe"] ?? "-") von \(web.view.bounds.height)")
        note("Zahlen von heute", app.cockpit.today > 0, "\(app.cockpit.today) Termine, \(app.cockpit.done) vorbei, \(app.cockpit.agency)")
        await shot("fenster", folder)

        // Menueleiste und Schnellfenster
        note("Skyline in der Menueleiste", app.menuBar.frame.width > 25, app.menuBar.frame)
        app.menuBar.openQuick()
        await pause(1.6)
        note("Schnellfenster", app.menuBar.quickWindow.isVisible && app.menuBar.quickWindow.frame.height > 250, app.menuBar.quickWindow.frame)
        await shot("schnellfenster", folder)
        app.menuBar.closeQuick()

        // Bon: eine echte Buchung ueber die Buchungsseite eines Betriebs
        let before = app.cockpit.events.count
        let booked = await web.run("""
            const key = (await (await fetch('/b/beispiel-salon-schnittpunkt')).text()).match(/data-key="([^"]+)"/)[1];
            const service = (await (await fetch(`/api/w/${key}/config`)).json()).services[0];
            for (let i = 1; i < 14; i++) {
              const day = new Date(Date.now() + i * 864e5).toISOString().slice(0, 10);
              const { slots } = await (await fetch(`/api/w/${key}/slots?service=${service.id}&date=${day}`)).json();
              if (!slots?.length) continue;
              const res = await fetch(`/api/w/${key}/buchen`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ service_id: service.id, date: day, start: slots[0], customer_name: 'Test Person', customer_phone: '0660 1234567', consent: true }) });
              return `${res.status} ${day} ${slots[0]}`;
            }
            return 'kein Termin frei';
            """)
        let came = await wait(5) { app.cockpit.events.count > before }
        note("Buchung kommt als Ereignis an", came, "\(booked ?? "-") · \(app.cockpit.events.first.map { "\($0.title), \($0.when), \($0.what), \($0.shop), \($0.cents)" } ?? "-")")
        if !came { app.testReceipt() }
        note("Bon wird gedruckt", await wait(1) { app.printer.isBusy })
        await pause(1.1)
        await shot("bon-druckt", folder)
        await pause(1.6)
        await shot("bon-haengt", folder)
        note("Bon faellt und die Notch schliesst sich", await wait(12) { !app.printer.isBusy })

        // Texterkennung: Preisliste schief zeichnen und ueber die ganze Kette einlesen
        if let list = priceList(tilt: 0.06) {
            try? list.write(to: folder.appendingPathComponent("preisliste.jpg"))
            let started = Date()
            let read = await web.run("""
                const bytes = Uint8Array.from(atob(daten), (c) => c.charCodeAt(0));
                const { csrf } = JSON.parse(document.getElementById('cockpit').textContent);
                const res = await fetch('/admin/einlesen/bild?branche=friseur', { method: 'POST', headers: { 'content-type': 'image/jpeg', 'x-csrf': csrf }, body: bytes });
                const d = await res.json();
                return { status: res.status, fehler: d.error || '', leistungen: (d.services || []).map((s) => `${s.name} | ${s.minutes} | ${s.cents}`), zeiten: JSON.stringify(d.hours), kontakt: JSON.stringify(d.contact), bild: (d.image || '').length };
                """, ["daten": list.base64EncodedString()]) as? Message ?? [:]
            let services = read["leistungen"] as? [String] ?? []
            note("Preisliste vom schiefen Foto", services.contains { $0.contains("Föhnen (Damen)") && $0.hasSuffix("2400") } && services.count == 5, String(format: "%.1f s ", Date().timeIntervalSince(started)) + "\(read)")
        }

        // Zweites Fenster, Buehne, Sperre
        if let url = app.url("/admin/kalender") { app.openSide(url) }
        await pause(1.2)
        note("Zweites Fenster", NSApp.windows.contains { $0.isVisible && $0.title.contains("Kalender") }, NSApp.windows.filter(\.isVisible).map(\.title))
        NSApp.windows.first { $0.title.contains("Kalender") }?.close()
        if let screen = NSScreen.main {
            app.stage.open("/admin/live", on: screen, app: app)
            await pause(4)
            note("Buehne fuellt den Bildschirm", app.stage.isOpen && app.stage.webForTest?.view.bounds.size == screen.frame.size, screen.frame.size)
            await shot("buehne", folder)
            await app.stage.webForTest?.run("location.href = '/admin/show/1/bereit'")
            note("Buehne schliesst beim Beenden", await wait(4) { !app.stage.isOpen })
        }
        UserDefaults.standard.set(true, forKey: Options.lock)
        app.lock()
        await pause(1)
        note("Sperre verdeckt die Seite", app.cockpit.locked && app.main.isCovered && web.view.isHidden)
        await shot("sperre", folder)
        UserDefaults.standard.set(false, forKey: Options.lock)
        app.cockpit.locked = false
        web.view.isHidden = false
        app.main.setCover(false)

        // Server stuerzt ab und kommt von selbst wieder
        let port = app.cockpit.port
        let task = Process()
        task.executableURL = URL(fileURLWithPath: "/usr/bin/pkill")
        task.arguments = ["-9", "-f", "server/src/desktop.js"]
        try? task.run()
        _ = await wait(3) { app.cockpit.phase != .running }
        let back = await wait(20) { app.cockpit.phase == .running && !app.main.isCovered }
        note("Neustart nach Absturz", back, "Port \(port) → \(app.cockpit.port)")

        // Was dieser Rechner sonst noch kann
        note("KI", nil, LocalAI.state)
        if #available(macOS 26.0, *) {
            let german = await NewListener.locale(for: Locale(identifier: "de-DE")), turkish = await NewListener.locale(for: Locale(identifier: "tr-TR"))
            note("Diktat", nil, "bereit \(SpeechTranscriber.isAvailable), Deutsch \(german?.identifier ?? "nein"), Tuerkisch \(turkish?.identifier ?? "nein")")
            let voice = folder.appendingPathComponent("stimme.aiff")
            if let german, FileManager.default.fileExists(atPath: voice.path) {
                do { note("Diktat aus Tondatei", nil, try await NewListener(locale: german).read(file: voice)) } catch { note("Diktat aus Tondatei", nil, error) }
            }
        }
        note("Klaenge", Sounds.wave([0, 0.5, -0.5]).count == 50)
    }

    /// Preisliste wie im Schaufenster, leicht gedreht auf dunklem Grund
    private static func priceList(tilt: CGFloat) -> Data? {
        let image = NSImage(size: CGSize(width: 900, height: 1200), flipped: true) { _ in
            NSColor(hex: 0x5A4632).setFill()
            CGRect(x: 0, y: 0, width: 900, height: 1200).fill()
            guard let c = NSGraphicsContext.current?.cgContext else { return false }
            c.translateBy(x: 450, y: 600); c.rotate(by: tilt); c.translateBy(x: -450, y: -600)
            NSColor(hex: 0xFBF8F0).setFill()
            CGRect(x: 110, y: 90, width: 680, height: 1020).fill()
            func write(_ s: String, x: CGFloat, y: CGFloat, size: CGFloat, right: Bool = false) {
                let text = NSAttributedString(string: s, attributes: [.font: NSFont(name: "Times New Roman", size: size) ?? .systemFont(ofSize: size), .foregroundColor: NSColor.black])
                text.draw(at: CGPoint(x: right ? x - text.size().width : x, y: y))
            }
            write("Salon Mitte", x: 310, y: 130, size: 52)
            write("Stadtplatz 12, 4600 Wels, Tel. 07242 12 34 56", x: 230, y: 205, size: 22)
            let rows: [(String, String)] = [("DAMEN", ""), ("Waschen, Schneiden, Föhnen", "52,00 €"), ("Föhnen", "24,00 €"), ("Ansatzfarbe", "48,00 €"), ("HERREN", ""), ("Haarschnitt", "26,00 €"), ("Bart trimmen", "14,00 €"), ("ÖFFNUNGSZEITEN", ""), ("Di – Fr 9:00 – 18:00 Uhr", ""), ("Sa 8:00 – 13:00 Uhr", "")]
            for (i, row) in rows.enumerated() {
                write(row.0, x: 180, y: 290 + CGFloat(i) * 62, size: row.1.isEmpty ? 27 : 32)
                if !row.1.isEmpty { write(row.1, x: 720, y: 290 + CGFloat(i) * 62, size: 32, right: true) }
            }
            return true
        }
        return image.tiffRepresentation.flatMap { CIImage(data: $0) }.flatMap { Reader.jpeg($0, quality: 0.85) }
    }
}
