import AVFoundation
import SwiftUI
import UIKit
import VisionKit

// Escanear la tarjeta (como src/components/CardScanner.tsx en la web): la cámara lee el texto de la tarjeta con
// VisionKit, que marca encima lo que va reconociendo, y sobre el marco se ve el número que leímos. El número se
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

    /// El número de la tarjeta, si alguna línea (o las líneas de 4 dígitos juntas) pasa el dígito de control.
    static func number(in texts: [String]) -> String? {
        var candidates: [String] = []
        var groups = ""
        for text in texts {
            let trimmed = text.trimmingCharacters(in: .whitespaces)
            let onlyDigitsAndSpaces = trimmed.allSatisfy { ($0.isASCII && $0.isNumber) || $0 == " " }
            guard onlyDigitsAndSpaces else { continue }
            let digits = CardRules.digits(trimmed)
            if (13...19).contains(digits.count) { candidates.append(digits) }
            if (4...6).contains(digits.count) { groups += digits }
        }
        if (13...19).contains(groups.count) { candidates.append(groups) }
        return candidates.first { CardRules.luhn($0) }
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
                let width = geo.size.width * 0.86
                let height = width / 1.586
                VStack(spacing: 18) {
                    Text(found ? "¡Listo! Leímos tu tarjeta" : "Pon tu tarjeta dentro del marco")
                        .font(TurboFont.font(18, .bold))
                        .foregroundStyle(Color.white)
                        .padding(.horizontal, 16)
                        .padding(.vertical, 10)
                        .background(.black.opacity(0.55), in: .capsule)
                    ZStack(alignment: .bottomLeading) {
                        RoundedRectangle(cornerRadius: 18)
                            .strokeBorder(found ? Color(hex: 0x22C55E) : Color(hex: 0xFF9A4A), lineWidth: 4)
                        if let reading {
                            VStack(alignment: .leading, spacing: 6) {
                                Text(reading)
                                    .font(.system(size: 24, weight: .bold, design: .monospaced))
                                if let expiry { Text("Vence \(expiry)").font(TurboFont.font(15, .semibold)) }
                            }
                            .foregroundStyle(Color.white)
                            .padding(.horizontal, 14)
                            .padding(.vertical, 10)
                            .background(.black.opacity(0.6), in: .rect(cornerRadius: 12))
                            .padding(14)
                            .transition(.opacity)
                        }
                    }
                    .frame(width: width, height: height)
                    Text("Lo que lee la cámara no sale de tu iPhone.")
                        .font(TurboFont.font(14))
                        .foregroundStyle(Color.white.opacity(0.85))
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            .allowsHitTesting(false)
            .animation(.easeOut(duration: 0.2), value: reading)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(found ? "Leímos tu tarjeta" : "Cámara: pon tu tarjeta dentro del marco")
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
        guard let number = CardTextParser.number(in: texts) else { return }
        reading = CardRules.grouped(number)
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
            report(allItems)
        }

        func dataScanner(_ dataScanner: DataScannerViewController, didUpdate updatedItems: [RecognizedItem], allItems: [RecognizedItem]) {
            report(allItems)
        }

        private func report(_ items: [RecognizedItem]) {
            let texts = items.compactMap { item -> String? in
                if case .text(let text) = item { return text.transcript }
                return nil
            }
            if !texts.isEmpty { onTexts(texts) }
        }
    }
}
