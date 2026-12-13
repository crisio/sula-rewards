import SwiftUI

// Entrar a Turbo-Cash: la demo sin registrarse (POST /demo/customer-session, la cuenta de prueba de Andrea Paz) o con
// un código de 6 dígitos por correo (POST /auth/code y /auth/verify). Y «Cómo funciona», con los íconos 3D de la
// presentación de Marcas Astrales.

struct TurboLoginView: View {
    @Environment(Session.self) private var session
    @State private var email = ""
    @State private var code = ""
    @State private var step = Step.start
    @State private var busy = false
    @State private var error: String?
    @FocusState private var focus: Step?

    private enum Step { case start, email, code }

    var body: some View {
        ScrollView {
            VStack(spacing: 22) {
                VStack(spacing: 12) {
                    TurboBadge(size: 150)
                        .shadow(color: .black.opacity(0.25), radius: 14, y: 8)
                    Text(Turbo.name)
                        .font(TurboFont.font(36, .heavy, relativeTo: .largeTitle))
                        .foregroundStyle(Color.white)
                    Text("La billetera de \(Turbo.owner)")
                        .font(TurboFont.font(18, .semibold))
                        .foregroundStyle(Color(hex: 0xFFB877))
                }
                .padding(.top, 36)

                HStack(spacing: 18) {
                    ArtImage(art: .card, size: 62)
                    Image(systemName: "arrow.right").foregroundStyle(Color.white.opacity(0.6)).accessibilityHidden(true)
                    ArtImage(art: .wallet, size: 74)
                    Image(systemName: "arrow.right").foregroundStyle(Color.white.opacity(0.6)).accessibilityHidden(true)
                    ArtImage(art: .store, size: 62)
                }
                Text("Recarga con tu tarjeta, paga con tu QR en los comercios de la red y junta puntos.")
                    .font(TurboFont.font(17))
                    .foregroundStyle(Color.white.opacity(0.92))
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 10)

                panel
            }
            .padding(.horizontal, 22)
            .padding(.bottom, 30)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(
            LinearGradient(colors: [Color(hex: 0x14344A), Color(hex: 0x0B1F2C)], startPoint: .top, endPoint: .bottom)
                .ignoresSafeArea()
        )
    }

    private var panel: some View {
        VStack(spacing: 14) {
            switch step {
            case .start:
                Button {
                    Task { await demo() }
                } label: {
                    if busy { ProgressView().tint(.white) } else { Text("Entrar a la demo") }
                }
                .buttonStyle(PillSolidStyle())
                .disabled(busy)
                Text("Sin registrarte: entras como Andrea Paz, una clienta de prueba con saldo y puntos.")
                    .font(TurboFont.font(14))
                    .foregroundStyle(Theme.muted)
                    .multilineTextAlignment(.center)
                Button("Entrar con mi correo") {
                    error = nil
                    step = .email
                    focus = .email
                }
                .buttonStyle(PillOutlineStyle())
            case .email:
                Text("Te mandamos un código a tu correo").font(TurboFont.font(18, .bold)).foregroundStyle(Theme.ink)
                TextField("tu@correo.com", text: $email)
                    .keyboardType(.emailAddress)
                    .textContentType(.emailAddress)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .focused($focus, equals: .email)
                    .submitLabel(.send)
                    .onSubmit { Task { await requestCode() } }
                    .font(TurboFont.font(18))
                    .padding(.horizontal, 14)
                    .frame(height: 52)
                    .background(Theme.sunken, in: .rect(cornerRadius: 14))
                Button {
                    Task { await requestCode() }
                } label: {
                    if busy { ProgressView().tint(.white) } else { Text("Enviarme el código") }
                }
                .buttonStyle(PillSolidStyle())
                .disabled(busy || !email.contains("@"))
                Button("Regresar") { step = .start }
                    .font(TurboFont.font(16, .semibold))
                    .foregroundStyle(Turbo.inkBrand)
            case .code:
                Text("Escribe el código de 6 dígitos que te mandamos a \(email)")
                    .font(TurboFont.font(17, .bold))
                    .foregroundStyle(Theme.ink)
                    .multilineTextAlignment(.center)
                TextField("000000", text: $code)
                    .keyboardType(.numberPad)
                    .textContentType(.oneTimeCode)
                    .focused($focus, equals: .code)
                    .font(.system(size: 30, weight: .bold, design: .monospaced))
                    .multilineTextAlignment(.center)
                    .frame(height: 60)
                    .background(Theme.sunken, in: .rect(cornerRadius: 14))
                    .onChange(of: code) {
                        let d = String(code.filter { $0.isASCII && $0.isNumber }.prefix(6))
                        if d != code { code = d }
                        if d.count == 6 { Task { await verify() } }
                    }
                Button {
                    Task { await verify() }
                } label: {
                    if busy { ProgressView().tint(.white) } else { Text("Entrar") }
                }
                .buttonStyle(PillSolidStyle())
                .disabled(busy || code.count != 6)
                Button("Cambiar correo") {
                    code = ""
                    step = .email
                }
                .font(TurboFont.font(16, .semibold))
                .foregroundStyle(Turbo.inkBrand)
            }
            if let error { Notice(text: error) }
            ProcessedBy(compact: true)
            HStack(spacing: 16) {
                Link("Privacidad", destination: Config.privacyURL)
                Link("Ayuda", destination: Config.supportURL)
            }
            .font(TurboFont.font(14, .semibold))
            .foregroundStyle(Turbo.inkBrand)
        }
        .padding(20)
        .background(Theme.surface, in: .rect(cornerRadius: 24))
    }

    private func demo() async {
        guard !busy else { return }
        busy = true
        error = nil
        do {
            let result: SignedIn = try await APIClient.shared.request("POST", "/demo/customer-session")
            session.signIn(result)
            Haptics.success()
        } catch {
            self.error = error.localizedDescription
            Haptics.error()
        }
        busy = false
    }

    private func requestCode() async {
        let trimmed = email.trimmingCharacters(in: .whitespaces)
        guard !busy, trimmed.contains("@") else { return }
        busy = true
        error = nil
        do {
            let _: OKResponse = try await APIClient.shared.request("POST", "/auth/code", json: ["email": trimmed])
            email = trimmed
            code = ""
            step = .code
            focus = .code
        } catch {
            self.error = error.localizedDescription
        }
        busy = false
    }

    private func verify() async {
        guard !busy, code.count == 6 else { return }
        busy = true
        error = nil
        do {
            let result: SignedIn = try await APIClient.shared.request("POST", "/auth/verify", json: ["email": email, "code": code])
            session.signIn(result)
        } catch {
            self.error = error.localizedDescription
            Haptics.error()
            code = ""
            focus = .code
        }
        busy = false
    }
}

/// «Cómo funciona»: cuatro pasos con los íconos 3D.
struct TurboTutorialView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var page = 0

    private let pages: [(Art, String, String)] = [
        (.card, "Recarga con tu tarjeta", "Crédito o débito. Tu banco autoriza la recarga a través de ClinPays y el saldo queda listo para comprar."),
        (.phone, "Paga con tu QR", "Toca el botón del centro y muestra tu QR en caja. El código cambia cada 30 segundos para que nadie más lo use."),
        (.wallet, "Junta puntos y sube de nivel", "Ganas 1 punto por cada L 10 que recargas o pagas. Con más puntos subes de Bronce a Plata, Oro y Platino."),
        (.transfer, "Envía saldo al instante", "Manda saldo a otra persona con su celular, sin costo."),
    ]

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Spacer()
                Button("Saltar") { dismiss() }
                    .font(TurboFont.font(16, .semibold))
                    .foregroundStyle(Turbo.inkBrand)
                    .padding(16)
            }
            TabView(selection: $page) {
                ForEach(pages.indices, id: \.self) { i in
                    let p = pages[i]
                    VStack(spacing: 22) {
                        Spacer()
                        ArtImage(art: p.0, size: 190)
                        Text(p.1)
                            .font(TurboFont.font(28, .heavy, relativeTo: .title))
                            .foregroundStyle(Theme.ink)
                            .multilineTextAlignment(.center)
                        Text(p.2)
                            .font(TurboFont.font(18))
                            .foregroundStyle(Theme.muted)
                            .multilineTextAlignment(.center)
                        Spacer()
                    }
                    .padding(.horizontal, 30)
                    .tag(i)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .always))
            .indexViewStyle(.page(backgroundDisplayMode: .always))
            Button(page == pages.count - 1 ? "Empezar" : "Siguiente") {
                if page == pages.count - 1 { dismiss() } else { withAnimation { page += 1 } }
            }
            .buttonStyle(PillSolidStyle())
            .padding(20)
        }
        .background(Theme.bg.ignoresSafeArea())
    }
}
