import SwiftUI

/// La caja de la billetera: el cajero escaneó el «Mi QR» del cliente (CPW1.…). Se ve quién es, su saldo aquí y su nivel,
/// y se cobra con su saldo o se le recarga el efectivo que pagó. El código vale 30 s: si vence, se escanea de nuevo.
struct WalletRegisterView: View {
    let businessId: String
    @State var code: String

    @Environment(\.dismiss) private var dismiss
    @State private var lookup: WalletLookup?
    @State private var loading = false
    @State private var mode = RegisterMode.charge
    @State private var amount = ""
    @State private var confirming = false
    @State private var busy = false
    @State private var error: String?
    @State private var result: RegisterResult?
    @State private var rescanning = false
    @State private var rescanned: String?
    @FocusState private var amountFocused: Bool

    /// Recarga en efectivo: de L 10 a L 5,000 por vez (como la API).
    private static let minTopup = 1_000
    private static let maxTopup = 500_000

    enum RegisterMode: Hashable {
        case charge, topup
    }

    struct RegisterResult {
        let mode: RegisterMode
        let cents: Int
        let balanceCents: Int
        let pointsEarned: Int
        let loyalty: String?
        let customerName: String
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if let result {
                        resultPanel(result)
                    } else if let lookup {
                        customerPanel(lookup)
                        actionPanel
                    } else if loading {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 40)
                    } else if let error {
                        VStack(alignment: .leading, spacing: 12) {
                            Notice(text: error)
                            rescanButton
                        }
                        .card()
                    }
                }
                .padding(Theme.gutter)
            }
            .scrollDismissesKeyboard(.interactively)
            .screenBackground()
            .navigationTitle("Billetera del cliente")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button(result == nil ? "Cancelar" : "Cerrar") { dismiss() } }
            }
            .confirmationDialog(confirmTitle, isPresented: $confirming, titleVisibility: .visible) {
                Button(confirmButton) { Task { await submit() } }
                Button("Cancelar", role: .cancel) {}
            } message: {
                Text(confirmMessage)
            }
            .fullScreenCover(isPresented: $rescanning, onDismiss: afterRescan) {
                ScannerView(onFound: { _ in }, onWallet: { rescanned = $0 })
            }
        }
        .task { await load() }
    }

    // MARK: - Partes

    private func customerPanel(_ lookup: WalletLookup) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(lookup.customer.name)
                .font(.title2.weight(.bold))
                .foregroundStyle(Theme.ink)
            HStack(alignment: .firstTextBaseline) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Saldo aquí").font(.subheadline).foregroundStyle(Theme.muted)
                    Text(Fmt.lempiras(lookup.balanceCents))
                        .font(.title.weight(.bold))
                        .monospacedDigit()
                        .foregroundStyle(Theme.ink)
                }
                Spacer()
                if let level = lookup.level, !level.name.isEmpty {
                    VStack(alignment: .trailing, spacing: 2) {
                        Text("Nivel").font(.subheadline).foregroundStyle(Theme.muted)
                        Text(level.name).font(.headline).foregroundStyle(Theme.ink)
                    }
                }
            }
        }
        .card()
        .accessibilityElement(children: .combine)
    }

    private var actionPanel: some View {
        VStack(alignment: .leading, spacing: 14) {
            Picker("Qué vas a hacer", selection: $mode) {
                Text("Cobrar con saldo").tag(RegisterMode.charge)
                Text("Recargar efectivo").tag(RegisterMode.topup)
            }
            .pickerStyle(.segmented)
            .onChange(of: mode) { error = nil }

            FieldLabel(mode == .charge ? "Monto a cobrar" : "Efectivo que recibiste")
            LempirasField(label: "Monto", text: $amount, focus: $amountFocused)
            FinePrint(mode == .charge
                ? "Se descuenta de su saldo y, en el mismo paso, se le suma su premio en tu programa."
                : "De \(Fmt.lempiras(Self.minTopup)) a \(Fmt.lempiras(Self.maxTopup)) por vez. El saldo queda para usarlo aquí.")
            if let error { Notice(text: error) }
            Button {
                ask()
            } label: {
                BusyLabel(title: actionTitle, busy: busy)
            }
            .buttonStyle(PrimaryButtonStyle())
            .disabled(busy || cents == nil)
            if error != nil { rescanButton }
        }
        .card()
    }

    private func resultPanel(_ result: RegisterResult) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            Notice(
                text: result.mode == .charge
                    ? "Cobraste \(Fmt.lempiras(result.cents)) a \(result.customerName)"
                    : "Recargaste \(Fmt.lempiras(result.cents)) a \(result.customerName)",
                tone: .success
            )
            VStack(spacing: 0) {
                resultRow("Saldo nuevo aquí", Fmt.lempiras(result.balanceCents))
                Divider()
                resultRow("Puntos ganados", BilleteraStore.signedPoints(result.pointsEarned))
                if let loyalty = result.loyalty, !loyalty.isEmpty {
                    Divider()
                    resultRow("En tu programa", loyalty)
                }
            }
            Button("Listo") { dismiss() }
                .buttonStyle(PrimaryButtonStyle())
        }
        .card()
    }

    private func resultRow(_ label: String, _ value: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            Text(label).font(.subheadline).foregroundStyle(Theme.muted)
            Spacer(minLength: 8)
            Text(value)
                .font(.headline)
                .monospacedDigit()
                .foregroundStyle(Theme.ink)
                .multilineTextAlignment(.trailing)
        }
        .padding(.vertical, 10)
        .accessibilityElement(children: .combine)
    }

    private var rescanButton: some View {
        Button {
            rescanning = true
        } label: {
            Label("Escanear su QR de nuevo", systemImage: "qrcode.viewfinder")
        }
        .buttonStyle(SecondaryButtonStyle())
    }

    // MARK: - Textos

    private var cents: Int? { Fmt.parseLempiras(amount) }

    private var actionTitle: String {
        let money = cents.map(Fmt.lempiras) ?? ""
        switch mode {
        case .charge: return cents == nil ? "Cobrar con saldo" : "Cobrar \(money) con saldo"
        case .topup: return cents == nil ? "Recargar efectivo" : "Recargar \(money)"
        }
    }

    private var confirmTitle: String {
        let money = Fmt.lempiras(cents ?? 0)
        return mode == .charge ? "¿Cobrar \(money) con saldo?" : "¿Recibiste \(money) en efectivo?"
    }

    private var confirmButton: String {
        let money = Fmt.lempiras(cents ?? 0)
        return mode == .charge ? "Cobrar \(money)" : "Recibí \(money) en efectivo"
    }

    private var confirmMessage: String {
        let name = lookup?.customer.name ?? "el cliente"
        return mode == .charge ? "Se descuenta del saldo de \(name) en este negocio." : "Se le carga a \(name) para usarlo en este negocio."
    }

    // MARK: - Acciones

    private func load() async {
        loading = true
        error = nil
        do {
            lookup = try await APIClient.shared.request("POST", "/businesses/\(businessId)/wallet/lookup", json: ["code": code])
        } catch is CancellationError {
        } catch {
            lookup = nil
            self.error = error.localizedDescription
            Haptics.error()
        }
        loading = false
    }

    private func ask() {
        amountFocused = false
        guard let cents else { return }
        if mode == .topup, !(Self.minTopup...Self.maxTopup).contains(cents) {
            error = "La recarga es de \(Fmt.lempiras(Self.minTopup)) a \(Fmt.lempiras(Self.maxTopup))"
            Haptics.error()
            return
        }
        error = nil
        confirming = true
    }

    private func submit() async {
        guard let cents, !busy else { return }
        busy = true
        error = nil
        do {
            switch mode {
            case .charge:
                let done: WalletChargeResult = try await APIClient.shared.request(
                    "POST", "/businesses/\(businessId)/wallet/charge", json: ["code": code, "amount_cents": cents]
                )
                result = RegisterResult(
                    mode: .charge,
                    cents: done.chargedCents,
                    balanceCents: done.balanceCents,
                    pointsEarned: done.pointsEarned ?? 0,
                    loyalty: done.loyalty,
                    customerName: done.customer?.name ?? lookup?.customer.name ?? "Cliente"
                )
            case .topup:
                let done: WalletTopupResult = try await APIClient.shared.request(
                    "POST", "/businesses/\(businessId)/wallet/topup", json: ["code": code, "amount_cents": cents]
                )
                result = RegisterResult(
                    mode: .topup,
                    cents: done.loadedCents,
                    balanceCents: done.balanceCents,
                    pointsEarned: done.pointsEarned ?? 0,
                    loyalty: nil,
                    customerName: done.customer?.name ?? lookup?.customer.name ?? "Cliente"
                )
            }
            Haptics.success()
        } catch is CancellationError {
        } catch {
            self.error = error.localizedDescription
            Haptics.error()
        }
        busy = false
    }

    private func afterRescan() {
        guard let next = rescanned else { return }
        rescanned = nil
        code = next
        Task { await load() }
    }
}
