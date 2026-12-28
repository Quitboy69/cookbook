// Inhalt des Schnellfensters: Skyline von heute, Zahlen, letzte Ereignisse, Online-Schalter.
import SwiftUI

extension Color {
    static let night = Color(nsColor: Palette.night), quiet = Color(nsColor: Palette.quiet), gold = Color(nsColor: Palette.gold), good = Color(nsColor: Palette.good)
    static let bright = Color(nsColor: Palette.text), line = Color(nsColor: NSColor(hex: 0xD6C4FF, alpha: 0.14))
}

/// Nachthimmel mit Skyline. Die Fenster gehen nacheinander an.
struct CityView: View {
    let lit: Int
    var unit: CGFloat = 5
    var start = Date()
    var speed = 26.0
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var finished = false

    var body: some View {
        TimelineView(.animation(minimumInterval: 1 / 30, paused: still || finished)) { time in
            Canvas { context, size in
                let shown = still || finished ? Double(lit) : min(Double(lit), max(0, time.date.timeIntervalSince(start) - 0.12) * speed)
                context.withCGContext { c in
                    c.translateBy(x: 0, y: size.height)
                    c.scaleBy(x: 1, y: -1)
                    Skyline.city(width: size.width, height: size.height, unit: unit).draw(in: c, lit: shown, front: NSColor(hex: 0x1C1140), back: NSColor(hex: 0x3A2168), dark: NSColor(hex: 0x34235F), corner: 1)
                }
            }
        }
        .accessibilityHidden(true)
        .task(id: start) {
            finished = false
            try? await Task.sleep(for: .seconds(Double(lit) / speed + 0.6))
            finished = true
        }
    }
}

struct QuickView: View {
    @ObservedObject var cockpit: Cockpit
    let actions: Actions
    let opened: Date

    var body: some View {
        VStack(spacing: 0) {
            head
            if cockpit.locked { locked } else { content }
        }
        .frame(width: 348)
        .foregroundStyle(Color.bright)
        .environment(\.locale, Texts.locale)
    }

    private var head: some View {
        ZStack(alignment: .topLeading) {
            LinearGradient(colors: [Color(nsColor: NSColor(hex: 0x150C2E)), Color(nsColor: NSColor(hex: 0x46207C)), Color(nsColor: NSColor(hex: 0x8A3B7D))], startPoint: .top, endPoint: .bottom)
            CityView(lit: cockpit.locked ? 0 : cockpit.today, start: opened).frame(height: 74).frame(maxHeight: .infinity, alignment: .bottom)
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    Text(cockpit.agency).font(.system(size: 13, weight: .semibold)).foregroundStyle(Color.quiet).lineLimit(1)
                    Spacer()
                    Circle().fill(cockpit.isOnline ? Color.good : cockpit.isConnecting ? Color.gold : Color.quiet.opacity(0.5)).frame(width: 7, height: 7)
                    Text(cockpit.isOnline ? T("Online") : cockpit.isConnecting ? T("Verbindet …") : T("Nur auf diesem Mac")).font(.system(size: 12, weight: .medium)).foregroundStyle(Color.quiet)
                }
                if !cockpit.locked {
                    HStack(alignment: .firstTextBaseline, spacing: 7) {
                        Text("\(cockpit.today)").font(.system(size: 46, weight: .heavy, design: .rounded)).monospacedDigit().contentTransition(.numericText())
                        Text(cockpit.today == 1 ? T("Termin heute") : T("Termine heute")).font(.system(size: 15, weight: .semibold, design: .rounded))
                    }.shadow(color: Color.night.opacity(0.7), radius: 9)
                }
            }.padding(EdgeInsets(top: 15, leading: 18, bottom: 0, trailing: 18))
        }
        .frame(height: 158)
        .clipped()
    }

    private var locked: some View {
        VStack(spacing: 12) {
            Text(T("Das Cockpit ist gesperrt.")).font(.system(size: 14, weight: .medium))
            Button(T("Entsperren")) { actions.open(nil) }.buttonStyle(Pill(strong: true))
        }.padding(22)
    }

    private var content: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 0) {
                figure("\(cockpit.done)", T("erledigt"))
                figure("\(cockpit.booked)", T("heute gebucht"))
                figure(cockpit.discreet ? "•••" : euro(cockpit.rescued / 100 * 100), T("gerettet im Monat"), gold: true)
            }.padding(.vertical, 13)
            if let next = cockpit.next {
                Divider().overlay(Color.line)
                HStack(spacing: 11) {
                    Text(next.time).font(.system(size: 19, weight: .bold, design: .rounded)).monospacedDigit().foregroundStyle(Color.gold)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(next.service).font(.system(size: 13, weight: .semibold)).lineLimit(1)
                        Text(cockpit.discreet ? T("Als Nächstes") : next.shop).font(.system(size: 12)).foregroundStyle(Color.quiet).lineLimit(1)
                    }
                    Spacer(minLength: 0)
                }.padding(.vertical, 11)
            }
            if !cockpit.events.isEmpty {
                Divider().overlay(Color.line)
                VStack(spacing: 0) { ForEach(cockpit.events.prefix(4)) { event in EventRow(event: event, discreet: cockpit.discreet) { actions.open(event.path) } } }.padding(.vertical, 5)
            }
            Divider().overlay(Color.line)
            HStack {
                VStack(alignment: .leading, spacing: 1) {
                    Text(T("Online-Zugang")).font(.system(size: 13, weight: .semibold))
                    Text(cockpit.isOnline ? cockpit.address.replacingOccurrences(of: "https://", with: "") : T("Buchungsseiten im Internet zeigen")).font(.system(size: 12)).foregroundStyle(Color.quiet).lineLimit(1).truncationMode(.middle)
                }
                Spacer()
                if cockpit.isOnline {
                    Button { actions.copyAddress() } label: { Image(systemName: "doc.on.doc") }.buttonStyle(.plain).foregroundStyle(Color.quiet).help(T("Adresse kopieren"))
                }
                Toggle("", isOn: Binding(get: { cockpit.isOnline || cockpit.isConnecting }, set: { actions.setOnline($0) })).labelsHidden().toggleStyle(.switch).tint(Color(nsColor: Palette.violet))
            }.padding(.vertical, 11)
            HStack(spacing: 8) {
                Button(T("Cockpit öffnen")) { actions.open(nil) }.buttonStyle(Pill(strong: true))
                Button(T("Lead anlegen")) { actions.open("/admin/leads/neu") }.buttonStyle(Pill())
                Button(T("Stadtpuls")) { actions.open("/admin/live") }.buttonStyle(Pill())
            }.padding(.bottom, 16)
        }.padding(.horizontal, 18)
    }

    private func figure(_ value: String, _ label: String, gold: Bool = false) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(value).font(.system(size: 21, weight: .bold, design: .rounded)).monospacedDigit().foregroundStyle(gold ? Color.gold : Color.bright).lineLimit(1).minimumScaleFactor(0.7)
            Text(label).font(.system(size: 11.5)).foregroundStyle(Color.quiet).lineLimit(1).minimumScaleFactor(0.8)
        }.frame(maxWidth: .infinity, alignment: .leading)
    }
}

private struct EventRow: View {
    let event: Event
    let discreet: Bool
    let open: () -> Void
    @State private var over = false

    var body: some View {
        Button(action: open) {
            HStack(spacing: 10) {
                RoundedRectangle(cornerRadius: 2).fill(discreet ? Color.quiet : Color(nsColor: event.color)).frame(width: 4, height: 28)
                VStack(alignment: .leading, spacing: 0) {
                    Text(event.title).font(.system(size: 13, weight: .semibold)).lineLimit(1)
                    Text(discreet ? event.at.formatted(date: .omitted, time: .shortened) : [event.shop, event.text].filter { !$0.isEmpty }.joined(separator: " · ")).font(.system(size: 12)).foregroundStyle(Color.quiet).lineLimit(1)
                }
                Spacer(minLength: 0)
                if event.cents > 0, !discreet { Text("+\(euro(event.cents))").font(.system(size: 13, weight: .bold, design: .rounded)).monospacedDigit().foregroundStyle(Color.good) }
            }
            .padding(.vertical, 5).padding(.horizontal, 7)
            .background(RoundedRectangle(cornerRadius: 9).fill(Color.white.opacity(over ? 0.09 : 0)))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain).padding(.horizontal, -7).onHover { over = $0 }
    }
}

struct Pill: ButtonStyle {
    var strong = false
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 12.5, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.8)
            .padding(.vertical, 8).padding(.horizontal, 13).frame(maxWidth: strong ? .infinity : nil)
            .background(Capsule().fill(strong ? AnyShapeStyle(LinearGradient(colors: [Color(nsColor: Palette.violet), Color(nsColor: Palette.pink)], startPoint: .leading, endPoint: .trailing)) : AnyShapeStyle(Color.white.opacity(0.12))))
            .foregroundStyle(.white)
            .scaleEffect(configuration.isPressed ? 0.96 : 1).brightness(configuration.isPressed ? -0.06 : 0)
            .animation(.spring(duration: 0.2), value: configuration.isPressed)
    }
}
