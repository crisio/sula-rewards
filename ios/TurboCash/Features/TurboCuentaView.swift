import SwiftUI

// Cuenta (src/pages/rewards/Cuenta.tsx): el nivel con su estrella y su avance, «Recargar», los lempiras con
// «Transferir», los puntos y el estado de cuenta.

struct TurboCuentaView: View {
    /// Abierta desde Inicio (con «Regresar»), no como pestaña.
    var pushed = false
    @Environment(BilleteraStore.self) private var billetera
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                header
                VStack(spacing: 16) {
                    if let account = billetera.account {
                        lempiras(account)
                        points(account)
                        NavigationLink(value: TurboRoute.estado) {
                            HStack(spacing: 14) {
                                ArtImage(art: .docs, size: 40)
                                Text("Estado de cuenta").font(TurboFont.font(17, .bold)).foregroundStyle(Theme.ink)
                                Spacer()
                                Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(Theme.muted)
                            }
                            .padding(16)
                            .background(Theme.surface, in: .rect(cornerRadius: 18))
                            .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(Turbo.cardLine, lineWidth: 1.5))
                        }
                        .buttonStyle(.plain)
                    } else if billetera.available == false {
                        ContentUnavailableView("Aquí no hay billetera", systemImage: "wallet.pass")
                    } else if let error = billetera.error {
                        Notice(text: error)
                    }
                }
                .padding(20)
            }
        }
        // El azul de la cabecera sigue arriba cuando se estira la página.
        .background {
            VStack(spacing: 0) {
                Turbo.navy.frame(height: 420)
                Theme.bg
            }
            .ignoresSafeArea()
        }
        .scrollIndicators(.hidden)
        .toolbar(.hidden, for: .navigationBar)
        .refreshable { await billetera.refresh() }
        .task { await billetera.refresh() }
    }

    private var header: some View {
        VStack(spacing: 10) {
            TurboTopBar(showBack: pushed, onBack: { dismiss() })
            if let account = billetera.account, let level = account.level {
                LevelStar(level: level.name, size: 92)
                    .padding(.top, 6)
                Text(level.name)
                    .font(TurboFont.font(24, .semibold))
                    .foregroundStyle(Color.white)
                Text(level.next.map { "\(Fmt.number(account.lifetimePoints)) / \(Fmt.number($0.min))" } ?? Fmt.number(account.lifetimePoints))
                    .font(TurboFont.font(48, .heavy, relativeTo: .largeTitle))
                    .monospacedDigit()
                    .foregroundStyle(Color.white)
                    .minimumScaleFactor(0.5)
                    .lineLimit(1)
                ProgressView(value: level.progress)
                    .tint(Color.white)
                    .frame(width: 220)
                    .accessibilityLabel("Avance al siguiente nivel")
                Text(level.next.map { "Recarga para ganar puntos y subir a \($0.name)" } ?? "Llegaste al nivel más alto")
                    .font(TurboFont.font(17))
                    .foregroundStyle(Color.white.opacity(0.92))
                    .multilineTextAlignment(.center)
                    .padding(.top, 6)
            } else {
                ProgressView().tint(.white).frame(height: 200)
            }
            NavigationLink(value: TurboRoute.recargar) {
                Label("Recargar", systemImage: "creditcard")
            }
            .buttonStyle(PillOnNavyStyle())
            .padding(.horizontal, 24)
            .padding(.top, 10)
        }
        .padding(.horizontal, 12)
        .padding(.bottom, 26)
        .frame(maxWidth: .infinity)
        .background(Turbo.navy.ignoresSafeArea(edges: .top))
    }

    private func lempiras(_ account: WalletAccount) -> some View {
        VStack(spacing: 14) {
            HStack(spacing: 14) {
                CoinL(size: 56)
                VStack(alignment: .leading, spacing: 0) {
                    Text("Lempiras").font(TurboFont.font(17)).foregroundStyle(Theme.ink)
                    Text(Fmt.lempiras(account.balanceCents))
                        .font(TurboFont.font(28, .bold, relativeTo: .title))
                        .monospacedDigit()
                        .foregroundStyle(Theme.ink)
                }
                .accessibilityElement(children: .combine)
                Spacer()
            }
            if account.transfer {
                NavigationLink(value: TurboRoute.transferir) {
                    Text("Transferir")
                }
                .buttonStyle(PillOutlineStyle())
            }
        }
        .padding(20)
        .background(Theme.surface, in: .rect(cornerRadius: 20))
        .overlay(RoundedRectangle(cornerRadius: 20).strokeBorder(Turbo.cardLine, lineWidth: 1.5))
    }

    private func points(_ account: WalletAccount) -> some View {
        HStack(spacing: 14) {
            CoinPoints(size: 56)
            VStack(alignment: .leading, spacing: 0) {
                Text("Puntos").font(TurboFont.font(17)).foregroundStyle(Theme.ink)
                Text(Fmt.number(account.points))
                    .font(TurboFont.font(28, .bold, relativeTo: .title))
                    .monospacedDigit()
                    .foregroundStyle(Theme.ink)
            }
            Spacer()
        }
        .accessibilityElement(children: .combine)
        .padding(20)
        .background(Theme.surface, in: .rect(cornerRadius: 20))
        .overlay(RoundedRectangle(cornerRadius: 20).strokeBorder(Turbo.cardLine, lineWidth: 1.5))
    }
}
