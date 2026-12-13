import SwiftUI

// Cargar una gift card con el saldo de la billetera (src/pages/account/GiftCardLoad.tsx): se elige la tarjeta y el
// monto, y el saldo pasa a la gift card (POST /me/wallet/giftcard). No da puntos: ya se dieron al recargar.

private struct GiftCardLoadResult: Decodable {
    let balanceCents: Int
    let loadedCents: Int
    let card: CustomerCard
}

struct TurboGiftCardView: View {
    /// La gift card con que se abre (desde su tarjeta en Billetera); sin ella, la primera.
    var cardId: String?

    @Environment(WalletStore.self) private var wallet
    @Environment(BilleteraStore.self) private var billetera
    @Environment(\.dismiss) private var dismiss
    @State private var selected: String?
    @State private var amount = ""
    @State private var touched = false
    @State private var busy = false
    @State private var error: String?
    @State private var done: GiftCardLoadResult?

    private var gifts: [CustomerCard] { (wallet.cards ?? []).filter { $0.program.type == .giftcard } }
    private var card: CustomerCard? { gifts.first { $0.id == (selected ?? cardId) } ?? gifts.first }
    private var cents: Int? { Fmt.parseLempiras(amount) }

    private var problems: [String] {
        var list: [String] = []
        if touched && cents == nil { list.append("Escribe cuánto quieres cargar, por ejemplo 150.") }
        if let cents, cents < 100 { list.append("Lo mínimo es \(Fmt.lempiras(100)).") }
        if let cents, let balance = billetera.account?.balanceCents, cents > balance {
            list.append("No te alcanza: tienes \(Fmt.lempiras(balance)).")
        }
        return list
    }

    var body: some View {
        Group {
            if let done {
                finished(done)
            } else if billetera.account?.transfer == false {
                ContentUnavailableView("Se carga en caja", systemImage: "giftcard",
                                       description: Text("Aquí el saldo es de cada comercio: la gift card se recarga en su caja."))
            } else if wallet.cards != nil, gifts.isEmpty {
                ContentUnavailableView("Todavía no tienes gift cards", systemImage: "giftcard",
                                       description: Text("Cuando un comercio te dé una, aquí la cargas con tu saldo."))
            } else if let card {
                form(card)
            } else {
                ProgressView()
            }
        }
        .background(Theme.bg)
        .navigationTitle("Cargar gift card")
        .navigationBarTitleDisplayMode(.inline)
        .task { if wallet.cards == nil { await wallet.refresh() } }
    }

    private func form(_ card: CustomerCard) -> some View {
        Form {
            Section {
                HStack(spacing: 14) {
                    ArtImage(art: .wallet, size: 40)
                    Text("Tu saldo")
                    Spacer()
                    Text(billetera.account.map { Fmt.lempiras($0.balanceCents) } ?? "…").font(.title3.bold()).monospacedDigit()
                }
                .accessibilityElement(children: .combine)
            }
            Section("Gift card") {
                ForEach(gifts) { gift in
                    Button {
                        selected = gift.id
                    } label: {
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(gift.business.name).foregroundStyle(Theme.ink)
                                Text("Saldo: \(Fmt.lempiras(gift.balanceCents))").font(.footnote).foregroundStyle(Theme.muted).monospacedDigit()
                            }
                            Spacer()
                            if gift.id == card.id {
                                Image(systemName: "checkmark").foregroundStyle(Turbo.inkBrand).fontWeight(.semibold)
                            }
                        }
                    }
                }
            }
            Section {
                TextField("Monto", text: $amount, prompt: Text("Monto en lempiras"))
                    .keyboardType(.decimalPad)
                    .monospacedDigit()
            } footer: {
                if let first = problems.first {
                    Text(first).foregroundStyle(Theme.danger)
                } else {
                    Text("Sale de tu saldo y queda en la gift card para usarla en \(card.business.name). No se puede deshacer.")
                }
            }
            if let error {
                Section { Text(error).foregroundStyle(Theme.danger) }
            }
        }
        .scrollDismissesKeyboard(.interactively)
        .turboBottomAction {
            Button {
                touched = true
                error = nil
                if problems.isEmpty, let cents { Task { await load(card: card, cents: cents) } }
            } label: {
                if busy { ProgressView().tint(.white) } else { Text(cents.map { "Cargar \(Fmt.lempiras($0))" } ?? "Cargar") }
            }
            .buttonStyle(PillSolidStyle())
            .disabled(busy)
        }
    }

    private func finished(_ done: GiftCardLoadResult) -> some View {
        ContentUnavailableView {
            Label("Gift card cargada", systemImage: "checkmark.circle.fill")
                .foregroundStyle(Theme.success)
        } description: {
            Text("Cargaste \(Fmt.lempiras(done.loadedCents)) a tu gift card de \(done.card.business.name).\nSaldo de la gift card: \(Fmt.lempiras(done.card.balanceCents))\nTu saldo: \(Fmt.lempiras(done.balanceCents))")
        }
        .turboBottomAction {
            Button("Listo") { dismiss() }.buttonStyle(PillSolidStyle())
        }
    }

    private func load(card: CustomerCard, cents: Int) async {
        guard !busy else { return }
        busy = true
        error = nil
        do {
            let result: GiftCardLoadResult = try await APIClient.shared.request("POST", "/me/wallet/giftcard", json: ["card_id": card.id, "amount_cents": cents])
            done = result
            wallet.upsert(result.card)
            Haptics.success()
            await billetera.refresh()
        } catch is CancellationError {
        } catch {
            self.error = error.localizedDescription
            Haptics.error()
        }
        busy = false
    }
}
