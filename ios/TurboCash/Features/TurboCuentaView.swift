import SwiftUI

// Cuenta (src/pages/rewards/Cuenta.tsx) como lista nativa de iOS: el nivel con su estrella y su avance, los lempiras con
// «Recargar», «Enviar saldo» y «Cargar gift card», los puntos y el estado de cuenta.

struct TurboCuentaView: View {
    /// Abierta desde Inicio (con el botón de regresar de iOS), no como pestaña.
    var pushed = false
    @Environment(BilleteraStore.self) private var billetera

    var body: some View {
        content
            .navigationTitle("Cuenta")
            .navigationBarTitleDisplayMode(pushed ? .inline : .large)
            .modifier(RootToolbar(enabled: !pushed))
            .refreshable { await billetera.refresh() }
            .task { await billetera.refresh() }
    }

    @ViewBuilder private var content: some View {
        if let account = billetera.account {
            List {
                if let level = account.level {
                    Section {
                        levelRow(account, level)
                    }
                }
                Section {
                    HStack(spacing: 14) {
                        CoinL(size: 40)
                        Text("Lempiras")
                        Spacer()
                        Text(Fmt.lempiras(account.balanceCents)).font(.title3.bold()).monospacedDigit()
                    }
                    .accessibilityElement(children: .combine)
                    NavigationLink(value: TurboRoute.recargar) {
                        Label("Recargar", systemImage: "plus.circle")
                    }
                    if account.transfer {
                        NavigationLink(value: TurboRoute.transferir) {
                            Label("Enviar saldo", systemImage: "arrow.left.arrow.right")
                        }
                        NavigationLink(value: TurboRoute.giftcard(nil)) {
                            Label("Cargar gift card", systemImage: "giftcard")
                        }
                    }
                }
                Section {
                    HStack(spacing: 14) {
                        CoinPoints(size: 40)
                        Text("Puntos")
                        Spacer()
                        Text(Fmt.number(account.points)).font(.title3.bold()).monospacedDigit()
                    }
                    .accessibilityElement(children: .combine)
                } footer: {
                    Text("Ganas 1 punto por cada L 10 que recargas.")
                }
                Section {
                    NavigationLink(value: TurboRoute.estado) {
                        Label("Estado de cuenta", systemImage: "list.bullet.rectangle")
                    }
                }
            }
            .listStyle(.insetGrouped)
        } else if billetera.available == false {
            ContentUnavailableView("Aquí no hay billetera", systemImage: "wallet.pass")
        } else if let error = billetera.error {
            ContentUnavailableView {
                Label("No pudimos cargar tu cuenta", systemImage: "wifi.exclamationmark")
            } description: {
                Text(error)
            } actions: {
                Button("Intentar de nuevo") { Task { await billetera.refresh() } }
            }
        } else {
            ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity).background(Theme.bg)
        }
    }

    private func levelRow(_ account: WalletAccount, _ level: WalletLevel) -> some View {
        VStack(spacing: 8) {
            LevelStar(level: level.name, size: 64)
            Text(level.name).font(.title2.bold())
            Text(level.next.map { "\(Fmt.number(account.lifetimePoints)) / \(Fmt.number($0.min)) puntos" } ?? "\(Fmt.number(account.lifetimePoints)) puntos")
                .font(.headline)
                .monospacedDigit()
                .foregroundStyle(Theme.muted)
            ProgressView(value: level.progress)
                .accessibilityLabel("Avance al siguiente nivel")
            Text(level.next.map { "Recarga para ganar puntos y subir a \($0.name)." } ?? "Llegaste al nivel más alto.")
                .font(.subheadline)
                .foregroundStyle(Theme.muted)
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 8)
    }
}

/// El menú y los avisos en la barra, solo cuando la vista es la raíz de la pestaña.
private struct RootToolbar: ViewModifier {
    let enabled: Bool

    func body(content: Content) -> some View {
        if enabled { content.turboToolbar() } else { content }
    }
}
