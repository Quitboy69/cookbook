import AppKit

signal(SIGPIPE, SIG_IGN)
if let folder = Drawing.folder {
    // Nur beim Bauen
    do { try Drawing.run(folder) } catch { print(error.localizedDescription); exit(1) }
    exit(0)
}
let delegate = MainActor.assumeIsolated {
    let delegate = AppDelegate()
    NSApplication.shared.delegate = delegate
    NSApplication.shared.setActivationPolicy(.regular)
    if let folder = SelfTest.folder { SelfTest.start(delegate, folder: folder) }
    return delegate
}
NSApplication.shared.run()
