import SwiftUI
import UIKit

// Inicio (src/pages/rewards/Inicio.tsx): el saludo como título grande de iOS, la tarjeta con el saldo y «Recargar», los
// puntos y el nivel; los accesos con los íconos 3D, las promociones en un carrusel y las tarjetas del cliente.

struct TurboHomeView: View {
    @Environment(Session.self) private var session
    @Environment(BilleteraStore.self) private var billetera
    @Environment(WalletStore.self) private var wallet
    @Environment(TurboNav.self) private var nav

    var body: some View {
        ScrollView {
            VStack(spacing: 22) {
                BalanceCard()
                Shortcuts()
                Banners(promotions: nav.promotions)
                myCards
                Button {
                    nav.go(.comercios)
                } label: {
                    HStack(spacing: 14) {
                        ArtImage(art: .store, size: 40)
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Comercios de la red").font(.headline).foregroundStyle(Theme.ink)
                            Text("Dónde pagar con tu saldo y sumar premios").font(.subheadline).foregroundStyle(Theme.muted)
                        }
                        Spacer()
                        Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary)
                    }
                    .padding(16)
                    .background(Theme.surface, in: .rect(cornerRadius: 22))
                }
                .buttonStyle(.plain)
            }
            .padding(.horizontal, 16)
            .padding(.top, 6)
            .padding(.bottom, 24)
        }
        .background(Theme.bg)
        .navigationTitle(hello)
        .turboToolbar()
        .refreshable {
            async let a: Void = billetera.refresh()
            async let b: Void = wallet.refresh()
            async let c: Void = nav.loadPromotions()
            _ = await (a, b, c)
        }
    }

    /// «Hola, Andrea» con el primer nombre; sin nombre, «Inicio».
    private var hello: String {
        let first = session.user?.fullName?.trimmingCharacters(in: .whitespaces).split(separator: " ").first.map(String.init) ?? ""
        return first.isEmpty ? "Inicio" : "Hola, \(first)"
    }

    @ViewBuilder private var myCards: some View {
        if let cards = wallet.cards {
            VStack(alignment: .leading, spacing: 12) {
                Text("Tus tarjetas")
                    .font(.title2.bold())
                    .foregroundStyle(Theme.ink)
                    .accessibilityAddTraits(.isHeader)
                if cards.isEmpty {
                    Text("Todavía no tienes tarjetas. Busca un comercio y únete a su programa.")
                        .font(TurboFont.font(15))
                        .foregroundStyle(Theme.muted)
                } else {
                    ScrollView(.horizontal) {
                        LazyHStack(spacing: 12) {
                            ForEach(cards) { card in
                                NavigationLink(value: CustomerRoute.card(card.id)) {
                                    WalletCardView(
                                        type: card.program.type,
                                        color: card.program.color,
                                        businessName: card.business.name,
                                        headline: card.headline,
                                        logoURL: card.business.logoURL,
                                        stamps: card.stamps,
                                        stampsGoal: card.program.stampsGoal
                                    )
                                    .frame(width: 290)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        .scrollTargetLayout()
                    }
                    .scrollTargetBehavior(.viewAligned)
                    .scrollIndicators(.hidden)
                    .scrollClipDisabled()
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

/// La tarjeta del saldo: la billetera 3D, el saldo, «Recargar», los puntos y el nivel.
private struct BalanceCard: View {
    @Environment(BilleteraStore.self) private var billetera

    var body: some View {
        let account = billetera.account
        VStack(spacing: 16) {
            HStack(spacing: 14) {
                ArtImage(art: .wallet, size: 64)
                VStack(alignment: .leading, spacing: 0) {
                    Text("Saldo").font(TurboFont.font(17)).foregroundStyle(Theme.ink)
                    Text(account.map { Fmt.lempiras($0.balanceCents) } ?? (billetera.error != nil ? "—" : "…"))
                        .font(TurboFont.font(28, .bold, relativeTo: .title))
                        .monospacedDigit()
                        .foregroundStyle(Theme.ink)
                        .minimumScaleFactor(0.6)
                        .lineLimit(1)
                }
                .accessibilityElement(children: .combine)
                Spacer(minLength: 0)
            }
            NavigationLink(value: TurboRoute.recargar) {
                Label("Recargar", systemImage: "plus")
            }
            .buttonStyle(PillSolidStyle())

            if let error = billetera.error, account == nil {
                Button("No pudimos cargar tu saldo. Intentar de nuevo") { Task { await billetera.refresh() } }
                    .font(TurboFont.font(15, .semibold))
                    .foregroundStyle(Turbo.inkBrand)
                    .accessibilityHint(error)
            }

            Divider()

            HStack(spacing: 12) {
                NavigationLink(value: TurboRoute.estado) {
                    stat(icon: AnyView(CoinPoints(size: 30)), value: account.map { Fmt.number($0.points) } ?? "…", label: "Puntos")
                }
                NavigationLink {
                    TurboCuentaView(pushed: true)
                } label: {
                    stat(icon: AnyView(LevelStar(level: account?.level?.name ?? "", size: 24)), value: levelValue(account), label: account?.level?.name ?? "Nivel")
                }
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal, 18)
        .padding(.top, 18)
        .padding(.bottom, 14)
        .background(Theme.surface, in: .rect(cornerRadius: 22))
    }

    private func levelValue(_ account: WalletAccount?) -> String {
        guard let account else { return "…" }
        if let next = account.level?.next { return "\(Fmt.number(account.lifetimePoints))/\(Fmt.number(next.min))" }
        return Fmt.number(account.lifetimePoints)
    }

    private func stat(icon: AnyView, value: String, label: String) -> some View {
        HStack(spacing: 10) {
            icon.frame(width: 30)
            VStack(alignment: .leading, spacing: 0) {
                Text(value).font(.headline).monospacedDigit().foregroundStyle(Theme.ink)
                Text(label).font(.subheadline).foregroundStyle(Theme.muted)
            }
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity)
        .contentShape(.rect)
        .accessibilityElement(children: .combine)
    }
}

/// Los accesos con los íconos 3D de la presentación: Recargar, Pagar, Enviar y Comercios.
private struct Shortcuts: View {
    @Environment(TurboNav.self) private var nav

    var body: some View {
        HStack(spacing: 8) {
            tile(.card, "Recargar") { nav.open(.recargar) }
            tile(.phone, "Pagar") { nav.showingQR = true }
            tile(.transfer, "Enviar") { nav.open(.transferir) }
            tile(.store, "Comercios") { nav.go(.comercios) }
        }
    }

    private func tile(_ art: Art, _ title: String, action: @escaping () -> Void) -> some View {
        Button {
            Haptics.tap()
            action()
        } label: {
            VStack(spacing: 6) {
                ArtImage(art: art, size: 56)
                Text(title)
                    .font(TurboFont.font(13, .semibold, relativeTo: .caption))
                    .foregroundStyle(Theme.ink)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .frame(maxWidth: .infinity)
            .padding(.top, 12)
            .padding(.bottom, 10)
            .background(Turbo.soft, in: .rect(cornerRadius: 22))
        }
        .buttonStyle(.plain)
    }
}

/// Las promociones de la red, una por pantalla, con los puntitos debajo; pasan solas cada 5 s.
private struct Banners: View {
    let promotions: [FeedPromotion]?
    @Environment(TurboNav.self) private var nav
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var index = 0

    var body: some View {
        let list = Array((promotions ?? []).prefix(6))
        if promotions == nil {
            RoundedRectangle(cornerRadius: 22).fill(Turbo.soft).frame(height: 196)
        } else if list.isEmpty {
            Button {
                nav.open(.recargar)
            } label: {
                banner(kicker: "Recarga y gana", title: "1 punto por cada L 10", text: "Recarga tu saldo con tu tarjeta y paga con tu QR en los comercios de la red.", until: nil, style: 0)
            }
            .buttonStyle(.plain)
        } else {
            VStack(spacing: 10) {
                TabView(selection: $index) {
                    ForEach(Array(list.enumerated()), id: \.element.id) { i, p in
                        banner(kicker: p.business.name, title: p.title, text: p.body, until: p.endsOn, style: i % 3)
                            .tag(i)
                    }
                }
                .tabViewStyle(.page(indexDisplayMode: .never))
                .frame(height: 210)
                if list.count > 1 {
                    HStack(spacing: 6) {
                        ForEach(list.indices, id: \.self) { i in
                            Capsule()
                                .fill(i == index ? Turbo.orange : Color(uiColor: .tertiaryLabel))
                                .frame(width: i == index ? 22 : 8, height: 8)
                        }
                    }
                    .animation(.easeOut(duration: 0.2), value: index)
                    .accessibilityHidden(true)
                }
            }
            .task(id: list.count) {
                guard list.count > 1, !reduceMotion else { return }
                while !Task.isCancelled {
                    try? await Task.sleep(for: .seconds(5))
                    if Task.isCancelled { return }
                    withAnimation { index = (index + 1) % list.count }
                }
            }
        }
    }

    private func banner(kicker: String, title: String, text: String?, until: String?, style: Int) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Spacer(minLength: 0)
            Text(kicker).font(TurboFont.font(14, .semibold))
            Text(title).font(TurboFont.font(26, .heavy, relativeTo: .title)).lineLimit(2).minimumScaleFactor(0.8)
            if let text, !text.isEmpty { Text(text).font(TurboFont.font(16)).lineLimit(2) }
            if let until { Text(Fmt.until(until)).font(TurboFont.font(13)).opacity(0.9) }
        }
        .foregroundStyle(Color.white)
        .padding(22)
        .frame(maxWidth: .infinity, minHeight: 196, maxHeight: 196, alignment: .leading)
        .background {
            ZStack {
                Turbo.banners[style % Turbo.banners.count]
                Circle().fill(Color.white.opacity(0.08)).frame(width: 220).offset(x: 140, y: -70)
                Circle().fill(Color.white.opacity(0.08)).frame(width: 120).offset(x: 40, y: 40)
            }
        }
        .clipShape(.rect(cornerRadius: 22))
        .accessibilityElement(children: .combine)
    }
}
