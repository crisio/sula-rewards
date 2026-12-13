import SwiftUI

// Comercios (src/pages/account/Merchants.tsx): los comercios de la red donde se paga con el saldo, con buscador. Y
// Billetera: todas las tarjetas del cliente (sellos, puntos, cashback y gift cards) con su premio y cómo usarlas; la
// ruleta y las rifas se juegan en la página de la tarjeta.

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
        Group {
            if let businesses {
                if businesses.isEmpty {
                    ContentUnavailableView("Todavía no hay comercios", systemImage: "storefront")
                } else {
                    List {
                        Section {
                            ForEach(filtered) { b in
                                NavigationLink(value: CustomerRoute.business(b.slug)) {
                                    row(b)
                                }
                            }
                        } header: {
                            Text("Paga con tu saldo y suma puntos en los comercios de \(Turbo.owner).")
                                .textCase(nil)
                        }
                    }
                    .listStyle(.insetGrouped)
                    .overlay {
                        if filtered.isEmpty { ContentUnavailableView.search(text: query) }
                    }
                }
            } else if let error {
                ContentUnavailableView {
                    Label("No pudimos cargar los comercios", systemImage: "wifi.exclamationmark")
                } description: {
                    Text(error)
                } actions: {
                    Button("Intentar de nuevo") { Task { await load() } }
                }
            } else {
                ProgressView()
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Theme.bg)
        .navigationTitle("Comercios")
        .turboToolbar()
        .searchable(text: $query, prompt: "Buscar comercio")
        .refreshable { await load() }
        .task { if businesses == nil { await load() } }
    }

    private func row(_ b: DirectoryBusiness) -> some View {
        let hasCard = wallet.cards?.contains { $0.business.slug == b.slug } ?? false
        return HStack(spacing: 12) {
            BusinessLogo(url: b.logoURL, name: b.name, size: 44)
            VStack(alignment: .leading, spacing: 2) {
                Text(b.name).font(.headline).lineLimit(2)
                Text([b.category, b.city].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: ", "))
                    .font(.subheadline)
                    .foregroundStyle(Theme.muted)
                if hasCard {
                    Text("Tienes su tarjeta").font(.footnote.weight(.semibold)).foregroundStyle(Turbo.inkBrand)
                }
            }
        }
        .padding(.vertical, 2)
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

struct TurboBilleteraView: View {
    @Environment(WalletStore.self) private var wallet
    @Environment(BilleteraStore.self) private var billetera
    @Environment(TurboNav.self) private var nav
    @Environment(\.openURL) private var openURL

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text("Todas tus tarjetas de los comercios: sellos, puntos, cashback y gift cards. Muestra tu QR en caja para usarlas.")
                    .font(.subheadline)
                    .foregroundStyle(Theme.muted)
                if let cards = wallet.cards {
                    if cards.isEmpty {
                        ContentUnavailableView {
                            Label("Tu billetera está vacía", systemImage: "wallet.pass")
                        } description: {
                            Text("Únete al programa de un comercio y aquí aparece su tarjeta.")
                        } actions: {
                            Button("Buscar un comercio") { nav.go(.comercios) }
                        }
                    } else {
                        ForEach(cards) { card in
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
                                        .font(.subheadline.weight(.semibold))
                                        .foregroundStyle(card.rewards > 0 ? Turbo.inkBrand : Theme.ink)
                                }
                                if card.program.type == .giftcard {
                                    // Se carga con el saldo de la billetera (donde el saldo es de toda la red).
                                    if billetera.account?.transfer != false {
                                        Button {
                                            nav.open(.giftcard(card.id))
                                        } label: {
                                            Label("Cargar con tu saldo", systemImage: "plus")
                                        }
                                        .buttonStyle(PillOutlineStyle(height: 44))
                                    }
                                } else {
                                    Button {
                                        openURL(Config.cardURL(card.id))
                                    } label: {
                                        Label("Ruleta y rifas", systemImage: "sparkles")
                                    }
                                    .buttonStyle(PillOutlineStyle(height: 44))
                                }
                            }
                            .padding(.bottom, 8)
                        }
                    }
                } else if let error = wallet.error {
                    Notice(text: error)
                } else {
                    ProgressView().frame(maxWidth: .infinity).padding(.top, 30)
                }
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 24)
        }
        .background(Theme.bg)
        .navigationTitle("Billetera")
        .turboToolbar()
        .refreshable { await wallet.refresh() }
    }
}
