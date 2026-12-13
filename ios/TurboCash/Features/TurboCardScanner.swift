import AVFoundation
import SwiftUI
import UIKit
import VisionKit

// Escanear la tarjeta (como src/components/CardScanner.tsx en la web): la cámara lee el texto de la tarjeta con
// VisionKit, que marca encima lo que va reconociendo, y sobre el marco se ve el número que leímos (solo cuenta lo que
// está dentro del marco; las letras que se confunden con números, como S y 5, se corrigen). El número se
// acepta cuando pasa el dígito de control (Luhn) y se lee igual dos veces. Todo pasa dentro del iPhone: la foto no se
// guarda ni se manda a ningún lado, y de la tarjeta la app solo se queda con la marca y los últimos 4 dígitos.

struct CardScanResult {
    let number: String
    let expiry: String?
    let name: String?
}

/// Lo que se busca en el texto que lee la cámara.
enum CardTextParser {
    private static let expiryPattern = try? NSRegularExpression(pattern: "(?<!\\d)(0[1-9]|1[0-2])\\s?[/-]\\s?(\\d{4}|\\d{2})(?!\\d)")

    /// Palabras que no son el nombre de la persona.
    private static let notNames: Set<String> = [
        "VISA", "MASTERCARD", "AMERICAN", "EXPRESS", "DEBIT", "DEBITO", "DÉBITO", "CREDIT", "CREDITO", "CRÉDITO", "VALID",
        "THRU", "VALIDA", "HASTA", "DESDE", "MEMBER", "SINCE", "GOOD", "BANK", "BANCO", "PLATINUM", "GOLD", "CLASSIC",
        "SIGNATURE", "INFINITE", "BLACK", "BUSINESS", "ELECTRON", "INTERNATIONAL", "INTERNACIONAL", "CARD", "TARJETA",
        "WORLD", "ELITE", "PREMIUM", "HONDURAS", "CONTACTLESS", "EXPIRES", "VENCE", "CLIENTE", "DESDE",
    ]

    /// Letras que la cámara confunde con números en la letra de las tarjetas.
    private static let lookalikes: [Character: Character] = [
        "O": "0", "o": "0", "D": "0", "Q": "0", "I": "1", "l": "1", "|": "1", "i": "1",
        "Z": "2", "z": "2", "S": "5", "s": "5", "G": "6", "b": "6", "B": "8", "-": " ",
    ]

    /// Las líneas que parecen números de tarjeta (13 a 19 dígitos, o grupos de 4 a 6 dígitos que juntos los suman).
    static func candidates(in texts: [String]) -> [String] {
        var candidates: [String] = []
        var groups = ""
        for text in texts {
            let trimmed = text.trimmingCharacters(in: .whitespaces)
            // Solo se cambian letras parecidas en líneas que ya son casi todo números.
            let realDigits = trimmed.filter { $0.isASCII && $0.isNumber }.count
            let fixed = realDigits >= 3 && realDigits * 4 >= trimmed.filter({ $0 != " " }).count * 3
                ? String(trimmed.map { lookalikes[$0] ?? $0 })
                : trimmed
            guard fixed.allSatisfy({ ($0.isASCII && $0.isNumber) || $0 == " " }) else { continue }
            let digits = CardRules.digits(fixed)
            if (13...19).contains(digits.count) { candidates.append(digits) }
            if (4...6).contains(digits.count) { groups += digits }
        }
        if (13...19).contains(groups.count) { candidates.append(groups) }
        return candidates
    }

    /// El número de la tarjeta, si alguno pasa el dígito de control (Luhn).
    static func number(in texts: [String]) -> String? {
        candidates(in: texts).first { CardRules.luhn($0) }
    }

    /// El vencimiento «MM/AA»: si hay dos fechas (desde y hasta), la más lejana.
    static func expiry(in texts: [String]) -> String? {
        guard let regex = expiryPattern else { return nil }
        var best: (key: Int, value: String)?
        for text in texts {
            let range = NSRange(text.startIndex..., in: text)
            for match in regex.matches(in: text, range: range) {
                guard let m = Range(match.range(at: 1), in: text), let y = Range(match.range(at: 2), in: text) else { continue }
                let month = String(text[m])
                let year = String(text[y].suffix(2))
                guard let mm = Int(month), let yy = Int(year) else { continue }
                let key = yy * 100 + mm
                if best == nil || key > best!.key { best = (key, "\(month)/\(year)") }
            }
        }
        return best?.value
    }

    /// El nombre: una línea de 2 a 4 palabras en mayúsculas, sin números ni palabras de la tarjeta.
    static func name(in texts: [String]) -> String? {
        for text in texts {
            let clean = text.trimmingCharacters(in: .whitespaces)
            guard clean == clean.uppercased(), clean.allSatisfy({ $0.isLetter || $0 == " " || $0 == "." }) else { continue }
            let words = clean.split(separator: " ").map(String.init)
            guard (2...4).contains(words.count), words.allSatisfy({ $0.count >= 2 }) else { continue }
            if words.contains(where: { notNames.contains($0) }) { continue }
            return clean
        }
        return nil
    }
}

struct TurboCardScannerView: View {
    let onResult: (CardScanResult) -> Void
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @State private var access = AVCaptureDevice.authorizationStatus(for: .video)
    @State private var reading: String?
    @State private var lastNumber: String?
    @State private var expiry: String?
    @State private var name: String?
    @State private var found = false
    @State private var invalid = false

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            if !DataScannerViewController.isSupported || !DataScannerViewController.isAvailable {
                message("Este iPhone no puede leer tarjetas con la cámara. Escribe los datos a mano.")
            } else {
                switch access {
                case .authorized: camera
                case .notDetermined: ProgressView().tint(.white)
                default: denied
                }
            }
            VStack {
                HStack {
                    Spacer()
                    Button {
                        dismiss()
                    } label: {
                        Image(systemName: "xmark")
                            .font(.system(size: 20, weight: .bold))
                            .foregroundStyle(Color.white)
                            .frame(width: 44, height: 44)
                            .background(.black.opacity(0.45), in: .circle)
                    }
                    .accessibilityLabel("Cerrar")
                }
                .padding(16)
                Spacer()
            }
        }
        .task {
            guard access == .notDetermined else { return }
            _ = await AVCaptureDevice.requestAccess(for: .video)
            access = AVCaptureDevice.authorizationStatus(for: .video)
        }
    }

    private var camera: some View {
        ZStack {
            CardTextScanner(onTexts: read)
                .ignoresSafeArea()
            GeometryReader { geo in
                let frame = CardFrame.rect(in: geo.size)
                ZStack(alignment: .bottomLeading) {
                    RoundedRectangle(cornerRadius: 18)
                        .strokeBorder(frameColor, lineWidth: 4)
                    if let reading {
                        VStack(alignment: .leading, spacing: 6) {
                            Text(reading)
                                .font(.system(size: 24, weight: .bold, design: .monospaced))
                            if invalid {
                                Text("Ese número no es de una tarjeta válida").font(TurboFont.font(15, .semibold))
                            } else if let expiry {
                                Text("Vence \(expiry)").font(TurboFont.font(15, .semibold))
                            }
                        }
                        .foregroundStyle(Color.white)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 10)
                        .background(.black.opacity(0.6), in: .rect(cornerRadius: 12))
                        .padding(14)
                        .transition(.opacity)
                    }
                }
                .frame(width: frame.width, height: frame.height)
                .position(x: frame.midX, y: frame.midY)
                Text(found ? "¡Listo! Leímos tu tarjeta" : "Pon tu tarjeta dentro del marco")
                    .font(TurboFont.font(18, .bold))
                    .foregroundStyle(Color.white)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 10)
                    .background(.black.opacity(0.55), in: .capsule)
                    .position(x: frame.midX, y: frame.minY - 40)
                Text("Solo leemos lo que está dentro del marco, y no sale de tu iPhone.")
                    .font(TurboFont.font(14))
                    .foregroundStyle(Color.white)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 8)
                    .background(.black.opacity(0.55), in: .capsule)
                    .frame(width: frame.width)
                    .position(x: frame.midX, y: frame.maxY + 40)
            }
            .ignoresSafeArea()
            .allowsHitTesting(false)
            .animation(.easeOut(duration: 0.2), value: reading)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(found ? "Leímos tu tarjeta" : "Cámara: pon tu tarjeta dentro del marco")
    }

    private var frameColor: Color {
        if found { return Color(hex: 0x22C55E) }
        return invalid ? Color(hex: 0xEF4444) : Color(hex: 0xFF9A4A)
    }

    private var denied: some View {
        VStack(spacing: 16) {
            message("Para escanear tu tarjeta, permite la cámara en Ajustes.")
            Button("Abrir Ajustes") {
                if let url = URL(string: UIApplication.openSettingsURLString) { openURL(url) }
            }
            .buttonStyle(PillSolidStyle())
            .padding(.horizontal, 40)
        }
    }

    private func message(_ text: String) -> some View {
        Text(text)
            .font(TurboFont.font(18, .semibold))
            .foregroundStyle(Color.white)
            .multilineTextAlignment(.center)
            .padding(30)
    }

    private func read(_ texts: [String]) {
        guard !found else { return }
        if let e = CardTextParser.expiry(in: texts) { expiry = e }
        if let n = CardTextParser.name(in: texts) { name = n }
        guard let number = CardTextParser.number(in: texts) else {
            // Se leyó un número con forma de tarjeta pero no pasa el dígito de control: se muestra para que se sepa
            // que la cámara sí lee, y se avisa que no es válido (pasa con las tarjetas de muestra).
            if let other = CardTextParser.candidates(in: texts).first {
                reading = CardRules.grouped(other)
                invalid = true
            }
            return
        }
        reading = CardRules.grouped(number)
        invalid = false
        // Se acepta cuando el mismo número sale dos veces seguidas.
        if number == lastNumber {
            found = true
            Haptics.success()
            let result = CardScanResult(number: number, expiry: expiry, name: name)
            Task {
                try? await Task.sleep(for: .milliseconds(700))
                onResult(result)
                dismiss()
            }
        }
        lastNumber = number
    }
}

/// El marco de la tarjeta, al centro de la pantalla completa: lo dibuja la vista y con él se descarta lo que la
/// cámara lee fuera (otros números alrededor).
enum CardFrame {
    static func rect(in size: CGSize) -> CGRect {
        let width = size.width * 0.86
        let height = width / 1.586
        return CGRect(x: (size.width - width) / 2, y: (size.height - height) / 2, width: width, height: height)
    }

    /// El marco con un poco de holgura, para lo que queda en el borde.
    static func readingArea(in size: CGSize) -> CGRect {
        let frame = rect(in: size)
        return frame.insetBy(dx: -frame.width * 0.06, dy: -frame.height * 0.15)
    }
}

/// DataScannerViewController de VisionKit para texto: marca encima lo que reconoce y nos pasa las líneas.
private struct CardTextScanner: UIViewControllerRepresentable {
    let onTexts: ([String]) -> Void

    func makeUIViewController(context: Context) -> DataScannerViewController {
        let scanner = DataScannerViewController(
            recognizedDataTypes: [.text()],
            qualityLevel: .accurate,
            recognizesMultipleItems: true,
            isHighFrameRateTrackingEnabled: false,
            isPinchToZoomEnabled: true,
            isGuidanceEnabled: false,
            isHighlightingEnabled: true
        )
        scanner.delegate = context.coordinator
        Task { if !scanner.isScanning { try? scanner.startScanning() } }
        return scanner
    }

    func updateUIViewController(_ scanner: DataScannerViewController, context: Context) {
        context.coordinator.onTexts = onTexts
        if !scanner.isScanning { try? scanner.startScanning() }
    }

    static func dismantleUIViewController(_ scanner: DataScannerViewController, coordinator: Coordinator) {
        scanner.stopScanning()
    }

    func makeCoordinator() -> Coordinator { Coordinator(onTexts: onTexts) }

    final class Coordinator: NSObject, DataScannerViewControllerDelegate {
        var onTexts: ([String]) -> Void

        init(onTexts: @escaping ([String]) -> Void) {
            self.onTexts = onTexts
        }

        func dataScanner(_ dataScanner: DataScannerViewController, didAdd addedItems: [RecognizedItem], allItems: [RecognizedItem]) {
            report(allItems, in: dataScanner.view)
        }

        func dataScanner(_ dataScanner: DataScannerViewController, didUpdate updatedItems: [RecognizedItem], allItems: [RecognizedItem]) {
            report(allItems, in: dataScanner.view)
        }

        private func report(_ items: [RecognizedItem], in view: UIView) {
            let area = CardFrame.readingArea(in: view.bounds.size)
            let texts = items.compactMap { item -> String? in
                guard case .text(let text) = item else { return nil }
                let b = item.bounds
                let center = CGPoint(x: (b.topLeft.x + b.bottomRight.x) / 2, y: (b.topLeft.y + b.bottomRight.y) / 2)
                return area.contains(center) ? text.transcript : nil
            }
            if !texts.isEmpty { onTexts(texts) }
        }
    }
}
