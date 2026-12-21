// Klaenge, im Programm berechnet statt als Datei mitgeliefert: Bondrucker, Abreissen, Glockenton.
import AVFoundation

final class Sounds: NSObject, AVAudioPlayerDelegate {
    static let shared = Sounds()
    private static let rate = 44_100.0
    private var playing: [AVAudioPlayer] = []

    /// Der Bondrucker rattert genau dann, wenn das Papier weiterrueckt
    func printing(_ feed: Feed) {
        var samples = [Float](repeating: 0, count: Int((feed.duration + 0.15) * Self.rate))
        var random = Random(seed: 58)
        for start in feed.starts {
            let first = Int(start * Self.rate), length = Int(feed.move * 1.15 * Self.rate)
            for i in 0..<length where first + i < samples.count {
                let t = Double(i) / Self.rate
                let needle = sin(t * 2 * .pi * 96) > 0 ? 1.0 : 0.3
                let fade = min(1, Double(i) / 60) * min(1, Double(length - i) / 500)
                let noise = Double.random(in: -1...1, using: &random)
                samples[first + i] += Float((noise * needle * 0.8 + sin(t * 2 * .pi * 210) * 0.16) * fade)
            }
        }
        play(bandPass(samples, center: 2300, q: 0.8), volume: 0.30)
    }

    /// Papier reisst: kurzes, raues Rauschen mit einzelnen Fasern
    func tearing() {
        var random = Random(seed: 11)
        let length = Int(0.2 * Self.rate)
        let samples = (0..<length).map { i -> Float in
            let x = Double(i) / Double(length)
            let shape = pow(sin(.pi * min(1, x * 1.25)), 0.7) * (1 - x * 0.6)
            let fibre = Double.random(in: 0...1, using: &random) > 0.986 ? 2.4 : 1
            return Float(Double.random(in: -1...1, using: &random) * shape * fibre * 0.7)
        }
        play(bandPass(samples, center: 3600, q: 0.6), volume: 0.34)
    }

    /// Zwei oder drei helle Toene. Eine gerettete Luecke klingt festlicher als eine Buchung.
    func chime(_ kind: String) {
        let steps: [Double] = ["gerettet": [0, 4, 7, 12], "zahlung": [0, 5, 9, 12], "interessent": [0, 4, 9, 14], "anfrage": [5, 9], "storno": [3, -2], "luecke": [3, 0]][kind] ?? [0, 7]
        var samples = [Float](repeating: 0, count: Int((Double(steps.count) * 0.11 + 0.9) * Self.rate))
        for (n, step) in steps.enumerated() {
            let pitch = 523.25 * pow(2, step / 12), first = Int(Double(n) * 0.11 * Self.rate)
            for i in 0..<(samples.count - first) {
                let t = Double(i) / Self.rate
                let shape = min(1, t / 0.012) * exp(-t * 5.2)
                samples[first + i] += Float((sin(2 * .pi * pitch * t) + 0.3 * sin(2 * .pi * pitch * 2.003 * t) * exp(-t * 6)) * shape * 0.4)
            }
        }
        play(samples, volume: 0.22)
    }

    private func play(_ samples: [Float], volume: Float) {
        guard let player = try? AVAudioPlayer(data: Self.wave(samples)) else { return }
        player.volume = volume
        player.delegate = self
        playing.append(player)
        player.play()
    }

    func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        DispatchQueue.main.async { self.playing.removeAll { $0 === player } }
    }

    private func bandPass(_ input: [Float], center: Double, q: Double) -> [Float] {
        let w = 2 * Double.pi * center / Self.rate, alpha = sin(w) / (2 * q), a0 = 1 + alpha
        let b0 = alpha / a0, a1 = -2 * cos(w) / a0, a2 = (1 - alpha) / a0
        var x1 = 0.0, x2 = 0.0, y1 = 0.0, y2 = 0.0
        return input.map { sample in
            let x = Double(sample), y = b0 * x - b0 * x2 - a1 * y1 - a2 * y2
            (x2, x1, y2, y1) = (x1, x, y1, y)
            return Float(y)
        }
    }

    /// 16-Bit-WAV im Speicher
    static func wave(_ samples: [Float]) -> Data {
        var data = Data()
        func add<V: FixedWidthInteger>(_ value: V) { withUnsafeBytes(of: value.littleEndian) { data.append(contentsOf: $0) } }
        let bytes = UInt32(samples.count * 2)
        data.append(contentsOf: Array("RIFF".utf8)); add(36 + bytes); data.append(contentsOf: Array("WAVEfmt ".utf8))
        add(UInt32(16)); add(UInt16(1)); add(UInt16(1)); add(UInt32(rate)); add(UInt32(rate) * 2); add(UInt16(2)); add(UInt16(16))
        data.append(contentsOf: Array("data".utf8)); add(bytes)
        for s in samples { add(Int16(max(-1, min(1, s)) * 32_000)) }
        return data
    }
}

/// Papiervorschub: Zeile fuer Zeile mit winzigen Pausen, wie bei einem echten Bondrucker
struct Feed {
    let move = 0.042
    let starts: [Double]
    /// Zeitpunkte und wie viel Papier bis dahin heraussen ist
    let times: [Double], lengths: [CGFloat]
    let duration: Double

    init(height: CGFloat, line: CGFloat = 12) {
        var random = Random(seed: UInt64(height))
        var t = 0.0, out: CGFloat = 0
        var starts: [Double] = [], times = [0.0], lengths: [CGFloat] = [0]
        while out < height {
            starts.append(t)
            out = min(height, out + line)
            t += move
            times.append(t); lengths.append(out)
            t += Double.random(in: 0.012...0.034, using: &random)
            times.append(t); lengths.append(out)
        }
        self.starts = starts; self.times = times; self.lengths = lengths; duration = t
    }
}
