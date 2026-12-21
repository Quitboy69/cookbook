// Einstellungen des Programms auf diesem Mac (⌘,). Alles andere steht im Cockpit selbst.
import ServiceManagement
import SwiftUI

struct PreferencesView: View {
    @ObservedObject var cockpit: Cockpit
    let app: AppDelegate
    @AppStorage(Options.receipts) private var receipts = true
    @AppStorage(Options.sound) private var sound = true
    @AppStorage(Options.number) private var number = true
    @AppStorage(Options.lock) private var lock = false
    @AppStorage(Options.hotKey) private var hotKey = true
    @AppStorage(Options.desktop) private var desktop = false
    @State private var login = SMAppService.mainApp.status == .enabled
    @State private var problem = ""
    @State private var ai = LocalAI.state

    var body: some View {
        Form {
            Section(T("Bei jeder Buchung")) {
                Toggle(T("Bon aus der Notch drucken"), isOn: $receipts)
                Toggle(T("Mit Ton"), isOn: $sound).disabled(!receipts)
                Button(T("Probe-Bon drucken")) { app.testReceipt() }
            }
            Section(T("Menüleiste und Schreibtisch")) {
                Toggle(T("Termine von heute als Zahl neben der Skyline"), isOn: $number)
                Toggle(isOn: $desktop) {
                    Text(T("Live-Stadt als Schreibtischhintergrund"))
                    Text(T("Braucht im Akkubetrieb mehr Strom. Verdeckt pausiert sie."))
                }
                Toggle(T("Schnellsuche aus jedem Programm mit {0}", HotKey.label), isOn: $hotKey)
            }
            Section(T("Sicherheit und Start")) {
                Toggle(isOn: $lock) {
                    Text(T("Mit Touch ID sperren"))
                    Text(T("Beim Öffnen, nach der Bildschirmsperre und nach zehn Minuten im Hintergrund."))
                }
                Toggle(isOn: Binding(get: { login }, set: setLogin)) {
                    Text(T("Beim Anmelden am Mac starten"))
                    if !problem.isEmpty { Text(problem) }
                }
            }
            Section(T("KI auf diesem Mac")) {
                switch ai {
                case .ready: Label(T("Apple Intelligence ist bereit. Kostenlos, und kein Text verlässt den Mac."), systemImage: "checkmark.circle.fill").foregroundStyle(.green)
                case .missing(let reason): Label(reason, systemImage: "info.circle")
                }
            }
        }
        .formStyle(.grouped)
        .frame(width: 520)
        .fixedSize(horizontal: false, vertical: true)
        .onAppear { ai = LocalAI.state }
    }

    private func setLogin(_ on: Bool) {
        problem = ""
        do {
            if on { try SMAppService.mainApp.register() } else { try SMAppService.mainApp.unregister() }
        } catch {
            problem = T("macOS hat das abgelehnt. Bitte unter Systemeinstellungen, Allgemein, Anmeldeobjekte eintragen.")
            Log.write("Anmeldeobjekt: \(error.localizedDescription)")
        }
        login = SMAppService.mainApp.status == .enabled
    }
}
