import SwiftUI

// Recargar (src/pages/rewards/Recargar.tsx): el saldo, «¿Cuánto quieres recargar hoy?» y el método de pago (las
// tarjetas agregadas mientras la app está abierta, o «Agregar método de pago»). Es el modo de prueba de la pasarela de
// ClinPays: a la API llegan solo la marca y los últimos 4 dígitos (POST /me/wallet/topup con method «tarjeta»). Donde
// el dinero es real (`topup` = `caja`) no se muestra: queda la recarga en caja de siempre (TopupView).

/// POST /me/wallet/topup
private struct CardTopupResult: Decodable {
    let balanceCents: Int
    let points: Int?
    let pointsEarned: Int?
}

private struct Receipt {
    let amountCents: Int
    let balanceCents: Int
    let pointsEarned: Int
    let method: PaymentMethod
    let authorization: String
}

struct TurboRecargarView: View {
    @Environment(BilleteraStore.self) private var billetera

    var body: some View {
        Group {
            if let account = billetera.account {
                if account.demoTopup {
                    CardTopupView(account: account)
                } else {
                    TopupView()
                }
            } else if let error = billetera.error {
                VStack(spacing: 12) {
                    Notice(text: error)
                    Button("Intentar de nuevo") { Task { await billetera.refresh() } }
                        .buttonStyle(PillOutlineStyle())
                }
                .padding(20)
            } else {
                ProgressView().task { await billetera.refresh() }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Theme.bg)
        .navigationTitle("Recargar")
        .navigationBarTitleDisplayMode(.inline)
    }
}

// Las reglas de la API: de L 200 a L 2,000 por vez y un saldo de hasta L 20,000.
private let minCents = 20_000
private let maxCents = 200_000
private let maxBalanceCents = 2_000_000

private struct CardTopupView: View {
    let account: WalletAccount
    @Environment(BilleteraStore.self) private var billetera
    @Environment(PaymentMethods.self) private var methods
    @Environment(\.dismiss) private var dismiss
    @State private var amount = "200"
    @State private var selected: String?
    @State private var processing = false
    @State private var error: String?
    @State private var receipt: Receipt?
    @State private var hint = false
    @FocusState private var amountFocused: Bool

    private var cents: Int? {
        let trimmed = amount.trimmingCharacters(in: .whitespaces)
        return trimmed.isEmpty ? nil : Fmt.parseLempiras(trimmed)
    }

    private var problem: String? {
        guard let cents else {
            return amount.trimmingCharacters(in: .whitespaces).isEmpty ? nil : "Escribe el monto en lempiras, por ejemplo 500."
        }
        if cents < minCents || cents > maxCents { return "El monto va de 200 a 2,000 lempiras." }
        if account.balanceCents + cents > maxBalanceCents {
            return "Tu saldo puede llegar hasta \(Fmt.lempiras(maxBalanceCents)): hoy puedes recargar hasta \(Fmt.lempiras(max(0, maxBalanceCents - account.balanceCents)))."
        }
        return nil
    }

    private var method: PaymentMethod? {
        methods.list.first { $0.id == selected } ?? methods.defaultMethod
    }

    var body: some View {
        if let receipt {
            ReceiptView(receipt: receipt) { dismiss() }
        } else {
            form
                .overlay {
                    if processing { ProcessingOverlay(text: "Autorizando con tu banco a través de \(Turbo.operatorName)…") }
                }
        }
    }

    private var form: some View {
        ScrollViewReader { proxy in
            ScrollView {
                VStack(spacing: 0) {
                    VStack(spacing: 6) {
                        CoinL(size: 52)
                        Text("Lempiras disponibles").font(TurboFont.font(18, .semibold)).foregroundStyle(Theme.ink)
                        Text(Fmt.lempiras(billetera.account?.balanceCents ?? account.balanceCents))
                            .font(TurboFont.font(38, .heavy, relativeTo: .largeTitle))
                            .monospacedDigit()
                            .foregroundStyle(Theme.ink)
                    }
                    .accessibilityElement(children: .combine)
                    .padding(.vertical, 20)

                    band

                    VStack(alignment: .leading, spacing: 14) {
                        if let error { Notice(text: error) }
                        Text("Método de pago")
                            .font(TurboFont.font(22, .heavy, relativeTo: .title2))
                            .foregroundStyle(Theme.ink)
                            .accessibilityAddTraits(.isHeader)
                            .id("metodos")
                        if hint {
                            Text("Para recargar, agrega tu tarjeta aquí abajo\(methods.list.isEmpty ? "" : " o elige una de tus tarjetas").")
                                .font(TurboFont.font(15, .semibold))
                                .foregroundStyle(Turbo.inkBrand)
                        }
                        if methods.list.isEmpty {
                            VStack(spacing: 8) {
                                ArtImage(art: .card, size: 110)
                                Text("Sin tarjeta").font(TurboFont.font(18, .bold)).foregroundStyle(Theme.ink)
                                Text("Por favor agrega un método de pago a tu cuenta").font(TurboFont.font(15)).foregroundStyle(Theme.muted)
                            }
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 10)
                        } else {
                            VStack(spacing: 10) {
                                ForEach(methods.list) { m in methodRow(m) }
                            }
                        }
                        NavigationLink(value: TurboRoute.agregarTarjeta) {
                            Label("Agregar método de pago", systemImage: "plus")
                        }
                        .buttonStyle(PillOutlineStyle())
                        .scaleEffect(hint ? 1.03 : 1)
                        .animation(.easeInOut(duration: 0.3).repeatCount(hint ? 3 : 0, autoreverses: true), value: hint)

                        ProcessedBy()
                        Label("Demostración de \(Turbo.operatorName): no se cobra nada y tus tarjetas no se guardan.", systemImage: "lock.fill")
                            .font(TurboFont.font(13))
                            .foregroundStyle(Theme.muted)
                            .frame(maxWidth: .infinity)
                            .multilineTextAlignment(.center)
                    }
                    .padding(20)
                }
            }
            .scrollDismissesKeyboard(.interactively)
            .onChange(of: hint) {
                if hint { withAnimation { proxy.scrollTo("metodos", anchor: .top) } }
            }
        }
    }

    private var band: some View {
        VStack(spacing: 14) {
            Text("¿Cuánto quieres recargar hoy?")
                .font(TurboFont.font(24, .bold, relativeTo: .title2))
                .foregroundStyle(Color.white)
                .multilineTextAlignment(.center)
            TextField("200", text: $amount)
                .keyboardType(.decimalPad)
                .focused($amountFocused)
                .font(TurboFont.font(32, .bold, relativeTo: .title))
                .monospacedDigit()
                .multilineTextAlignment(.center)
                .foregroundStyle(Color(hex: 0x262626))
                .frame(height: 64)
                .background(Color.white, in: .rect(cornerRadius: 12))
                .accessibilityLabel("Monto en lempiras")
                .onChange(of: amount) {
                    let clean = String(amount.filter { $0.isNumber || $0 == "." || $0 == "," }.prefix(8))
                    if clean != amount { amount = clean }
                }
            Text(helpText)
                .font(TurboFont.font(16))
                .foregroundStyle(Color.white.opacity(0.92))
                .multilineTextAlignment(.center)
            Button {
                Task { await submit() }
            } label: {
                Label("Recargar", systemImage: "arrow.down.circle")
            }
            .buttonStyle(PillOnNavyStyle())
            .opacity(ready ? 1 : 0.75)
            if method == nil, cents != nil, problem == nil {
                Text("Agrega un método de pago para recargar.")
                    .font(TurboFont.font(15))
                    .foregroundStyle(Color.white.opacity(0.92))
            }
        }
        .padding(.horizontal, 24)
        .padding(.vertical, 26)
        .frame(maxWidth: .infinity)
        .background(Turbo.band)
    }

    private var helpText: String {
        if let problem { return problem }
        if let cents { return "Ingresa un monto entre 200 y 2,000 lempiras. Ganas \(Fmt.number(cents / 1000)) puntos." }
        return "Ingresa un monto entre 200 y 2,000 lempiras"
    }

    private var ready: Bool { cents != nil && problem == nil && method != nil }

    private func methodRow(_ m: PaymentMethod) -> some View {
        let on = m.id == method?.id
        return HStack(spacing: 8) {
            Button {
                selected = m.id
            } label: {
                HStack(spacing: 12) {
                    Image(systemName: on ? "largecircle.fill.circle" : "circle")
                        .font(.title3)
                        .foregroundStyle(on ? Turbo.inkBrand : Theme.muted)
                    CardBrandBadge(brand: m.brand).frame(width: 46)
                    VStack(alignment: .leading, spacing: 1) {
                        Text("\(m.brand.title) •••• \(m.last4)").font(TurboFont.font(16, .bold)).foregroundStyle(Theme.ink)
                        Text(m.isDefault ? "Predeterminada" : m.name).font(TurboFont.font(14)).foregroundStyle(Theme.muted)
                    }
                    Spacer(minLength: 0)
                }
                .contentShape(.rect)
            }
            .buttonStyle(.plain)
            .accessibilityAddTraits(on ? .isSelected : [])
            Button("Quitar") {
                if selected == m.id { selected = nil }
                methods.remove(m.id)
            }
            .font(TurboFont.font(14, .semibold))
            .foregroundStyle(Turbo.inkBrand)
            .buttonStyle(.plain)
            .accessibilityLabel("Quitar \(m.brand.title) terminada en \(m.last4)")
        }
        .padding(14)
        .background(Theme.surface, in: .rect(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(on ? Turbo.inkBrand : Theme.line, lineWidth: on ? 2 : 1))
    }

    /// Si falta algo, «Recargar» no se apaga: lleva a lo que falta (el monto o «Agregar método de pago»).
    private func submit() async {
        amountFocused = false
        guard let cents, problem == nil else {
            amountFocused = true
            return
        }
        guard let method else {
            hint = true
            try? await Task.sleep(for: .seconds(2.4))
            hint = false
            return
        }
        error = nil
        processing = true
        // La pasarela autoriza con el banco (en la demo, un momento de espera).
        try? await Task.sleep(for: .seconds(1.6))
        do {
            let result: CardTopupResult = try await APIClient.shared.request(
                "POST", "/me/wallet/topup",
                json: ["amount_cents": cents, "method": "tarjeta", "card": ["brand": method.brand.rawValue, "last4": method.last4]]
            )
            Haptics.success()
            receipt = Receipt(
                amountCents: cents,
                balanceCents: result.balanceCents,
                pointsEarned: result.pointsEarned ?? 0,
                method: method,
                authorization: String(Int.random(in: 100_000...999_999))
            )
            await billetera.refresh()
        } catch is CancellationError {
        } catch {
            self.error = error.localizedDescription
            Haptics.error()
        }
        processing = false
    }
}

private struct ProcessingOverlay: View {
    let text: String

    var body: some View {
        ZStack {
            Theme.bg.opacity(0.96).ignoresSafeArea()
            VStack(spacing: 14) {
                ProgressView().controlSize(.large).tint(Turbo.inkBrand)
                Text("Procesando tu pago").font(TurboFont.font(22, .bold)).foregroundStyle(Theme.ink)
                Text(text).font(TurboFont.font(16)).foregroundStyle(Theme.muted).multilineTextAlignment(.center)
                ProcessedBy(compact: true).frame(maxWidth: 300)
            }
            .padding(30)
        }
        .accessibilityElement(children: .combine)
    }
}

private struct ReceiptView: View {
    let receipt: Receipt
    let done: () -> Void

    var body: some View {
        ScrollView {
            VStack(spacing: 16) {
                Image(systemName: "checkmark")
                    .font(.system(size: 40, weight: .bold))
                    .foregroundStyle(Color.white)
                    .frame(width: 84, height: 84)
                    .background(Color(hex: 0x16A34A), in: .circle)
                    .padding(.top, 24)
                    .accessibilityHidden(true)
                Text("¡Recarga exitosa!").font(TurboFont.font(26, .heavy)).foregroundStyle(Theme.ink)
                Text(Fmt.lempiras(receipt.amountCents))
                    .font(TurboFont.font(40, .heavy, relativeTo: .largeTitle))
                    .monospacedDigit()
                    .foregroundStyle(Theme.ink)
                ProcessedBy(compact: true)
                VStack(spacing: 0) {
                    fact("Pagaste con", "\(receipt.method.brand.title) •••• \(receipt.method.last4)")
                    Divider()
                    fact("Autorización", receipt.authorization)
                    Divider()
                    fact("Lempiras disponibles", Fmt.lempiras(receipt.balanceCents))
                    Divider()
                    fact("Puntos ganados", "+\(Fmt.number(receipt.pointsEarned))")
                }
                .padding(.horizontal, 16)
                .background(Theme.surface, in: .rect(cornerRadius: 18))
                .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(Theme.line))
                Button("Listo", action: done).buttonStyle(PillSolidStyle())
            }
            .padding(20)
        }
        .background(Theme.bg)
        .navigationBarBackButtonHidden()
    }

    private func fact(_ label: String, _ value: String) -> some View {
        HStack {
            Text(label).font(TurboFont.font(15)).foregroundStyle(Theme.muted)
            Spacer()
            Text(value).font(TurboFont.font(16, .bold)).monospacedDigit().foregroundStyle(Theme.ink)
        }
        .padding(.vertical, 12)
        .accessibilityElement(children: .combine)
    }
}
