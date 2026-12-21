import AppKit

signal(SIGPIPE, SIG_IGN)
if let folder = Drawing.folder {
    // Nur beim Bauen
    do { try Drawing.run(folder) } catch { print(error.localizedDescription); exit(1) }
    exit(0)
}
let application = NSApplication.shared
let delegate = AppDelegate()
application.delegate = delegate
application.setActivationPolicy(.regular)
if let folder = SelfTest.folder { SelfTest.start(delegate, folder: folder) }
application.run()
