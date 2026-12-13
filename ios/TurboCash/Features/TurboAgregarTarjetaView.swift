import SwiftUI

// Agregar método de pago (src/pages/rewards/AgregarTarjeta.tsx): la tarjeta se ve mientras se escribe, se puede
// escanear con la cámara y hay tarjetas de ejemplo. Al guardar solo quedan la marca, los últimos 4 dígitos y el nombre
// (en memoria, ver PaymentMethods); el número completo y el CVV se borran y nunca salen del iPhone.

struct TurboAgregarTarjetaView: View {
    @Environment(PaymentMethods.self) private var methods
    @Environment(\.dismiss) private var dismiss
    @State private var number = ""
    @State private var name = ""
    @State private var expiry = ""
    @State private var cvv = ""
    @State private var makeDefault = true
    @State private var scanning = false
    @State private var touched = false
    @State private var scanned = false
    @FocusState private var focus: Field?

    private enum Field { case number, name, expiry, cvv }

    private var digits: String { CardRules.digits(number) }
    private var brand: CardBrand { CardBrand.detect(digits) }

    private var problems: [String] {
        var list: [String] = []
        if digits.count < 13 || !CardRules.luhn(digits) { list.append("Revisa el número de la tarjeta.") }
        if name.trimmingCharacters(in: .whitespaces).count < 3 { list.append("Escribe el nombre como sale en la tarjeta.") }
        if let p = CardRules.expiryProblem(expiry) { list.append(p) }
        let cvvLength = brand == .amex ? 4 : 3
        if CardRules.digits(cvv).count != cvvLength { list.append("El CVV lleva \(cvvLength) dígitos.") }
        return list
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text("Agregar método de pago")
                    .font(TurboFont.font(26, .bold, relativeTo: .title))
                    .foregroundStyle(Theme.ink)
                    .frame(maxWidth: .infinity)
                ProcessedBy()

                Button(action: fillSample) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Tarjetas de ejemplo").font(TurboFont.font(16, .bold)).foregroundStyle(Turbo.inkBrand)
                        Text("Es una demostración: cualquier tarjeta funciona. Toca para llenar una de ejemplo.")
                            .font(TurboFont.font(14))
                            .foregroundStyle(Theme.ink)
                            .multilineTextAlignment(.leading)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(16)
                    .background(Turbo.soft, in: .rect(cornerRadius: 16))
                }
                .buttonStyle(.plain)

                preview

                Button {
                    scanning = true
                } label: {
                    Label("Escanear tarjeta", systemImage: "camera.viewfinder")
                }
                .buttonStyle(PillOutlineStyle(height: 54))
                if scanned {
                    Notice(text: "Leímos tu tarjeta. Revisa los datos y escribe el CVV.", tone: .success)
                }
                Text("o escribe los datos")
                    .font(TurboFont.font(15))
                    .foregroundStyle(Theme.muted)
                    .frame(maxWidth: .infinity)

                field("Número de tarjeta") {
                    TextField("0000 0000 0000 0000", text: $number)
                        .keyboardType(.numberPad)
                        .textContentType(.creditCardNumber)
                        .focused($focus, equals: .number)
                        .onChange(of: number) {
                            let d = String(CardRules.digits(number).prefix(19))
                            let g = CardRules.grouped(d)
                            if g != number { number = g }
                        }
                }
                field("Nombre en la tarjeta") {
                    TextField("TU NOMBRE", text: $name)
                        .textContentType(.creditCardName)
                        .textInputAutocapitalization(.characters)
                        .autocorrectionDisabled()
                        .focused($focus, equals: .name)
                }
                HStack(spacing: 12) {
                    field("Vence") {
                        TextField("MM/AA", text: $expiry)
                            .keyboardType(.numberPad)
                            .textContentType(.creditCardExpiration)
                            .focused($focus, equals: .expiry)
                            .onChange(of: expiry) {
                                let f = CardRules.formatExpiry(expiry)
                                if f != expiry { expiry = f }
                            }
                    }
                    field("CVV") {
                        SecureField(brand == .amex ? "0000" : "000", text: $cvv)
                            .keyboardType(.numberPad)
                            .textContentType(.creditCardSecurityCode)
                            .focused($focus, equals: .cvv)
                            .onChange(of: cvv) {
                                let d = String(CardRules.digits(cvv).prefix(4))
                                if d != cvv { cvv = d }
                            }
                    }
                }
                Toggle("Usarla como predeterminada", isOn: $makeDefault)
                    .font(TurboFont.font(16, .semibold))
                    .tint(Theme.accent)

                if touched, let first = problems.first { Notice(text: first) }

                Button("Guardar tarjeta", action: save)
                    .buttonStyle(PillSolidStyle())
                Label("El número completo y el CVV no salen de tu iPhone. Solo usamos la marca y los últimos 4 dígitos.", systemImage: "lock.fill")
                    .font(TurboFont.font(13))
                    .foregroundStyle(Theme.muted)
            }
            .padding(20)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(Theme.bg)
        .navigationTitle("Método de pago")
        .navigationBarTitleDisplayMode(.inline)
        .fullScreenCover(isPresented: $scanning) {
            TurboCardScannerView { result in
                number = CardRules.grouped(result.number)
                if let e = result.expiry { expiry = e }
                if let n = result.name, name.isEmpty { name = n }
                scanned = true
                focus = .cvv
            }
        }
    }

    /// La tarjeta como se va a ver: el número tapado salvo los últimos 4, el nombre y el vencimiento.
    private var preview: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                RoundedRectangle(cornerRadius: 6)
                    .fill(LinearGradient(colors: [Color(hex: 0xF2D58A), Color(hex: 0xC9A443)], startPoint: .topLeading, endPoint: .bottomTrailing))
                    .frame(width: 44, height: 34)
                Spacer()
                CardBrandBadge(brand: brand, onDark: true)
            }
            Spacer()
            Text(maskedNumber)
                .font(.system(size: 20, weight: .semibold, design: .monospaced))
                .foregroundStyle(Color.white)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
            Spacer()
            HStack(alignment: .bottom) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Nombre").font(TurboFont.font(11)).opacity(0.7)
                    Text(name.isEmpty ? "TU NOMBRE" : name.uppercased()).font(TurboFont.font(15, .semibold)).lineLimit(1)
                }
                Spacer()
                VStack(alignment: .trailing, spacing: 2) {
                    Text("Vence").font(TurboFont.font(11)).opacity(0.7)
                    Text(expiry.isEmpty ? "MM/AA" : expiry).font(TurboFont.font(15, .semibold)).monospacedDigit()
                }
            }
            .foregroundStyle(Color.white)
        }
        .padding(22)
        .frame(maxWidth: .infinity)
        .aspectRatio(1.586, contentMode: .fit)
        .background(
            LinearGradient(colors: [Color(hex: 0x14344A), Color(hex: 0x0B1F2C)], startPoint: .topLeading, endPoint: .bottomTrailing),
            in: .rect(cornerRadius: 20)
        )
        .overlay(alignment: .topTrailing) {
            Circle().fill(Turbo.orange.opacity(0.25)).frame(width: 160).offset(x: 50, y: -60).clipped()
        }
        .clipShape(.rect(cornerRadius: 20))
        .shadow(color: .black.opacity(0.18), radius: 12, y: 8)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(digits.count >= 4 ? "\(brand.title) terminada en \(digits.suffix(4))" : "Tu tarjeta")
    }

    private var maskedNumber: String {
        guard !digits.isEmpty else { return "•••• •••• •••• ••••" }
        let length = max(digits.count, CardRules.length(brand))
        let shown = String(repeating: "•", count: max(0, length - 4)) + String(digits.suffix(4))
        return CardRules.grouped(shown)
    }

    private func field<Content: View>(_ label: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(TurboFont.font(14, .semibold)).foregroundStyle(Theme.ink)
            content()
                .font(TurboFont.font(18))
                .padding(.horizontal, 14)
                .frame(height: 52)
                .background(Theme.surface, in: .rect(cornerRadius: 14))
                .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(Theme.line))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func fillSample() {
        number = CardRules.grouped("4242424242424242")
        name = "ANDREA PAZ"
        expiry = "12/30"
        cvv = "123"
        focus = nil
    }

    private func save() {
        touched = true
        guard problems.isEmpty else {
            Haptics.error()
            return
        }
        methods.add(brand: brand, last4: String(digits.suffix(4)), name: name.trimmingCharacters(in: .whitespaces), makeDefault: makeDefault)
        // El número completo y el CVV se borran de la pantalla.
        number = ""
        cvv = ""
        Haptics.success()
        dismiss()
    }
}
