import SwiftUI
import UIKit

// «Mi saldo»: la billetera del cliente (solo en las marcas que la tienen, ver Core/Billetera.swift). Su saldo, sus puntos
// y su nivel, el QR para caja, el estado de cuenta y cómo recargar. Transferir no va en la app.

/// El resumen arriba de «Mis tarjetas»: abre «Mi saldo» y tiene el atajo a Mi QR.
struct BalanceSummary: View {
    let account: WalletAccount
    let showQR: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            NavigationLink(value: CustomerRoute.balance) {
                HStack(spacing: 14) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Mi saldo").font(.subheadline.weight(.semibold)).foregroundStyle(Theme.muted)
                        Text(Fmt.lempiras(account.balanceCents))
                            .font(.title.weight(.bold))
                            .monospacedDigit()
                            .foregroundStyle(Theme.ink)
                        Text(pointsLine)
                            .font(.subheadline)
                            .monospacedDigit()
                            .foregroundStyle(Theme.muted)
                    }
                    Spacer()
                    Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(Theme.muted)
                }
                .contentShape(.rect)
            }
            .buttonStyle(.plain)
            .accessibilityHint("Abre tu saldo, tu estado de cuenta y cómo recargar")

            Button(action: showQR) {
                Label("Mi QR para pagar", systemImage: "qrcode")
            }
            .buttonStyle(SecondaryButtonStyle())
        }
        .card()
    }

    private var pointsLine: String {
        let points = "\(Fmt.number(account.points)) puntos"
        guard let level = account.level, !level.name.isEmpty else { return points }
        return "\(points), nivel \(level.name)"
    }
}

/// «Mi saldo»: el saldo (y el de cada negocio), los puntos y el nivel, Mi QR, el estado de cuenta y recargar.
struct SaldoView: View {
    @Environment(BilleteraStore.self) private var billetera
    @State private var showingQR = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if let account = billetera.account {
                    balancePanel(account)
                    levelPanel(account)
                    linksPanel
                } else if billetera.available == false {
                    ContentUnavailableView("Aquí no hay billetera", systemImage: "wallet.pass", description: Text("Tus tarjetas siguen en «Mis tarjetas»."))
                } else if let error = billetera.error {
                    Notice(text: error)
                } else {
                    ProgressView().frame(maxWidth: .infinity).padding(.top, 40)
                }
            }
            .padding(.horizontal, Theme.gutter)
            .padding(.bottom, 32)
        }
        .screenBackground()
        .navigationTitle("Mi saldo")
        .refreshable { await billetera.refresh() }
        .task { await billetera.refresh() }
        .fullScreenCover(isPresented: $showingQR, onDismiss: { Task { await billetera.refresh() } }) {
            WalletQRView()
        }
    }

    private func balancePanel(_ account: WalletAccount) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            VStack(alignment: .leading, spacing: 4) {
                Text("Tu saldo").font(.subheadline.weight(.semibold)).foregroundStyle(Theme.muted)
                Text(Fmt.lempiras(account.balanceCents))
                    .font(.system(size: 40, weight: .heavy, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(Theme.ink)
                    .minimumScaleFactor(0.6)
                    .lineLimit(1)
            }
            Button {
                showingQR = true
            } label: {
                Label("Mi QR", systemImage: "qrcode")
            }
            .buttonStyle(PrimaryButtonStyle())

            if account.perBusiness {
                Divider()
                Text("Tu saldo en cada negocio").font(.headline).foregroundStyle(Theme.ink)
                if account.balances.isEmpty {
                    FinePrint("Paga en efectivo en caja y muestra tu QR: te cargan el saldo en ese negocio.")
                } else {
                    VStack(spacing: 0) {
                        ForEach(account.balances) { row in
                            HStack(spacing: 12) {
                                BusinessLogo(url: row.business.logoURL, name: row.business.name, size: 36)
                                Text(row.business.name)
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(Theme.ink)
                                    .lineLimit(2)
                                Spacer(minLength: 8)
                                Text(Fmt.lempiras(row.balanceCents))
                                    .font(.subheadline.weight(.semibold))
                                    .monospacedDigit()
                                    .foregroundStyle(Theme.ink)
                            }
                            .padding(.vertical, 8)
                            .accessibilityElement(children: .combine)
                            if row.id != account.balances.last?.id { Divider().padding(.leading, 48) }
                        }
                    }
                }
            }
        }
        .card()
    }

    private func levelPanel(_ account: WalletAccount) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Tus puntos").font(.subheadline.weight(.semibold)).foregroundStyle(Theme.muted)
                    Text(Fmt.number(account.points))
                        .font(.title2.weight(.bold))
                        .monospacedDigit()
                        .foregroundStyle(Theme.ink)
                }
                Spacer()
                if let level = account.level, !level.name.isEmpty {
                    VStack(alignment: .trailing, spacing: 2) {
                        Text("Nivel").font(.subheadline.weight(.semibold)).foregroundStyle(Theme.muted)
                        Text(level.name).font(.title3.weight(.bold)).foregroundStyle(Theme.ink)
                    }
                }
            }
            if let level = account.level {
                ProgressView(value: level.progress)
                    .tint(Theme.accent)
                    .accessibilityLabel("Avance al siguiente nivel")
                if let next = level.next {
                    let missing = max(0, next.min - account.lifetimePoints)
                    FinePrint("Te faltan \(Fmt.number(missing)) \(missing == 1 ? "punto" : "puntos") para \(next.name).")
                } else {
                    FinePrint("Llegaste al nivel más alto.")
                }
            }
            FinePrint("Ganas 1 punto por cada L 10 que recargas o pagas con tu saldo.")
        }
        .card()
    }

    private var linksPanel: some View {
        VStack(spacing: 0) {
            NavigationLink(value: CustomerRoute.statement) {
                linkRow("Estado de cuenta", systemImage: "list.bullet.rectangle")
            }
            .buttonStyle(.plain)
            Divider().padding(.leading, 40)
            NavigationLink(value: CustomerRoute.topup) {
                linkRow("Recargar", systemImage: "plus.circle")
            }
            .buttonStyle(.plain)
        }
        .card(padding: 12)
    }

    private func linkRow(_ title: String, systemImage: String) -> some View {
        HStack(spacing: 14) {
            Image(systemName: systemImage)
                .font(.title3)
                .foregroundStyle(Theme.accent)
                .frame(width: 26)
                .accessibilityHidden(true)
            Text(title).font(.headline).foregroundStyle(Theme.ink)
            Spacer()
            Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(Theme.muted)
        }
        .padding(.vertical, 12)
        .contentShape(.rect)
    }
}

/// Mi QR: el código de pago (POST /me/wallet/pay-code) que vale 30 s y se renueva solo, con la cuenta regresiva.
struct WalletQRView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var qr: UIImage?
    @State private var expiresAt: Date?
    @State private var error: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 18) {
                    VStack(spacing: 14) {
                        ZStack {
                            if let qr {
                                Image(uiImage: qr)
                                    .interpolation(.none)
                                    .resizable()
                                    .scaledToFit()
                                    .accessibilityLabel("Tu QR para pagar en caja")
                            } else if error == nil {
                                ProgressView().tint(Color(hex: 0x1D1B26))
                            } else {
                                Image(systemName: "qrcode")
                                    .font(.system(size: 80))
                                    .foregroundStyle(Color(hex: 0x6B6880).opacity(0.4))
                                    .accessibilityHidden(true)
                            }
                        }
                        .frame(maxWidth: 280, minHeight: 240, maxHeight: 280)
                        countdown
                    }
                    .padding(24)
                    .frame(maxWidth: .infinity)
                    .background(Color.white, in: .rect(cornerRadius: Theme.radius))

                    if let error { Notice(text: error) }

                    Text("Muéstralo en caja para pagar con tu saldo, recargar en efectivo y sumar tus premios")
                        .font(.headline)
                        .multilineTextAlignment(.center)
                        .foregroundStyle(Theme.ink)
                    FinePrint("El código cambia cada 30 segundos para que nadie más lo pueda usar.")
                }
                .padding(Theme.gutter)
            }
            .screenBackground()
            .navigationTitle("Mi QR")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cerrar") { dismiss() } }
            }
        }
        .task { await keepFresh() }
    }

    @ViewBuilder private var countdown: some View {
        if let expiresAt, qr != nil {
            TimelineView(.periodic(from: .now, by: 1)) { context in
                let seconds = max(0, Int(expiresAt.timeIntervalSince(context.date).rounded(.up)))
                Text("Se renueva en \(seconds) s")
                    .font(.subheadline.weight(.semibold))
                    .monospacedDigit()
                    .foregroundStyle(Color(hex: 0x6B6880))
            }
        }
    }

    /// Pide un código, lo muestra hasta un segundo antes de que venza y pide otro. Si falla, lo intenta cada 5 s.
    private func keepFresh() async {
        while !Task.isCancelled {
            do {
                let payCode: WalletPayCode = try await APIClient.shared.request("POST", "/me/wallet/pay-code")
                let expiry = BilleteraStore.expiry(of: payCode)
                qr = QRCode.image(for: payCode.code)
                expiresAt = expiry
                error = nil
                try await Task.sleep(for: .seconds(max(1, expiry.timeIntervalSinceNow - 1)))
            } catch is CancellationError {
                return
            } catch {
                qr = nil
                expiresAt = nil
                self.error = error.localizedDescription
                do { try await Task.sleep(for: .seconds(5)) } catch { return }
            }
        }
    }
}

/// Estado de cuenta: los movimientos en lempiras o en puntos (GET /me/wallet/movements?type=).
struct StatementView: View {
    @State private var type = "lempiras"
    @State private var movements: [WalletMovement]?
    @State private var error: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Picker("Ver", selection: $type) {
                    Text("Lempiras").tag("lempiras")
                    Text("Puntos").tag("puntos")
                }
                .pickerStyle(.segmented)

                if let movements {
                    if movements.isEmpty {
                        ContentUnavailableView(
                            "Todavía no hay movimientos",
                            systemImage: "list.bullet.rectangle",
                            description: Text(type == "lempiras" ? "Aquí verás tus recargas y tus pagos con saldo." : "Aquí verás los puntos que ganas.")
                        )
                    } else {
                        VStack(spacing: 0) {
                            ForEach(movements) { movement in
                                row(movement)
                                if movement.id != movements.last?.id { Divider() }
                            }
                        }
                        .card(padding: 14)
                    }
                } else if let error {
                    VStack(alignment: .leading, spacing: 12) {
                        Notice(text: error)
                        Button("Intentar de nuevo") { Task { await load() } }
                            .buttonStyle(SecondaryButtonStyle())
                    }
                    .card()
                } else {
                    ProgressView().frame(maxWidth: .infinity).padding(.top, 40)
                }
            }
            .padding(.horizontal, Theme.gutter)
            .padding(.bottom, 32)
        }
        .screenBackground()
        .navigationTitle("Estado de cuenta")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await load() }
        .task(id: type) {
            movements = nil
            error = nil
            await load()
        }
    }

    private func row(_ movement: WalletMovement) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(movement.title).font(.headline).foregroundStyle(Theme.ink)
                if let detail = movement.detail, !detail.isEmpty {
                    Text(detail).font(.subheadline).foregroundStyle(Theme.muted)
                }
                Text(Fmt.dateTime(movement.createdAt)).font(.footnote).foregroundStyle(Theme.muted)
            }
            Spacer(minLength: 8)
            let value = type == "lempiras" ? movement.cents : movement.points
            Text(type == "lempiras" ? BilleteraStore.signedLempiras(value) : BilleteraStore.signedPoints(value))
                .font(.headline)
                .monospacedDigit()
                .foregroundStyle(value > 0 ? Theme.success : Theme.ink)
                .fixedSize()
        }
        .padding(.vertical, 10)
        .accessibilityElement(children: .combine)
    }

    private func load() async {
        let requested = type
        do {
            let list: [WalletMovement] = try await APIClient.shared.request("GET", "/me/wallet/movements", query: ["type": requested])
            guard requested == type else { return }
            movements = list
            error = nil
        } catch is CancellationError {
        } catch {
            guard requested == type else { return }
            if movements == nil { self.error = error.localizedDescription }
        }
    }
}

/// Recargar: en caja, en efectivo, mostrando Mi QR. Donde hay recarga de prueba («demo»), además el pago de prueba.
struct TopupView: View {
    @Environment(BilleteraStore.self) private var billetera
    @State private var showingQR = false
    @State private var demoCents = 50_000
    @State private var busy = false
    @State private var error: String?
    @State private var done: String?

    private static let demoAmounts = [20_000, 50_000, 100_000, 200_000]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                cashPanel
                if billetera.account?.demoTopup == true { demoPanel }
            }
            .padding(.horizontal, Theme.gutter)
            .padding(.bottom, 32)
        }
        .screenBackground()
        .navigationTitle("Recargar")
        .navigationBarTitleDisplayMode(.inline)
        .fullScreenCover(isPresented: $showingQR, onDismiss: { Task { await billetera.refresh() } }) {
            WalletQRView()
        }
    }

    private var cashPanel: some View {
        VStack(alignment: .leading, spacing: 14) {
            SectionTitle("Recarga en caja")
            step(1, "Paga en efectivo en la caja del negocio.")
            step(2, "Muestra tu QR: el cajero lo escanea y te carga el saldo.")
            step(3, billetera.account?.perBusiness == true
                ? "Listo: el saldo es de ese negocio y lo usas ahí."
                : "Listo: el saldo se suma a tu billetera.")
            Button {
                showingQR = true
            } label: {
                Label("Mostrar mi QR", systemImage: "qrcode")
            }
            .buttonStyle(PrimaryButtonStyle())
        }
        .card()
    }

    private func step(_ number: Int, _ text: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            Text("\(number)")
                .font(.subheadline.weight(.bold))
                .foregroundStyle(Theme.accent)
                .frame(width: 26, height: 26)
                .background(Theme.accent.opacity(0.14), in: .circle)
            Text(text)
                .font(.body)
                .foregroundStyle(Theme.ink)
                .fixedSize(horizontal: false, vertical: true)
        }
        .accessibilityElement(children: .combine)
    }

    private var demoPanel: some View {
        VStack(alignment: .leading, spacing: 14) {
            SectionTitle("Pago de prueba")
            FinePrint("Es una demo: no se cobra nada y no se piden datos de ninguna tarjeta.")
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
                ForEach(Self.demoAmounts, id: \.self) { cents in
                    let selected = cents == demoCents
                    Button {
                        demoCents = cents
                    } label: {
                        Text("L \(Fmt.number(cents / 100))")
                            .font(.headline)
                            .monospacedDigit()
                            .frame(maxWidth: .infinity, minHeight: 44)
                            .foregroundStyle(selected ? Color.white : Theme.ink)
                            .background(selected ? Theme.accent : Theme.sunken, in: .capsule)
                            .overlay(Capsule().strokeBorder(selected ? Color.clear : Theme.line))
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(selected ? .isSelected : [])
                }
            }
            if let done { Notice(text: done, tone: .success) }
            if let error { Notice(text: error) }
            Button {
                Task { await demoTopup() }
            } label: {
                if busy { ProgressView() } else { Text("Recargar \(Fmt.lempiras(demoCents)) de prueba") }
            }
            .buttonStyle(SecondaryButtonStyle())
            .disabled(busy)
        }
        .card()
    }

    private func demoTopup() async {
        guard !busy else { return }
        busy = true
        error = nil
        done = nil
        do {
            let result: WalletDemoTopup = try await APIClient.shared.request(
                "POST", "/me/wallet/topup", json: ["amount_cents": demoCents, "method": "demo"]
            )
            let earned = result.pointsEarned ?? 0
            done = "Recargaste \(Fmt.lempiras(demoCents)). Tu saldo: \(Fmt.lempiras(result.balanceCents))."
                + (earned > 0 ? " Ganaste \(Fmt.number(earned)) \(earned == 1 ? "punto" : "puntos")." : "")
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
