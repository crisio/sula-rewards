import SwiftUI
import UIKit

// La línea de Turbo-Cash (la presentación «Flujos de la billetera» de Marcas Astrales y brands/turbocash/theme.css) sobre
// lo nativo de iOS: la letra, los fondos, las listas y las barras son las del sistema; la marca pone el naranja de sus
// íconos 3D (la acción principal y lo elegido), el azul marino de su escudo y los propios íconos 3D.

enum Turbo {
    /// La cabecera: el azul marino del escudo.
    static let navy = Color(light: 0x14344A, dark: 0x0F2735)
    /// El naranja de los íconos (para dibujos y acentos, no para texto chico).
    static let orange = Color(hex: 0xEE7520)
    /// El naranja para texto y bordes (contrasta con el fondo, en día y en noche).
    static let inkBrand = Color(light: 0xC2560B, dark: 0xFFA152)
    /// El fondo de los accesos y las tarjetas sobre el fondo agrupado del sistema.
    static let soft = Color(uiColor: .secondarySystemGroupedBackground)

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

/// La letra del sistema (San Francisco) con los tamaños de iOS: cada tamaño pedido se lleva al estilo de texto nativo más
/// cercano, así crece con el tamaño de letra que elija la persona en Ajustes.
enum TurboFont {
    static func font(_ size: CGFloat, _ weight: Font.Weight = .regular, relativeTo style: Font.TextStyle = .body) -> Font {
        let native: Font.TextStyle
        switch size {
        case 32...: native = .largeTitle
        case 26..<32: native = .title
        case 21..<26: native = .title2
        case 19..<21: native = .title3
        case 17..<19: native = .body
        case 15..<17: native = .subheadline
        case 13..<15: native = .footnote
        case 12..<13: native = .caption
        default: native = .caption2
        }
        return .system(native, weight: weight == .heavy || weight == .black ? .bold : weight)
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

// MARK: - Botones (como los de iOS: cápsula llena para la acción principal y cápsula teñida para las demás)

/// La acción principal de la pantalla: cápsula naranja llena.
struct PillSolidStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline)
            .frame(maxWidth: .infinity, minHeight: 50)
            .padding(.horizontal, 20)
            .foregroundStyle(Color.white)
            .background(Theme.accent, in: .capsule)
            .opacity(isEnabled ? (configuration.isPressed ? 0.8 : 1) : 0.4)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}

/// Las demás acciones: cápsula teñida de naranja, como `.bordered` de iOS.
struct PillOutlineStyle: ButtonStyle {
    var height: CGFloat = 50

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline)
            .frame(maxWidth: .infinity, minHeight: height)
            .padding(.horizontal, 18)
            .foregroundStyle(Turbo.inkBrand)
            .background(Theme.accent.opacity(configuration.isPressed ? 0.22 : 0.13), in: .capsule)
            .contentShape(.capsule)
    }
}

extension View {
    /// La acción principal fija abajo, sobre el material de la barra (como en las apps de Apple).
    func turboBottomAction<Action: View>(@ViewBuilder _ action: () -> Action) -> some View {
        safeAreaInset(edge: .bottom, spacing: 0) {
            action()
                .padding(.horizontal, 16)
                .padding(.vertical, 10)
                .background(.bar)
        }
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
        .padding(.vertical, compact ? 6 : 10)
        .frame(maxWidth: .infinity)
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
