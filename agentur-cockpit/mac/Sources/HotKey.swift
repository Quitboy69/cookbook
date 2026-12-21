// Tastenkuerzel, das in jedem Programm gilt: ⌃⌥C holt das Cockpit nach vorne und oeffnet die Schnellsuche.
import AppKit
import Carbon.HIToolbox

final class HotKey {
    static let label = "⌃⌥C"
    private var key: EventHotKeyRef?
    private var handler: EventHandlerRef?
    private static var run: () -> Void = {}

    init(_ run: @escaping () -> Void) {
        Self.run = run
        var kind = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        InstallEventHandler(GetApplicationEventTarget(), { _, _, _ in
            DispatchQueue.main.async { HotKey.run() }
            return noErr
        }, 1, &kind, nil, &handler)
    }

    var isOn: Bool {
        get { key != nil }
        set {
            if newValue, key == nil {
                RegisterEventHotKey(UInt32(kVK_ANSI_C), UInt32(controlKey | optionKey), EventHotKeyID(signature: 0x564F4C4C, id: 1), GetApplicationEventTarget(), 0, &key)
            } else if !newValue, let old = key {
                UnregisterEventHotKey(old)
                key = nil
            }
        }
    }
}
