// Text in Fotos erkennen: Preisliste, Schild an der Tuer, Visitenkarte. Alles bleibt auf diesem Mac.
// Ablauf: Blatt im Foto finden und entzerren, Text erkennen, restliche Schieflage ausgleichen, noch einmal erkennen.
import CoreImage
import CoreImage.CIFilterBuiltins
import PDFKit
import Vision

nonisolated enum Reader {
    struct Piece { let text: String, frame: CGRect, tilt: CGFloat }

    /// Liest `file` und schreibt das gerade gerueckte Bild nach `flat`. Koordinaten 0…1 ab links oben.
    static func read(file: URL, flat: URL) throws -> [[String: Any]] {
        guard var image = load(file) else { throw Failure(T("Das Bild lässt sich nicht öffnen.")) }
        image = shrink(image, longest: 3400)
        var pieces = try recognize(image)
        if let sheet = sheet(in: image) {
            let found = try recognize(sheet)
            // Hat das Zuschneiden Text gekostet, bleibt es beim ganzen Foto
            if letters(found) * 10 >= letters(pieces) * 7 { image = sheet; pieces = found }
        }
        let tilt = middleTilt(pieces)
        if abs(tilt) > 0.004 {
            let turned = turn(image, by: -tilt)
            let found = try recognize(turned)
            if letters(found) * 10 >= letters(pieces) * 9 { image = turned; pieces = found }
        }
        if let jpeg = jpeg(shrink(image, longest: 1700), quality: 0.72) { try jpeg.write(to: flat) }
        return pieces.map { ["text": $0.text, "x": $0.frame.minX, "y": 1 - $0.frame.maxY, "w": $0.frame.width, "h": $0.frame.height] }
    }

    static func recognize(_ image: CIImage) throws -> [Piece] {
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = true
        request.recognitionLanguages = Texts.language == "tr" ? ["tr-TR", "de-DE", "en-US"] : ["de-DE", "en-US"]
        try VNImageRequestHandler(ciImage: image).perform([request])
        let size = image.extent.size
        return (request.results ?? []).compactMap { seen in
            guard let best = seen.topCandidates(1).first, !best.string.trimmingCharacters(in: .whitespaces).isEmpty else { return nil }
            let dx = (seen.topRight.x - seen.topLeft.x) * size.width, dy = (seen.topRight.y - seen.topLeft.y) * size.height
            return Piece(text: best.string, frame: seen.boundingBox, tilt: atan2(dy, dx))
        }
    }

    // ---------------------------------------------------------------- Bild vorbereiten
    static func load(_ file: URL) -> CIImage? {
        if let head = try? FileHandle(forReadingFrom: file).read(upToCount: 5), head == Data("%PDF-".utf8) { return PDFDocument(url: file).flatMap(pages) }
        return CIImage(contentsOf: file, options: [.applyOrientationProperty: true]).map(atOrigin)
    }

    /// Bis zu drei Seiten untereinander
    private static func pages(_ pdf: PDFDocument) -> CIImage? {
        let pages = (0..<min(3, pdf.pageCount)).compactMap { pdf.page(at: $0) }, scale: CGFloat = 2.4
        let sizes = pages.map { page -> CGSize in
            let box = page.bounds(for: .cropBox).size
            return page.rotation % 180 == 0 ? box : CGSize(width: box.height, height: box.width)
        }
        guard let width = sizes.map(\.width).max(), width > 0 else { return nil }
        let height = sizes.reduce(0) { $0 + $1.height }
        guard let c = CGContext(data: nil, width: Int(width * scale), height: Int(height * scale), bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return nil }
        c.setFillColor(CGColor(gray: 1, alpha: 1))
        c.fill(CGRect(x: 0, y: 0, width: width * scale, height: height * scale))
        c.scaleBy(x: scale, y: scale)
        var top = height
        for (page, size) in zip(pages, sizes) {
            top -= size.height
            c.saveGState()
            c.translateBy(x: 0, y: top)
            page.draw(with: .cropBox, to: c)
            c.restoreGState()
        }
        return c.makeImage().map { CIImage(cgImage: $0) }
    }

    /// Das Blatt im Foto: Ecken suchen und so ziehen, als laege es genau von oben im Bild
    private static func sheet(in image: CIImage) -> CIImage? {
        let request = VNDetectDocumentSegmentationRequest()
        try? VNImageRequestHandler(ciImage: image).perform([request])
        guard let found = request.results?.first, found.confidence > 0.6 else { return nil }
        let size = image.extent.size
        func point(_ p: CGPoint) -> CGPoint { CGPoint(x: p.x * size.width, y: p.y * size.height) }
        let corners = [found.topLeft, found.topRight, found.bottomRight, found.bottomLeft]
        // Flaeche des Vierecks: zu klein ist ein Fehlfund, fast das ganze Bild braucht keinen Zuschnitt
        let area = abs(zip(corners, corners.dropFirst() + [corners[0]]).reduce(0) { $0 + $1.0.x * $1.1.y - $1.1.x * $1.0.y }) / 2
        guard area > 0.18, area < 0.985 else { return nil }
        let filter = CIFilter.perspectiveCorrection()
        filter.inputImage = image
        filter.topLeft = point(found.topLeft); filter.topRight = point(found.topRight)
        filter.bottomLeft = point(found.bottomLeft); filter.bottomRight = point(found.bottomRight)
        return filter.outputImage.map(atOrigin)
    }

    private static func turn(_ image: CIImage, by angle: CGFloat) -> CIImage {
        let turned = atOrigin(image.transformed(by: CGAffineTransform(rotationAngle: angle)))
        return turned.composited(over: CIImage(color: CIColor(red: 0.96, green: 0.94, blue: 0.9)).cropped(to: turned.extent))
    }

    private static func shrink(_ image: CIImage, longest: CGFloat) -> CIImage {
        let scale = longest / max(image.extent.width, image.extent.height)
        return scale < 1 ? atOrigin(image.transformed(by: CGAffineTransform(scaleX: scale, y: scale))) : image
    }

    private static func atOrigin(_ image: CIImage) -> CIImage { image.transformed(by: CGAffineTransform(translationX: -image.extent.minX, y: -image.extent.minY)) }

    static func jpeg(_ image: CIImage, quality: CGFloat) -> Data? {
        CIContext().jpegRepresentation(of: image, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!, options: [CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String): quality])
    }

    /// Foto von iPhone, Zwischenablage oder Dock so verkleinern, dass es rasch in der Seite ist
    static func jpeg(from data: Data) -> Data? {
        if data.starts(with: Data("%PDF-".utf8)) { return PDFDocument(data: data).flatMap(pages).flatMap { jpeg($0, quality: 0.85) } }
        return CIImage(data: data, options: [.applyOrientationProperty: true]).flatMap { jpeg(shrink(atOrigin($0), longest: 3400), quality: 0.85) }
    }

    // ---------------------------------------------------------------- Schieflage
    private static func letters(_ pieces: [Piece]) -> Int { pieces.reduce(0) { $0 + $1.text.count } }

    /// Lange Zeilen verraten die Neigung genauer als kurze, darum zaehlt die Breite mit.
    private static func middleTilt(_ pieces: [Piece]) -> CGFloat {
        let known = pieces.filter { $0.text.count > 4 && abs($0.tilt) < 0.6 }.sorted { $0.tilt < $1.tilt }
        let half = known.reduce(0) { $0 + $1.frame.width } / 2
        var sum: CGFloat = 0
        for piece in known {
            sum += piece.frame.width
            if sum >= half { return piece.tilt }
        }
        return 0
    }
}
