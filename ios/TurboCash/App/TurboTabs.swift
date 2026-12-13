import SwiftUI

// Las cuatro pestañas de la web (Inicio, Cuenta, Comercios, Premios) con el QR para pagar al centro, la barra de arriba
// (menú, escudo y avisos), el menú y los avisos.

enum TurboTab: Hashable {
    case inicio, cuenta, comercios, premios
}

/// Las pantallas propias de Turbo-Cash dentro de cada pestaña.
enum TurboRoute: Hashable {
    case recargar
    case agregarTarjeta
    case transferir
    case estado
}

extension View {
    func turboDestinations() -> some View {
        navigationDestination(for: TurboRoute.self) { route in
            switch route {
            case .recargar: TurboRecargarView()
            case .agregarTarjeta: TurboAgregarTarjetaView()
            case .transferir: TurboTransferView()
            case .estado: StatementView()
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
        TabView(selection: $nav.tab) {
            stack(.inicio) { TurboHomeView() }
            stack(.cuenta) { TurboCuentaView() }
            stack(.comercios) { TurboComerciosView() }
            stack(.premios) { TurboPremiosView() }
        }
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
            case "premios": nav.tab = .premios
            default: break
            }
            switch defaults.string(forKey: "turboRoute") {
            case "recargar": nav.open(.recargar)
            case "tarjeta": nav.open(.agregarTarjeta)
            case "transferir": nav.open(.transferir)
            case "estado": nav.open(.estado)
            default: break
            }
            if defaults.bool(forKey: "turboMenu") { nav.showingMenu = true }
            #endif
            await nav.loadPromotions()
            if !tutorialSeen { nav.showingTutorial = true }
        }
    }

    private func stack<Content: View>(_ tab: TurboTab, @ViewBuilder content: () -> Content) -> some View {
        NavigationStack(path: Binding(get: { nav.path(tab) }, set: { nav.paths[tab] = $0 })) {
            content().turboDestinations()
        }
        // El botón del QR sobresale de la barra: margen extra para que lo último de cada pantalla quede a la vista.
        .contentMargins(.bottom, 36, for: .scrollContent)
        .safeAreaInset(edge: .bottom, spacing: 0) {
            TurboTabBar()
        }
        .toolbar(.hidden, for: .tabBar)
        .tag(tab)
    }
}

/// La barra de abajo: Inicio, Cuenta, el QR flotante, Comercios y Premios.
struct TurboTabBar: View {
    @Environment(TurboNav.self) private var nav

    var body: some View {
        HStack(alignment: .bottom, spacing: 0) {
            item(.inicio, "Inicio", "house")
            item(.cuenta, "Cuenta", "creditcard")
            Button {
                Haptics.tap()
                nav.showingQR = true
            } label: {
                Image(systemName: "qrcode")
                    .font(.system(size: 28, weight: .semibold))
                    .foregroundStyle(Color.white)
                    .frame(width: 66, height: 66)
                    .background(Turbo.navy, in: .circle)
                    .overlay(Circle().strokeBorder(Color.white.opacity(0.18)))
                    .shadow(color: .black.opacity(0.18), radius: 8, y: 4)
            }
            .buttonStyle(.plain)
            .offset(y: -18)
            .frame(maxWidth: .infinity)
            .accessibilityLabel("Mi QR para pagar")
            item(.comercios, "Comercios", "storefront")
            item(.premios, "Premios", "gift")
        }
        .padding(.top, 8)
        .padding(.horizontal, 6)
        .background {
            Theme.surface
                .shadow(color: .black.opacity(0.06), radius: 10, y: -2)
                .ignoresSafeArea(edges: .bottom)
        }
    }

    private func item(_ tab: TurboTab, _ title: String, _ icon: String) -> some View {
        let on = nav.tab == tab
        return Button {
            nav.go(tab)
        } label: {
            VStack(spacing: 3) {
                Image(systemName: on ? "\(icon).fill" : icon)
                    .font(.system(size: 22))
                    .frame(height: 26)
                Text(title)
                    .font(TurboFont.font(13, on ? .bold : .semibold, relativeTo: .caption))
            }
            .frame(maxWidth: .infinity, minHeight: 50)
            .foregroundStyle(on ? Turbo.inkBrand : Turbo.tab)
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// La barra de arriba sobre la cabecera azul: menú, el escudo con el nombre y los avisos.
struct TurboTopBar: View {
    @Environment(TurboNav.self) private var nav
    var showBack = false
    var onBack: () -> Void = {}

    var body: some View {
        HStack(spacing: 6) {
            if showBack {
                iconButton("chevron.left", label: "Regresar", action: onBack)
            }
            iconButton("ellipsis", label: "Menú") { nav.showingMenu = true }
                .rotationEffect(.degrees(90))
            Spacer(minLength: 4)
            HStack(spacing: 8) {
                TurboBadge(size: 34)
                Text(Turbo.name)
                    .font(TurboFont.font(22, .heavy, relativeTo: .title3))
                    .foregroundStyle(Color.white)
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Turbo.name)
            .accessibilityAddTraits(.isHeader)
            Spacer(minLength: 4)
            if showBack { Color.clear.frame(width: 44, height: 44) }
            Button {
                nav.showingNews = true
            } label: {
                Image(systemName: "bell")
                    .font(.system(size: 22, weight: .medium))
                    .foregroundStyle(Color.white)
                    .frame(width: 44, height: 44)
                    .overlay(alignment: .topTrailing) {
                        let count = nav.promotions?.count ?? 0
                        if count > 0 {
                            Text("\(min(count, 9))")
                                .font(.system(size: 11, weight: .bold))
                                .foregroundStyle(Color.white)
                                .frame(minWidth: 18, minHeight: 18)
                                .background(Color(hex: 0xE5353F), in: .circle)
                                .offset(x: -4, y: 4)
                        }
                    }
            }
            .buttonStyle(.plain)
            .accessibilityLabel(nav.promotions?.isEmpty == false ? "Avisos: \(nav.promotions?.count ?? 0)" : "Avisos")
        }
        .padding(.horizontal, 8)
    }

    private func iconButton(_ name: String, label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: name)
                .font(.system(size: 22, weight: .semibold))
                .foregroundStyle(Color.white)
                .frame(width: 44, height: 44)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }
}

/// Unas chispas sobre la cabecera.
struct Sparkles: View {
    private static let dots: [(CGFloat, CGFloat, CGFloat)] = [
        (0.05, 0.25, 1.6), (0.16, 0.75, 1.2), (0.28, 0.15, 1.4), (0.38, 0.6, 1), (0.51, 0.25, 1.8), (0.62, 0.8, 1.2),
        (0.72, 0.42, 1.4), (0.84, 0.14, 1), (0.93, 0.65, 1.6), (0.23, 0.47, 0.9), (0.8, 0.86, 0.9), (0.45, 0.9, 1.1),
    ]

    var body: some View {
        Canvas { context, size in
            for (x, y, r) in Self.dots {
                let rect = CGRect(x: x * size.width - r, y: y * size.height - r, width: r * 2, height: r * 2)
                context.fill(Path(ellipseIn: rect), with: .color(.white.opacity(0.55)))
            }
            for (x, y) in [(0.1, 0.5), (0.59, 0.52), (0.88, 0.33), (0.33, 0.83)] as [(CGFloat, CGFloat)] {
                let c = CGPoint(x: x * size.width, y: y * size.height)
                var p = Path()
                p.move(to: CGPoint(x: c.x, y: c.y - 7)); p.addLine(to: CGPoint(x: c.x, y: c.y + 7))
                p.move(to: CGPoint(x: c.x - 7, y: c.y)); p.addLine(to: CGPoint(x: c.x + 7, y: c.y))
                p.move(to: CGPoint(x: c.x - 5, y: c.y - 5)); p.addLine(to: CGPoint(x: c.x + 5, y: c.y + 5))
                p.move(to: CGPoint(x: c.x + 5, y: c.y - 5)); p.addLine(to: CGPoint(x: c.x - 5, y: c.y + 5))
                context.stroke(p, with: .color(.white.opacity(0.45)), lineWidth: 1.2)
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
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
                            .font(TurboFont.font(22, .bold))
                            .foregroundStyle(Color.white)
                            .frame(width: 52, height: 52)
                            .background(Turbo.navy, in: .circle)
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
            .font(TurboFont.font(17))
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
            HStack {
                Label(title, systemImage: icon).foregroundStyle(Theme.ink)
                Spacer()
                Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(Theme.muted)
            }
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
