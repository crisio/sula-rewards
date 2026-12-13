import CoreText
import SwiftUI

// La línea de Turbo-Cash (la presentación «Flujos de la billetera» de Marcas Astrales y brands/turbocash/theme.css):
// el azul marino de su escudo para la cabecera, el naranja de sus íconos 3D para la acción principal y su letra.

enum Turbo {
    /// La cabecera: el azul marino del escudo.
    static let navy = Color(light: 0x14344A, dark: 0x0F2735)
    /// La franja de «¿Cuánto quieres recargar hoy?».
    static let band = Color(light: 0x1B4560, dark: 0x143344)
    /// El naranja de los íconos (para dibujos y acentos, no para texto chico).
    static let orange = Color(hex: 0xEE7520)
    /// El naranja para texto y bordes (contrasta con el fondo, en día y en noche).
    static let inkBrand = Color(light: 0xC2560B, dark: 0xFFA152)
    /// El saludo sobre la cabecera.
    static let hello = Color(hex: 0xFFB877)
    static let soft = Color(light: 0xFFF0E3, dark: 0x1A2D39)
    static let cardLine = Color(light: 0xF3D2B3, dark: 0x2F4553)
    static let tab = Color(light: 0x8B8B8B, dark: 0x8FA0AA)

    /// Los banners de las promociones, como en la web (--rx-banner-0, 1 y 2).
    static let banners: [LinearGradient] = [
        LinearGradient(colors: [Color(hex: 0x0B1F2C), Color(hex: 0x14344A), Color(hex: 0xD9600C)], startPoint: .topLeading, endPoint: .bottomTrailing),
        LinearGradient(colors: [Color(hex: 0xF39237), Color(hex: 0xEE7520), Color(hex: 0xC2560B)], startPoint: .topLeading, endPoint: .bottomTrailing),
        LinearGradient(colors: [Color(hex: 0x1B4560), Color(hex: 0x14344A), Color(hex: 0x0B1F2C)], startPoint: .topLeading, endPoint: .bottomTrailing),
    ]

    static let name = "Turbo-Cash"
    static let owner = "Marcas Astrales"
    static let operatorName = "ClinPays"
}

/// La letra de la presentación es Segoe UI, que no viene en el iPhone: usamos Open Sans (la más parecida con licencia
/// libre, OFL en Fonts/OFL.txt), registrada al abrir la app.
enum TurboFont {
    private static let files = ["OpenSans_400Regular", "OpenSans_600SemiBold", "OpenSans_700Bold", "OpenSans_800ExtraBold"]

    static func register() {
        for file in files {
            guard let url = Bundle.main.url(forResource: file, withExtension: "ttf") else { continue }
            CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
        }
    }

    /// Open Sans del tamaño y el peso pedidos; crece con el tamaño de letra que elija la persona.
    static func font(_ size: CGFloat, _ weight: Font.Weight = .regular, relativeTo style: Font.TextStyle = .body) -> Font {
        let name: String
        if weight == .heavy || weight == .black {
            name = "OpenSans-ExtraBold"
        } else if weight == .bold {
            name = "OpenSans-Bold"
        } else if weight == .semibold || weight == .medium {
            name = "OpenSans-SemiBold"
        } else {
            name = "OpenSans-Regular"
        }
        return .custom(name, size: size, relativeTo: style)
    }
}

/// Los íconos 3D de la presentación (Assets.xcassets/Art*).
enum Art: String {
    case wallet = "ArtWallet"
    case card = "ArtCard"
    case bank = "ArtBank"
    case user = "ArtUser"
    case phone = "ArtPhone"
    case lock = "ArtLock"
    case network = "ArtNetwork"
    case docs = "ArtDocs"
    case store = "ArtStore"
    case hq = "ArtHq"
    case transfer = "ArtTransfer"
}

struct ArtImage: View {
    let art: Art
    var size: CGFloat = 56

    var body: some View {
        Image(art.rawValue)
            .resizable()
            .scaledToFit()
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}

/// El escudo de Turbo-Cash.
struct TurboBadge: View {
    var size: CGFloat = 34

    var body: some View {
        Image("TurboBadge")
            .resizable()
            .scaledToFit()
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}

/// La moneda dorada de los lempiras.
struct CoinL: View {
    var size: CGFloat = 48

    var body: some View {
        ZStack {
            Circle().fill(Color(hex: 0xF1CD78))
            Circle()
                .fill(LinearGradient(colors: [Color(hex: 0xF6C766), Color(hex: 0xDC9424)], startPoint: .topLeading, endPoint: .bottomTrailing))
                .padding(size * 0.073)
            Text("L")
                .font(.system(size: size * 0.42, weight: .bold, design: .rounded))
                .foregroundStyle(Color(hex: 0xFFF8E8))
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

/// La moneda de los puntos: la estrella sobre naranja.
struct CoinPoints: View {
    var size: CGFloat = 48

    var body: some View {
        ZStack {
            Circle().fill(Color(hex: 0xFFC690))
            Circle()
                .fill(LinearGradient(colors: [Color(hex: 0xFFB066), Color(hex: 0xE8690C)], startPoint: .topLeading, endPoint: .bottomTrailing))
                .padding(size * 0.073)
            Image(systemName: "star.fill")
                .font(.system(size: size * 0.4))
                .foregroundStyle(Color(hex: 0xFFF6EC))
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

/// La estrella del nivel, con el color de ese nivel (Bronce, Plata, Oro, Platino).
struct LevelStar: View {
    let level: String
    var size: CGFloat = 110

    private var colors: [Color] {
        let key = level.folding(options: .diacriticInsensitive, locale: nil).lowercased()
        switch key {
        case "bronce": return [Color(hex: 0xE3A774), Color(hex: 0xB5703C)]
        case "oro": return [Color(hex: 0xFFD96B), Color(hex: 0xE0A91C)]
        case "platino": return [Color(hex: 0xDFE9F2), Color(hex: 0x8FA6BD)]
        default: return [Color(hex: 0xE4E6EA), Color(hex: 0xA6ABB3)]
        }
    }

    var body: some View {
        Image(systemName: "star.fill")
            .font(.system(size: size))
            .foregroundStyle(LinearGradient(colors: colors, startPoint: .topLeading, endPoint: .bottomTrailing))
            .accessibilityHidden(true)
    }
}

// MARK: - Botones de píldora (como .rx-pill de la web)

/// Píldora llena naranja: la acción principal de la pantalla.
struct PillSolidStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(TurboFont.font(18, .bold, relativeTo: .headline))
            .frame(maxWidth: .infinity, minHeight: 54)
            .padding(.horizontal, 20)
            .foregroundStyle(Color.white)
            .background(Theme.accent, in: .capsule)
            .opacity(isEnabled ? (configuration.isPressed ? 0.82 : 1) : 0.4)
            .scaleEffect(configuration.isPressed ? 0.98 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}

/// Píldora con borde naranja (Recargar en la tarjeta del saldo, Transferir, Agregar método de pago).
struct PillOutlineStyle: ButtonStyle {
    var height: CGFloat = 50

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(TurboFont.font(18, .bold, relativeTo: .headline))
            .frame(maxWidth: .infinity, minHeight: height)
            .padding(.horizontal, 18)
            .foregroundStyle(Turbo.inkBrand)
            .overlay(Capsule().strokeBorder(Turbo.inkBrand, lineWidth: 2))
            .contentShape(.capsule)
            .opacity(configuration.isPressed ? 0.7 : 1)
    }
}

/// Píldora blanca sobre la cabecera azul (Recargar en Cuenta y en la franja de recarga).
struct PillOnNavyStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(TurboFont.font(19, .bold, relativeTo: .headline))
            .frame(maxWidth: .infinity, minHeight: 56)
            .padding(.horizontal, 18)
            .foregroundStyle(Turbo.navy)
            .background(Color.white, in: .capsule)
            .opacity(isEnabled ? (configuration.isPressed ? 0.85 : 1) : 0.55)
    }
}

/// «Pagos procesados por ClinPays» con su logo y las tarjetas que acepta: va en todo lo que cobra con tarjeta.
struct ProcessedBy: View {
    var compact = false

    var body: some View {
        VStack(spacing: 8) {
            HStack(spacing: 8) {
                Text("Pagos procesados por")
                    .font(TurboFont.font(14, relativeTo: .footnote))
                    .foregroundStyle(Theme.muted)
                Image("ClinPaysLogo")
                    .resizable()
                    .scaledToFit()
                    .frame(height: compact ? 18 : 22)
                    .accessibilityLabel(Turbo.operatorName)
            }
            if !compact {
                HStack(spacing: 14) {
                    CardBrandBadge(brand: .visa)
                    CardBrandBadge(brand: .mastercard)
                    CardBrandBadge(brand: .amex)
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("Aceptamos Visa, Mastercard y American Express")
            }
        }
        .padding(.vertical, compact ? 6 : 14)
        .padding(.horizontal, 16)
        .frame(maxWidth: .infinity)
        .background(Theme.surface, in: .rect(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Theme.line))
    }
}

/// El logo de la marca de la tarjeta, dibujado (sin imágenes de terceros).
struct CardBrandBadge: View {
    let brand: CardBrand
    var onDark = false

    var body: some View {
        switch brand {
        case .visa:
            Text("VISA")
                .font(.system(size: 15, weight: .heavy).italic())
                .foregroundStyle(onDark ? Color.white : Color(hex: 0x1A1F71))
        case .mastercard:
            HStack(spacing: -8) {
                Circle().fill(Color(hex: 0xEB001B)).frame(width: 20, height: 20)
                Circle().fill(Color(hex: 0xF79E1B).opacity(0.9)).frame(width: 20, height: 20)
            }
        case .amex:
            Text("AMEX")
                .font(.system(size: 14, weight: .heavy))
                .foregroundStyle(onDark ? Color.white : Color(hex: 0x2E77BC))
        case .other:
            Image(systemName: "creditcard.fill")
                .foregroundStyle(onDark ? Color.white : Theme.muted)
        }
    }
}
