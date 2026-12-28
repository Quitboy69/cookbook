// Was vor der Seite liegt: Start mit angehenden Lichtern, Sperre, Fehler beim Start.
import SwiftUI

struct CoverView: View {
    @ObservedObject var cockpit: Cockpit
    let actions: Actions
    @State private var opened = Date()

    var body: some View {
        ZStack {
            LinearGradient(colors: [Color(nsColor: NSColor(hex: 0x120A26)), Color(nsColor: NSColor(hex: 0x3A1B66)), Color(nsColor: NSColor(hex: 0x7A3474))], startPoint: .top, endPoint: .bottom)
            GeometryReader { space in
                CityView(lit: lit, unit: 13, start: opened, speed: 34).frame(height: space.size.height * 0.4).frame(maxHeight: .infinity, alignment: .bottom)
            }
            VStack(spacing: 0) {
                Mark().frame(width: 74, height: 74).padding(.bottom, 22)
                text
            }
            .multilineTextAlignment(.center).frame(maxWidth: 460).padding(.bottom, 170)
        }
        .foregroundStyle(Color.bright)
        .ignoresSafeArea()
    }

    private var lit: Int {
        if case .failed = cockpit.phase { return 0 }
        return cockpit.locked ? 14 : 90
    }

    @ViewBuilder private var text: some View {
        if case .failed(let reason) = cockpit.phase {
            title(T("Das Cockpit konnte nicht starten"))
            Text(reason).font(.system(size: 15)).foregroundStyle(Color.quiet).padding(.top, 10).textSelection(.enabled)
            HStack(spacing: 10) {
                Button(T("Erneut versuchen")) { actions.startServer() }.buttonStyle(Pill(strong: true)).fixedSize()
                Button(T("Protokoll zeigen")) { actions.showLog() }.buttonStyle(Pill()).fixedSize()
            }.padding(.top, 24)
        } else if cockpit.locked {
            title(cockpit.agency)
            Text(T("Das Cockpit ist gesperrt.")).font(.system(size: 15)).foregroundStyle(Color.quiet).padding(.top, 8)
            Button { actions.open(nil) } label: { Label(T("Entsperren"), systemImage: "touchid") }.buttonStyle(Pill(strong: true)).fixedSize().padding(.top, 24).keyboardShortcut(.defaultAction)
        } else {
            title(cockpit.agency)
            Text(T("Das Cockpit startet …")).font(.system(size: 15)).foregroundStyle(Color.quiet).padding(.top, 8)
        }
    }

    private func title(_ s: String) -> some View { Text(s).font(.system(size: 30, weight: .bold, design: .rounded)) }
}

/// Das Zeichen der Marke: Raute auf Verlauf
struct Mark: View {
    var body: some View {
        GeometryReader { space in
            let side = min(space.size.width, space.size.height)
            RoundedRectangle(cornerRadius: side * 0.27, style: .continuous)
                .fill(LinearGradient(colors: [Color(nsColor: Palette.violet), Color(nsColor: Palette.pink)], startPoint: .topLeading, endPoint: .bottomTrailing))
                .overlay(Rectangle().fill(.white).frame(width: side * 0.3, height: side * 0.3).rotationEffect(.degrees(45)))
                .shadow(color: Color.night.opacity(0.45), radius: side * 0.2, y: side * 0.1)
        }.accessibilityHidden(true)
    }
}
