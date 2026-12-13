import SwiftUI

// Comercios (src/pages/account/Merchants.tsx): los comercios de la red donde se paga con el saldo, con buscador. Y
// Premios: las tarjetas del cliente con su premio; la ruleta y las rifas se juegan en la página de la tarjeta.

struct TurboComerciosView: View {
    @Environment(WalletStore.self) private var wallet
    @State private var businesses: [DirectoryBusiness]?
    @State private var error: String?
    @State private var query = ""

    private var filtered: [DirectoryBusiness] {
        let list = businesses ?? []
        let q = query.trimmingCharacters(in: .whitespaces).folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Fmt.locale)
        guard !q.isEmpty else { return list }
        return list.filter {
            "\($0.name) \($0.category ?? "") \($0.city)".folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Fmt.locale).contains(q)
        }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                TurboPageHead(art: .store, title: "Comercios", text: "Paga con tu saldo y suma puntos en los comercios de \(Turbo.owner).")
                if let businesses {
                    if businesses.isEmpty {
                        ContentUnavailableView("Todavía no hay comercios", systemImage: "storefront")
                    } else {
                        VStack(spacing: 0) {
                            ForEach(filtered) { b in
                                NavigationLink(value: CustomerRoute.business(b.slug)) {
                                    row(b)
                                }
                                .buttonStyle(.plain)
                                if b.id != filtered.last?.id { Divider().padding(.leading, 70) }
                            }
                        }
                        .padding(.horizontal, 16)
                        .background(Theme.surface, in: .rect(cornerRadius: 18))
                        .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(Theme.line))
                        if filtered.isEmpty {
                            Text("No hay comercios con «\(query)».").font(TurboFont.font(15)).foregroundStyle(Theme.muted)
                        }
                    }
                } else if let error {
                    Notice(text: error)
                    Button("Intentar de nuevo") { Task { await load() } }.buttonStyle(PillOutlineStyle())
                } else {
                    ProgressView().frame(maxWidth: .infinity).padding(.top, 30)
                }
            }
            .padding(20)
        }
        .background(Theme.bg)
        .navigationTitle("Comercios")
        .navigationBarTitleDisplayMode(.inline)
        .searchable(text: $query, prompt: "Buscar comercio")
        .refreshable { await load() }
        .task { if businesses == nil { await load() } }
    }

    private func row(_ b: DirectoryBusiness) -> some View {
        let hasCard = wallet.cards?.contains { $0.business.slug == b.slug } ?? false
        return HStack(spacing: 14) {
            BusinessLogo(url: b.logoURL, name: b.name, size: 52)
            VStack(alignment: .leading, spacing: 2) {
                Text(b.name).font(TurboFont.font(17, .bold)).foregroundStyle(Theme.ink).lineLimit(2)
                Text([b.category, b.city].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: ", "))
                    .font(TurboFont.font(14))
                    .foregroundStyle(Theme.muted)
                if hasCard {
                    Text("Tienes su tarjeta").font(TurboFont.font(13, .semibold)).foregroundStyle(Turbo.inkBrand)
                }
            }
            Spacer(minLength: 8)
            Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(Theme.muted)
        }
        .padding(.vertical, 12)
        .contentShape(.rect)
        .accessibilityElement(children: .combine)
    }

    private func load() async {
        do {
            businesses = try await APIClient.shared.request("GET", "/public/businesses")
            error = nil
        } catch is CancellationError {
        } catch {
            if businesses == nil { self.error = error.localizedDescription }
        }
    }
}

struct TurboPremiosView: View {
    @Environment(WalletStore.self) private var wallet
    @Environment(TurboNav.self) private var nav
    @Environment(\.openURL) private var openURL

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                TurboPageHead(art: .hq, title: "Premios", text: "Tus tarjetas de los comercios: sellos, puntos y cashback. La ruleta y las rifas, en cada tarjeta.")
                if let cards = wallet.cards {
                    let withPrizes = cards.filter { $0.program.type != .giftcard }
                    if withPrizes.isEmpty {
                        VStack(spacing: 12) {
                            Text("Cuando tengas tarjetas, aquí salen sus premios.")
                                .font(TurboFont.font(16))
                                .foregroundStyle(Theme.muted)
                                .multilineTextAlignment(.center)
                            Button("Buscar un comercio") { nav.go(.comercios) }.buttonStyle(PillOutlineStyle())
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.top, 10)
                    } else {
                        ForEach(withPrizes) { card in
                            VStack(alignment: .leading, spacing: 10) {
                                NavigationLink(value: CustomerRoute.card(card.id)) {
                                    WalletCardView(
                                        type: card.program.type,
                                        color: card.program.color,
                                        businessName: card.business.name,
                                        headline: card.headline,
                                        logoURL: card.business.logoURL,
                                        reward: card.program.reward,
                                        stamps: card.stamps,
                                        stampsGoal: card.program.stampsGoal
                                    )
                                }
                                .buttonStyle(.plain)
                                if let reward = card.program.reward, !reward.isEmpty {
                                    Label(card.rewards > 0 ? "Tienes \(card.rewards) \(card.rewards == 1 ? "premio" : "premios") para canjear: \(reward)" : "Tu premio: \(reward)",
                                          systemImage: "gift.fill")
                                        .font(TurboFont.font(15, .semibold))
                                        .foregroundStyle(card.rewards > 0 ? Turbo.inkBrand : Theme.ink)
                                }
                                Button {
                                    openURL(Config.cardURL(card.id))
                                } label: {
                                    Label("Ruleta y rifas", systemImage: "sparkles")
                                }
                                .buttonStyle(PillOutlineStyle(height: 46))
                            }
                        }
                    }
                } else if let error = wallet.error {
                    Notice(text: error)
                } else {
                    ProgressView().frame(maxWidth: .infinity).padding(.top, 30)
                }
            }
            .padding(20)
        }
        .background(Theme.bg)
        .navigationTitle("Premios")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await wallet.refresh() }
    }
}

/// El encabezado de las pestañas: un ícono 3D, el título y una línea.
struct TurboPageHead: View {
    let art: Art
    let title: String
    let text: String

    var body: some View {
        HStack(spacing: 14) {
            ArtImage(art: art, size: 72)
            VStack(alignment: .leading, spacing: 4) {
                Text(title)
                    .font(TurboFont.font(28, .heavy, relativeTo: .largeTitle))
                    .foregroundStyle(Theme.ink)
                    .accessibilityAddTraits(.isHeader)
                Text(text).font(TurboFont.font(15)).foregroundStyle(Theme.muted)
            }
        }
        .padding(.bottom, 4)
    }
}
