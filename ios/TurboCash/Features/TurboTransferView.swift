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
        Group {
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
        .background(Theme.bg)
        .navigationTitle("Enviar saldo")
        .navigationBarTitleDisplayMode(.inline)
    }

    private var form: some View {
        Form {
            Section {
                HStack(spacing: 14) {
                    ArtImage(art: .transfer, size: 40)
                    Text("Tu saldo")
                    Spacer()
                    Text(billetera.account.map { Fmt.lempiras($0.balanceCents) } ?? "…").font(.title3.bold()).monospacedDigit()
                }
                .accessibilityElement(children: .combine)
            }
            Section {
                TextField("Celular", text: $phone, prompt: Text("Celular (9999-0001)"))
                    .keyboardType(.phonePad)
                    .textContentType(.telephoneNumber)
                TextField("Monto", text: $amount, prompt: Text("Monto en lempiras"))
                    .keyboardType(.decimalPad)
                    .monospacedDigit()
            } footer: {
                if let first = problems.first {
                    Text(first).foregroundStyle(Theme.danger)
                } else {
                    Text("Envía saldo a otra persona con su celular. Le llega al instante y no cuesta nada.")
                }
            }
        }
        .scrollDismissesKeyboard(.interactively)
        .turboBottomAction {
            Button("Revisar") {
                touched = true
                error = nil
                if problems.isEmpty, to != nil, cents != nil { reviewing = true }
            }
            .buttonStyle(PillSolidStyle())
        }
    }

    private func review(to: String, cents: Int) -> some View {
        List {
            Section("Revisa tu envío") {
                LabeledContent("Para", value: Fmt.phone(to))
                LabeledContent("Monto", value: Fmt.lempiras(cents))
                LabeledContent("Te queda", value: Fmt.lempiras(max(0, (billetera.account?.balanceCents ?? 0) - cents)))
            }
            .monospacedDigit()
            if let error {
                Section { Text(error).foregroundStyle(Theme.danger) }
            }
            Section {
                Button("Cambiar los datos") { reviewing = false }
            }
        }
        .turboBottomAction {
            Button {
                Task { await send(to: to, cents: cents) }
            } label: {
                if busy { ProgressView().tint(.white) } else { Text("Enviar \(Fmt.lempiras(cents))") }
            }
            .buttonStyle(PillSolidStyle())
            .disabled(busy)
        }
    }

    private func done(_ sent: (name: String, cents: Int, balance: Int)) -> some View {
        ContentUnavailableView {
            Label("Envío listo", systemImage: "checkmark.circle.fill")
                .foregroundStyle(Theme.success)
        } description: {
            Text("Enviaste \(Fmt.lempiras(sent.cents)) a \(sent.name).\nTu saldo: \(Fmt.lempiras(sent.balance))")
        } actions: {
            Button("Enviar a alguien más") {
                self.sent = nil
                reviewing = false
                phone = ""
                amount = ""
                touched = false
            }
        }
        .turboBottomAction {
            Button("Listo") { dismiss() }.buttonStyle(PillSolidStyle())
        }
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
