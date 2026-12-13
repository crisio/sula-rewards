import Foundation

// La billetera del cliente (api/src/billetera.ts): saldo en lempiras, puntos y nivel, el QR de pago de 30 s y su estado
// de cuenta. Solo existe en las marcas que la tienen: si GET /me/wallet responde 404, la app no muestra nada de esto.
// Los campos nuevos (scope, topup, transfer, balances) se leen con valores por defecto para que la app funcione con la
// API de cualquier marca.

/// El nivel por puntos ganados en total: Bronce, Plata, Oro, Platino.
struct WalletLevel: Decodable {
    let name: String
    let min: Int
    let next: Next?
    /// De 0 a 1 hacia el siguiente nivel (1 en el último).
    let progress: Double

    struct Next: Decodable {
        let name: String
        let min: Int
    }

    private enum CodingKeys: String, CodingKey {
        case name, min, next, progress
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
        min = try c.decodeIfPresent(Int.self, forKey: .min) ?? 0
        next = try c.decodeIfPresent(Next.self, forKey: .next)
        let raw = try c.decodeIfPresent(Double.self, forKey: .progress) ?? 0
        progress = Swift.min(1, Swift.max(0, raw))
    }
}

/// El negocio de un saldo o de un movimiento.
struct WalletBusiness: Decodable, Hashable {
    let id: String?
    let name: String
    let slug: String
    let logoUrl: String?

    var logoURL: URL? { logoUrl.flatMap(URL.init(string:)) }
}

/// El saldo del cliente en un negocio (solo cuando el saldo es de cada negocio).
struct WalletBusinessBalance: Decodable, Identifiable {
    let business: WalletBusiness
    let balanceCents: Int

    var id: String { business.id ?? business.slug }
}

/// GET /me/wallet
struct WalletAccount: Decodable {
    let balanceCents: Int
    let points: Int
    let lifetimePoints: Int
    let level: WalletLevel?
    /// «red»: un solo saldo para toda la red. «negocio»: el saldo es de cada negocio (y solo se usa ahí).
    let scope: String
    /// «demo»: hay recarga de prueba. «caja»: solo se recarga en caja, en efectivo.
    let topup: String
    let transfer: Bool
    let balances: [WalletBusinessBalance]

    var perBusiness: Bool { scope == "negocio" }
    var demoTopup: Bool { topup == "demo" }

    private enum CodingKeys: String, CodingKey {
        case balanceCents, points, lifetimePoints, level, scope, topup, transfer, balances
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        balanceCents = try c.decodeIfPresent(Int.self, forKey: .balanceCents) ?? 0
        points = try c.decodeIfPresent(Int.self, forKey: .points) ?? 0
        lifetimePoints = try c.decodeIfPresent(Int.self, forKey: .lifetimePoints) ?? 0
        level = try? c.decodeIfPresent(WalletLevel.self, forKey: .level)
        scope = (try? c.decodeIfPresent(String.self, forKey: .scope)) ?? "red"
        // Sin el campo no se ofrece el pago de prueba: donde el dinero es real, la recarga es en caja.
        topup = (try? c.decodeIfPresent(String.self, forKey: .topup)) ?? "caja"
        transfer = (try? c.decodeIfPresent(Bool.self, forKey: .transfer)) ?? false
        balances = (try? c.decodeIfPresent([WalletBusinessBalance].self, forKey: .balances)) ?? []
    }
}

/// Un movimiento del estado de cuenta (GET /me/wallet/movements).
struct WalletMovement: Decodable, Identifiable {
    let id: String
    /// recarga | pago | envio | recibido | giftcard
    let kind: String
    let cents: Int
    let points: Int
    let business: WalletBusiness?
    let counterpart: String?
    let note: String?
    let createdAt: String

    private enum CodingKeys: String, CodingKey {
        case id, kind, cents, points, business, counterpart, note, createdAt
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        kind = try c.decodeIfPresent(String.self, forKey: .kind) ?? ""
        cents = try c.decodeIfPresent(Int.self, forKey: .cents) ?? 0
        points = try c.decodeIfPresent(Int.self, forKey: .points) ?? 0
        business = try? c.decodeIfPresent(WalletBusiness.self, forKey: .business)
        counterpart = try c.decodeIfPresent(String.self, forKey: .counterpart)
        note = try c.decodeIfPresent(String.self, forKey: .note)
        createdAt = try c.decodeIfPresent(String.self, forKey: .createdAt) ?? ""
    }

    var title: String {
        switch kind {
        case "recarga": "Recarga"
        case "pago": "Pago"
        case "envio": "Enviaste"
        case "recibido": "Recibiste"
        case "giftcard": "Gift card"
        default: kind.prefix(1).uppercased() + kind.dropFirst()
        }
    }

    /// El negocio o la persona del movimiento (o su nota).
    var detail: String? {
        business?.name ?? counterpart ?? note
    }
}

/// POST /me/wallet/pay-code
struct WalletPayCode: Decodable {
    let code: String
    let expiresAt: String?
}

/// POST /me/wallet/topup (recarga de prueba)
struct WalletDemoTopup: Decodable {
    let balanceCents: Int
    let pointsEarned: Int?
}

// MARK: - Caja

struct WalletCustomer: Decodable {
    let name: String
}

/// POST /businesses/:id/wallet/lookup
struct WalletLookup: Decodable {
    let customer: WalletCustomer
    /// Su saldo aquí (en «negocio», el de este negocio).
    let balanceCents: Int
    let level: Level?
    let scope: String?

    struct Level: Decodable {
        let name: String
    }
}

/// POST /businesses/:id/wallet/charge
struct WalletChargeResult: Decodable {
    let chargedCents: Int
    let balanceCents: Int
    let pointsEarned: Int?
    let customer: WalletCustomer?
    /// «+1 sello (5 de 8)», «+40 puntos», «+L 15.00 de cashback».
    let loyalty: String?
}

/// POST /businesses/:id/wallet/topup (recarga en efectivo en caja)
struct WalletTopupResult: Decodable {
    let loadedCents: Int
    let balanceCents: Int
    let pointsEarned: Int?
    let customer: WalletCustomer?
}

/// El código del QR de pago leído en caja (para abrir la hoja de la billetera).
struct ScannedPayCode: Identifiable {
    let code: String
    var id: String { code }
}

/// La billetera del cliente con sesión. `account == nil` y `available == false`: esta marca no tiene billetera.
@Observable
final class BilleteraStore {
    static let shared = BilleteraStore()

    private(set) var account: WalletAccount?
    /// nil: todavía no se sabe. false: la API respondió 404 (no hay billetera en esta marca).
    private(set) var available: Bool?
    private(set) var error: String?

    private let api = APIClient.shared

    func refresh() async {
        do {
            let next: WalletAccount = try await api.request("GET", "/me/wallet")
            account = next
            available = true
            error = nil
        } catch is CancellationError {
        } catch let failure as APIError where failure.status == 404 {
            account = nil
            available = false
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    func clear() {
        account = nil
        available = nil
        error = nil
    }

    /// «+L 100.00», «−L 50.00»
    static func signedLempiras(_ cents: Int) -> String {
        (cents < 0 ? "−" : "+") + Fmt.lempiras(abs(cents))
    }

    /// «+40 puntos», «−1 punto»
    static func signedPoints(_ points: Int) -> String {
        let n = abs(points)
        return (points < 0 ? "−" : "+") + "\(Fmt.number(n)) \(n == 1 ? "punto" : "puntos")"
    }

    private static let isoFractional: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()

    private static let isoPlain = ISO8601DateFormatter()

    /// Cuándo vence el código de pago. Si el reloj del teléfono no cuadra con el del servidor, se cuentan 30 s.
    static func expiry(of payCode: WalletPayCode, now: Date = Date()) -> Date {
        if let iso = payCode.expiresAt, let date = isoFractional.date(from: iso) ?? isoPlain.date(from: iso) {
            let remaining = date.timeIntervalSince(now)
            if remaining > 3 && remaining <= 35 { return date }
        }
        return now.addingTimeInterval(30)
    }
}
