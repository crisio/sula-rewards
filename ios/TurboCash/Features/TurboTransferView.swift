import SwiftUI

// Enviar saldo a otro celular con cuenta (src/pages/account/Transfer.tsx): primero se revisa a quién y cuánto, y luego
// se envía (POST /me/wallet/transfer). Los saldos circulan dentro de la billetera, sin mover fondos FIAT.

private struct TransferResult: Decodable {
    let balanceCents: Int
    let to: Person

    struct Person: Decodable {
        let name: String
    }
}

struct TurboTransferView: View {
    @Environment(Session.self) private var session
    @Environment(BilleteraStore.self) private var billetera
    @Environment(\.dismiss) private var dismiss
    @State private var phone = ""
    @State private var amount = ""
    @State private var touched = false
    @State private var reviewing = false
    @State private var busy = false
    @State private var error: String?
    @State private var sent: (name: String, cents: Int, balance: Int)?

    private var to: String? {
        guard let digits = Fmt.phoneDigits(phone) else { return nil }
        return "+504" + digits
    }

    private var cents: Int? { Fmt.parseLempiras(amount) }

    private var problems: [String] {
        var list: [String] = []
        if touched && to == nil { list.append("Escribe un celular de Honduras: 8 dígitos que empiezan con 2, 3, 7, 8 o 9.") }
        if touched && cents == nil { list.append("Escribe cuánto quieres enviar, por ejemplo 150.") }
        if let to, to == session.user?.phone { list.append("Ese es tu propio celular.") }
        if let cents, let balance = billetera.account?.balanceCents, cents > balance {
            list.append("No te alcanza: tienes \(Fmt.lempiras(balance)).")
        }
        return list
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 18) {
                if let sent {
                    done(sent)
                } else if billetera.account?.transfer == false {
                    ContentUnavailableView("Aquí no se puede enviar saldo", systemImage: "arrow.left.arrow.right",
                                           description: Text("El saldo es de cada comercio."))
                } else if reviewing, let to, let cents {
                    review(to: to, cents: cents)
                } else {
                    form
                }
            }
            .padding(20)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(Theme.bg)
        .navigationTitle("Enviar saldo")
        .navigationBarTitleDisplayMode(.inline)
    }

    private var form: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 14) {
                ArtImage(art: .transfer, size: 64)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Tu saldo").font(TurboFont.font(15)).foregroundStyle(Theme.muted)
                    Text(billetera.account.map { Fmt.lempiras($0.balanceCents) } ?? "…")
                        .font(TurboFont.font(26, .bold))
                        .monospacedDigit()
                        .foregroundStyle(Theme.ink)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Text("Envía saldo a otra persona con su celular. Le llega al instante y no cuesta nada.")
                .font(TurboFont.font(16))
                .foregroundStyle(Theme.ink)
            labeled("Celular") {
                TextField("9999-0001", text: $phone)
                    .keyboardType(.phonePad)
                    .textContentType(.telephoneNumber)
            }
            labeled("Cuánto (L)") {
                TextField("150", text: $amount)
                    .keyboardType(.decimalPad)
                    .monospacedDigit()
            }
            if let first = problems.first { Notice(text: first) }
            Button("Revisar") {
                touched = true
                error = nil
                if problems.isEmpty, to != nil, cents != nil { reviewing = true }
            }
            .buttonStyle(PillSolidStyle())
        }
    }

    private func review(to: String, cents: Int) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Revisa tu envío").font(TurboFont.font(24, .heavy)).foregroundStyle(Theme.ink)
            VStack(spacing: 0) {
                fact("Para", Fmt.phone(to))
                Divider()
                fact("Monto", Fmt.lempiras(cents))
                Divider()
                fact("Te queda", Fmt.lempiras(max(0, (billetera.account?.balanceCents ?? 0) - cents)))
            }
            .padding(.horizontal, 16)
            .background(Theme.surface, in: .rect(cornerRadius: 18))
            .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(Theme.line))
            if let error { Notice(text: error) }
            Button {
                Task { await send(to: to, cents: cents) }
            } label: {
                if busy { ProgressView().tint(.white) } else { Text("Enviar \(Fmt.lempiras(cents))") }
            }
            .buttonStyle(PillSolidStyle())
            .disabled(busy)
            Button("Cambiar") { reviewing = false }
                .buttonStyle(PillOutlineStyle())
        }
    }

    private func done(_ sent: (name: String, cents: Int, balance: Int)) -> some View {
        VStack(spacing: 16) {
            ArtImage(art: .wallet, size: 110)
            Text("Envío listo").font(TurboFont.font(26, .heavy)).foregroundStyle(Theme.ink)
            Text("Enviaste \(Fmt.lempiras(sent.cents)) a \(sent.name).")
                .font(TurboFont.font(17))
                .foregroundStyle(Theme.ink)
                .multilineTextAlignment(.center)
            Text("Tu saldo: \(Fmt.lempiras(sent.balance))").font(TurboFont.font(17, .bold)).monospacedDigit()
            Button("Listo") { dismiss() }.buttonStyle(PillSolidStyle())
            Button("Enviar a alguien más") {
                self.sent = nil
                reviewing = false
                phone = ""
                amount = ""
                touched = false
            }
            .buttonStyle(PillOutlineStyle())
        }
        .frame(maxWidth: .infinity)
    }

    private func labeled<Content: View>(_ label: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(TurboFont.font(14, .semibold)).foregroundStyle(Theme.ink)
            content()
                .font(TurboFont.font(18))
                .padding(.horizontal, 14)
                .frame(height: 52)
                .background(Theme.surface, in: .rect(cornerRadius: 14))
                .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(Theme.line))
        }
    }

    private func fact(_ label: String, _ value: String) -> some View {
        HStack {
            Text(label).font(TurboFont.font(15)).foregroundStyle(Theme.muted)
            Spacer()
            Text(value).font(TurboFont.font(16, .bold)).monospacedDigit().foregroundStyle(Theme.ink)
        }
        .padding(.vertical, 12)
    }

    private func send(to: String, cents: Int) async {
        guard !busy else { return }
        busy = true
        error = nil
        do {
            let result: TransferResult = try await APIClient.shared.request("POST", "/me/wallet/transfer", json: ["phone": to, "amount_cents": cents])
            sent = (result.to.name, cents, result.balanceCents)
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
