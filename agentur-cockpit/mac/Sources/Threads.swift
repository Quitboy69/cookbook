// Das ganze Programm laeuft auf dem Haupt-Thread (Schalter -default-isolation MainActor in bauen.mjs).
// Zeitgeber rufen dort zurueck, Texterkennung und Sprache arbeiten ausdruecklich daneben.
import Foundation

/// Regelmaessig ausfuehren, bis der Zeitgeber beendet wird
@discardableResult func every(_ seconds: Double, _ run: @escaping (Timer) -> Void) -> Timer {
    let timer = Timer(timeInterval: seconds, repeats: true) { timer in MainActor.assumeIsolated { run(timer) } }
    RunLoop.main.add(timer, forMode: .common)
    return timer
}

/// Einmal nach einer Pause ausfuehren
func after(_ seconds: Double, _ run: @escaping () -> Void) {
    DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { run() }
}
