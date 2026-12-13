import SwiftUI

// Turbo-Cash para iPhone: la billetera de Marcas Astrales, con pagos procesados por ClinPays. Es la misma app del
// cliente de la web (src/components/RewardsApp.tsx, marca brands/turbocash) hecha en SwiftUI. Usa el código común de
// ios/SulaRewards (la API, la sesión, Mi QR, el estado de cuenta, las tarjetas) con TURBOCASH, que cambia la API y los
// colores (Core/Config.swift, Design/Theme.swift).

@main
struct TurboCashApp: App {
    @State private var session = Session.shared
    @State private var store = BusinessStore.shared
    @State private var wallet = WalletStore.shared
    @State private var billetera = BilleteraStore.shared
    @State private var methods = PaymentMethods.shared
    @AppStorage(TurboAppearance.key) private var appearance = TurboAppearance.auto.rawValue

    init() {
        TurboFont.register()
    }

    var body: some Scene {
        WindowGroup {
            TurboRoot()
                .environment(session)
                .environment(store)
                .environment(wallet)
                .environment(billetera)
                .environment(methods)
                .tint(Theme.accent)
                .font(TurboFont.font(17))
                .environment(\.locale, Fmt.locale)
                .preferredColorScheme(TurboAppearance(rawValue: appearance)?.scheme)
        }
    }
}

/// Entrar → la app del cliente (Inicio, Cuenta, Comercios, Premios y el QR para pagar).
struct TurboRoot: View {
    @Environment(Session.self) private var session
    @Environment(WalletStore.self) private var wallet
    @Environment(BilleteraStore.self) private var billetera
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        Group {
            if session.user == nil {
                TurboLoginView()
            } else {
                TurboTabs()
            }
        }
        .task(id: session.user?.id) {
            #if DEBUG
            // Capturas en el simulador (.github/workflows/ios-capturas.yml): `-turboDemo YES` entra solo a la demo.
            if session.user == nil, UserDefaults.standard.bool(forKey: "turboDemo"),
               let result: SignedIn = try? await APIClient.shared.request("POST", "/demo/customer-session") {
                session.signIn(result)
                return
            }
            #endif
            guard session.user != nil else { return }
            async let cards: Void = wallet.refresh()
            async let account: Void = billetera.refresh()
            _ = await (cards, account)
            await session.refresh()
        }
        // Al salir (o si la sesión vence) no queda ninguna tarjeta en memoria.
        .onChange(of: session.user == nil) {
            if session.user == nil { PaymentMethods.shared.clear() }
        }
        .onChange(of: scenePhase) {
            guard scenePhase == .active, session.user != nil else { return }
            Task { await billetera.refresh() }
        }
    }
}

/// Auto, Día o Noche (como en la web, src/lib/theme.ts).
enum TurboAppearance: String, CaseIterable, Identifiable {
    case auto, dia, noche

    static let key = "turbo.apariencia"
    var id: String { rawValue }

    var title: String {
        switch self {
        case .auto: "Auto"
        case .dia: "Día"
        case .noche: "Noche"
        }
    }

    var scheme: ColorScheme? {
        switch self {
        case .auto: nil
        case .dia: .light
        case .noche: .dark
        }
    }
}
