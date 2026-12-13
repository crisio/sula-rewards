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
                ContentUnavailableView {
                    Label("No pudimos cargar tu saldo", systemImage: "wifi.exclamationmark")
                } description: {
                    Text(error)
                } actions: {
                    Button("Intentar de nuevo") { Task { await billetera.refresh() } }
                }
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
            Form {
                Section {
                    HStack(spacing: 14) {
                        CoinL(size: 40)
                        Text("Lempiras disponibles")
                        Spacer()
                        Text(Fmt.lempiras(billetera.account?.balanceCents ?? account.balanceCents))
                            .font(.title3.bold())
                            .monospacedDigit()
                    }
                    .accessibilityElement(children: .combine)
                }

                Section {
                    HStack(spacing: 8) {
                        Text("L").font(.title.bold()).foregroundStyle(Theme.muted)
                        TextField("200", text: $amount)
                            .keyboardType(.decimalPad)
                            .focused($amountFocused)
                            .font(.title.bold())
                            .monospacedDigit()
                            .accessibilityLabel("Monto en lempiras")
                            .onChange(of: amount) {
                                let clean = String(amount.filter { $0.isNumber || $0 == "." || $0 == "," }.prefix(8))
                                if clean != amount { amount = clean }
                            }
                    }
                } header: {
                    Text("¿Cuánto quieres recargar?")
                } footer: {
                    Text(helpText).foregroundStyle(problem == nil ? Theme.muted : Theme.danger)
                }

                Section {
                    if methods.list.isEmpty {
                        HStack(spacing: 14) {
                            ArtImage(art: .card, size: 44)
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Sin tarjeta").font(.headline)
                                Text("Agrega una tarjeta de crédito o débito.").font(.subheadline).foregroundStyle(Theme.muted)
                            }
                        }
                    } else {
                        ForEach(methods.list) { m in methodRow(m) }
                            .onDelete { offsets in
                                for i in offsets {
                                    let id = methods.list[i].id
                                    if selected == id { selected = nil }
                                    methods.remove(id)
                                }
                            }
                    }
                    NavigationLink(value: TurboRoute.agregarTarjeta) {
                        Label("Agregar tarjeta", systemImage: "plus.circle.fill")
                            .foregroundStyle(Turbo.inkBrand)
                    }
                } header: {
                    Text("Método de pago").id("metodos")
                } footer: {
                    if hint {
                        Text("Para recargar, agrega tu tarjeta\(methods.list.isEmpty ? "" : " o elige una de tus tarjetas").")
                            .foregroundStyle(Turbo.inkBrand)
                    } else if !methods.list.isEmpty {
                        Text("Desliza una tarjeta a la izquierda para quitarla.")
                    }
                }

                if let error {
                    Section { Text(error).foregroundStyle(Theme.danger) }
                }

                Section {
                    ProcessedBy()
                } footer: {
                    Label("Demostración de \(Turbo.operatorName): no se cobra nada y tus tarjetas no se guardan.", systemImage: "lock.fill")
                }
            }
            .scrollDismissesKeyboard(.interactively)
            .onChange(of: hint) {
                if hint { withAnimation { proxy.scrollTo("metodos", anchor: .top) } }
            }
            .turboBottomAction {
                Button {
                    Task { await submit() }
                } label: {
                    Text(cents.map { "Recargar \(Fmt.lempiras($0))" } ?? "Recargar")
                }
                .buttonStyle(PillSolidStyle())
                .opacity(ready ? 1 : 0.6)
            }
        }
    }

    private var helpText: String {
        if let problem { return problem }
        if let cents { return "Ingresa un monto entre 200 y 2,000 lempiras. Ganas \(Fmt.number(cents / 1000)) puntos." }
        return "Ingresa un monto entre 200 y 2,000 lempiras"
    }

    private var ready: Bool { cents != nil && problem == nil && method != nil }

    private func methodRow(_ m: PaymentMethod) -> some View {
        let on = m.id == method?.id
        return Button {
            selected = m.id
        } label: {
            HStack(spacing: 12) {
                CardBrandBadge(brand: m.brand).frame(width: 46)
                VStack(alignment: .leading, spacing: 1) {
                    Text("\(m.brand.title) •••• \(m.last4)").font(.headline).foregroundStyle(Theme.ink)
                    Text(m.isDefault ? "Predeterminada" : m.name).font(.subheadline).foregroundStyle(Theme.muted)
                }
                Spacer(minLength: 0)
                if on {
                    Image(systemName: "checkmark").font(.headline).foregroundStyle(Turbo.inkBrand)
                }
            }
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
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
            Rectangle().fill(.regularMaterial).ignoresSafeArea()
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
        List {
            Section {
                VStack(spacing: 10) {
                    Image(systemName: "checkmark.circle.fill")
                        .font(.system(size: 64))
                        .foregroundStyle(Theme.success)
                        .accessibilityHidden(true)
                    Text("¡Recarga exitosa!").font(.title2.bold())
                    Text(Fmt.lempiras(receipt.amountCents))
                        .font(.largeTitle.bold())
                        .monospacedDigit()
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 10)
            }
            Section {
                LabeledContent("Pagaste con", value: "\(receipt.method.brand.title) •••• \(receipt.method.last4)")
                LabeledContent("Autorización", value: receipt.authorization)
                LabeledContent("Lempiras disponibles", value: Fmt.lempiras(receipt.balanceCents))
                LabeledContent("Puntos ganados", value: "+\(Fmt.number(receipt.pointsEarned))")
            } footer: {
                ProcessedBy(compact: true)
            }
            .monospacedDigit()
        }
        .navigationBarBackButtonHidden()
        .turboBottomAction {
            Button("Listo", action: done).buttonStyle(PillSolidStyle())
        }
    }
}
