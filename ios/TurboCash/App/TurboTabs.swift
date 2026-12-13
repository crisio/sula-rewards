import SwiftUI
import UIKit

// Las pestañas (Inicio, Billetera, Comercios y Cuenta) en la barra nativa de iOS, con «Pagar» al centro (abre
// el QR para pagar y no cambia de pestaña), la barra de arriba (menú, escudo y avisos), el menú y los avisos.

enum TurboTab: Hashable {
    case inicio, billetera, pagar, comercios, cuenta
}

/// Las pantallas propias de Turbo-Cash dentro de cada pestaña.
enum TurboRoute: Hashable {
    case recargar
    case agregarTarjeta
    case transferir
    case estado
    case giftcard(String?)
}

extension View {
    func turboDestinations() -> some View {
        navigationDestination(for: TurboRoute.self) { route in
            switch route {
            case .recargar: TurboRecargarView()
            case .agregarTarjeta: TurboAgregarTarjetaView()
            case .transferir: TurboTransferView()
            case .estado: StatementView()
            case .giftcard(let id): TurboGiftCardView(cardId: id)
            }
        }
        .customerDestinations()
    }
}

/// Lo que comparten las pestañas: abrir el QR, el menú o los avisos, y cambiar de pestaña.
@Observable
final class TurboNav {
    var tab = TurboTab.inicio
    var paths: [TurboTab: NavigationPath] = [:]
    var showingQR = false
    var showingMenu = false
    var showingNews = false
    var showingTutorial = false
    var promotions: [FeedPromotion]?

    func path(_ tab: TurboTab) -> NavigationPath { paths[tab] ?? NavigationPath() }

    /// Abre una pantalla en la pestaña de ahora.
    func open(_ route: TurboRoute) {
        var path = path(tab)
        path.append(route)
        paths[tab] = path
    }

    func go(_ next: TurboTab) {
        if next == tab { paths[tab] = NavigationPath() }
        tab = next
    }

    func loadPromotions() async {
        if let list: [FeedPromotion] = try? await APIClient.shared.request("GET", "/public/promotions") {
            promotions = list
        } else if promotions == nil {
            promotions = []
        }
    }
}

struct TurboTabs: View {
    @Environment(BilleteraStore.self) private var billetera
    @State private var nav = TurboNav()
    @AppStorage("turbo.tutorial.v1") private var tutorialSeen = false

    var body: some View {
        TabView(selection: selection) {
            Tab("Inicio", systemImage: "house", value: TurboTab.inicio) {
                stack(.inicio) { TurboHomeView() }
            }
            Tab("Billetera", systemImage: "wallet.pass", value: TurboTab.billetera) {
                stack(.billetera) { TurboBilleteraView() }
            }
            Tab("Pagar", systemImage: "qrcode", value: TurboTab.pagar) {
                Color.clear
            }
            Tab("Comercios", systemImage: "storefront", value: TurboTab.comercios) {
                stack(.comercios) { TurboComerciosView() }
            }
            Tab("Cuenta", systemImage: "person.crop.circle", value: TurboTab.cuenta) {
                stack(.cuenta) { TurboCuentaView() }
            }
        }
        .tint(Turbo.inkBrand)
        .environment(nav)
        .fullScreenCover(isPresented: $nav.showingQR, onDismiss: { Task { await billetera.refresh() } }) {
            WalletQRView()
        }
        .sheet(isPresented: $nav.showingMenu) {
            TurboMenuSheet().environment(nav)
        }
        .sheet(isPresented: $nav.showingNews) {
            TurboNewsSheet(promotions: nav.promotions)
        }
        .fullScreenCover(isPresented: $nav.showingTutorial, onDismiss: { tutorialSeen = true }) {
            TurboTutorialView()
        }
        .task {
            #if DEBUG
            // Capturas en el simulador: `-turboTab cuenta` abre esa pestaña y `-turboRoute recargar`, esa pantalla.
            let defaults = UserDefaults.standard
            switch defaults.string(forKey: "turboTab") {
            case "cuenta": nav.tab = .cuenta
            case "comercios": nav.tab = .comercios
            case "billetera", "premios": nav.tab = .billetera
            default: break
            }
            switch defaults.string(forKey: "turboRoute") {
            case "recargar": nav.open(.recargar)
            case "tarjeta": nav.open(.agregarTarjeta)
            case "transferir": nav.open(.transferir)
            case "estado": nav.open(.estado)
            case "giftcard": nav.open(.giftcard(nil))
            default: break
            }
            if defaults.bool(forKey: "turboMenu") { nav.showingMenu = true }
            #endif
            await nav.loadPromotions()
            if !tutorialSeen { nav.showingTutorial = true }
        }
    }

    /// «Pagar» abre el QR encima y deja la pestaña donde estaba; tocar la pestaña de ahora regresa a su inicio.
    private var selection: Binding<TurboTab> {
        Binding(get: { nav.tab }, set: { next in
            if next == .pagar {
                Haptics.tap()
                nav.showingQR = true
            } else {
                nav.go(next)
            }
        })
    }

    private func stack<Content: View>(_ tab: TurboTab, @ViewBuilder content: () -> Content) -> some View {
        NavigationStack(path: Binding(get: { nav.path(tab) }, set: { nav.paths[tab] = $0 })) {
            content().turboDestinations()
        }
    }
}

/// Los botones de la barra de navegación en cada pestaña: el menú (la cuenta) a la izquierda y los avisos a la derecha.
private struct TurboToolbar: ViewModifier {
    @Environment(TurboNav.self) private var nav

    func body(content: Content) -> some View {
        let count = nav.promotions?.count ?? 0
        content.toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button {
                    nav.showingMenu = true
                } label: {
                    Image(systemName: "person.crop.circle")
                }
                .accessibilityLabel("Menú")
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    nav.showingNews = true
                } label: {
                    Image(systemName: count > 0 ? "bell.badge" : "bell")
                }
                .accessibilityLabel(count > 0 ? "Avisos: \(count)" : "Avisos")
            }
        }
    }
}

extension View {
    func turboToolbar() -> some View { modifier(TurboToolbar()) }
}

// MARK: - Menú

struct TurboMenuSheet: View {
    @Environment(Session.self) private var session
    @Environment(PaymentMethods.self) private var methods
    @Environment(TurboNav.self) private var nav
    @Environment(\.dismiss) private var dismiss
    @AppStorage(TurboAppearance.key) private var appearance = TurboAppearance.auto.rawValue
    @State private var confirmingDelete = false
    @State private var error: String?

    var body: some View {
        NavigationStack {
            List {
                if let user = session.user {
                    HStack(spacing: 14) {
                        Text(String((user.fullName ?? user.email).trimmingCharacters(in: .whitespaces).prefix(1)).uppercased())
                            .font(.title2.weight(.semibold))
                            .foregroundStyle(Color.white)
                            .frame(width: 52, height: 52)
                            .background(Color(uiColor: .systemGray), in: .circle)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(user.fullName ?? "Tu cuenta").font(TurboFont.font(17, .bold))
                            Text(user.email).font(TurboFont.font(14)).foregroundStyle(Theme.muted)
                        }
                    }
                    .padding(.vertical, 4)
                    .accessibilityElement(children: .combine)
                }

                Section {
                    row("Estado de cuenta", "list.bullet.rectangle") { go(.estado) }
                    row("Métodos de pago", "creditcard") { go(.recargar) }
                    row("Enviar saldo", "arrow.left.arrow.right") { go(.transferir) }
                    row("Cómo funciona", "questionmark.circle") {
                        dismiss()
                        nav.showingTutorial = true
                    }
                }

                Section("Apariencia") {
                    Picker("Apariencia", selection: $appearance) {
                        ForEach(TurboAppearance.allCases) { option in
                            Text(option.title).tag(option.rawValue)
                        }
                    }
                    .pickerStyle(.segmented)
                    .listRowBackground(Color.clear)
                }

                Section {
                    Link(destination: Config.privacyURL) {
                        Label("Privacidad", systemImage: "hand.raised")
                    }
                    Link(destination: Config.supportURL) {
                        Label("Ayuda", systemImage: "lifepreserver")
                    }
                }

                Section {
                    Button {
                        Task {
                            methods.clear()
                            await session.signOut()
                        }
                    } label: {
                        Label("Cerrar sesión", systemImage: "rectangle.portrait.and.arrow.right")
                    }
                    Button(role: .destructive) {
                        confirmingDelete = true
                    } label: {
                        Label("Borrar mi cuenta", systemImage: "trash")
                    }
                    if let error { Text(error).font(TurboFont.font(14)).foregroundStyle(Theme.danger) }
                } footer: {
                    Text("\(Turbo.name), de \(Turbo.owner). Pagos procesados por \(Turbo.operatorName). Versión \(Config.version)")
                        .font(TurboFont.font(13))
                }
            }
            .navigationTitle("Menú")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cerrar") { dismiss() } }
            }
            .confirmationDialog("¿Borrar tu cuenta?", isPresented: $confirmingDelete, titleVisibility: .visible) {
                Button("Borrar mi cuenta", role: .destructive) {
                    Task {
                        do {
                            try await session.deleteAccount()
                            methods.clear()
                        } catch {
                            self.error = error.localizedDescription
                        }
                    }
                }
            } message: {
                Text("Se borran tu saldo, tus puntos y tus movimientos. No se puede deshacer.")
            }
        }
        .presentationDetents([.large])
    }

    private func go(_ route: TurboRoute) {
        dismiss()
        nav.open(route)
    }

    private func row(_ title: String, _ icon: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Label(title, systemImage: icon)
        }
    }
}

// MARK: - Avisos

struct TurboNewsSheet: View {
    let promotions: [FeedPromotion]?
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Group {
                if let promotions {
                    if promotions.isEmpty {
                        ContentUnavailableView("No tienes avisos nuevos", systemImage: "bell")
                    } else {
                        List(promotions) { p in
                            HStack(alignment: .top, spacing: 12) {
                                BusinessLogo(url: p.business.logoURL, name: p.business.name, size: 44)
                                VStack(alignment: .leading, spacing: 3) {
                                    Text(p.business.name).font(TurboFont.font(13, .semibold)).foregroundStyle(Turbo.inkBrand)
                                    Text(p.title).font(TurboFont.font(17, .bold))
                                    if let body = p.body, !body.isEmpty {
                                        Text(body).font(TurboFont.font(15)).foregroundStyle(Theme.muted)
                                    }
                                    if let ends = p.endsOn {
                                        Text(Fmt.until(ends)).font(TurboFont.font(13)).foregroundStyle(Theme.muted)
                                    }
                                }
                            }
                            .padding(.vertical, 4)
                            .accessibilityElement(children: .combine)
                        }
                        .listStyle(.plain)
                    }
                } else {
                    ProgressView()
                }
            }
            .navigationTitle("Avisos")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cerrar") { dismiss() } }
            }
        }
    }
}
