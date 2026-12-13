import Foundation

// Las tarjetas que agrega el cliente en la demo de ClinPays (como src/lib/paymentMethods.ts): solo en la memoria de la
// app abierta (al cerrarla se olvidan) y solo la marca, los últimos 4 dígitos y el nombre. Nunca el número completo ni
// el CVV, y nada se guarda en el teléfono ni en el servidor. En la versión real, aquí iría el token de la pasarela.

enum CardBrand: String {
    case visa, mastercard, amex
    /// Cualquier otra tarjeta (la API la llama «otra»).
    case other = "otra"

    var title: String {
        switch self {
        case .visa: "Visa"
        case .mastercard: "Mastercard"
        case .amex: "American Express"
        case .other: "Tarjeta"
        }
    }

    /// Por los primeros dígitos.
    static func detect(_ digits: String) -> CardBrand {
        if digits.hasPrefix("4") { return .visa }
        if digits.hasPrefix("34") || digits.hasPrefix("37") { return .amex }
        if let two = Int(digits.prefix(2)), (51...55).contains(two) { return .mastercard }
        if let four = Int(digits.prefix(4)), (2221...2720).contains(four) { return .mastercard }
        return .other
    }
}

struct PaymentMethod: Identifiable, Equatable {
    let id: String
    let brand: CardBrand
    let last4: String
    let name: String
    var isDefault: Bool
}

@Observable
final class PaymentMethods {
    static let shared = PaymentMethods()

    private(set) var list: [PaymentMethod] = []

    var defaultMethod: PaymentMethod? { list.first { $0.isDefault } }

    /// Agrega la tarjeta (si ya estaba, la reemplaza) y la deja predeterminada si se pidió o si es la primera.
    @discardableResult
    func add(brand: CardBrand, last4: String, name: String, makeDefault: Bool) -> PaymentMethod {
        var next = list.filter { !($0.brand == brand && $0.last4 == last4) }
        let isDefault = makeDefault || !next.contains { $0.isDefault }
        if isDefault { next = next.map { var m = $0; m.isDefault = false; return m } }
        let method = PaymentMethod(id: UUID().uuidString, brand: brand, last4: last4, name: name, isDefault: isDefault)
        next.append(method)
        list = next
        return method
    }

    func remove(_ id: String) {
        list.removeAll { $0.id == id }
        if !list.isEmpty, !list.contains(where: { $0.isDefault }) { list[0].isDefault = true }
    }

    /// Al salir de la cuenta no queda ninguna tarjeta.
    func clear() {
        list = []
    }
}

/// Reglas de las tarjetas: Luhn, el formato del número y el vencimiento.
enum CardRules {
    static func digits(_ text: String) -> String {
        String(text.filter { $0.isASCII && $0.isNumber })
    }

    /// El dígito de control de las tarjetas (Luhn).
    static func luhn(_ digits: String) -> Bool {
        guard (12...19).contains(digits.count) else { return false }
        var sum = 0
        for (i, ch) in digits.reversed().enumerated() {
            guard var d = ch.wholeNumberValue else { return false }
            if i % 2 == 1 {
                d *= 2
                if d > 9 { d -= 9 }
            }
            sum += d
        }
        return sum % 10 == 0
    }

    /// Cuántos dígitos lleva: 15 Amex, 16 las demás.
    static func length(_ brand: CardBrand) -> Int { brand == .amex ? 15 : 16 }

    /// «4242 4242 4242 4242» o «3782 822463 10005» (Amex).
    static func grouped(_ digits: String) -> String {
        let groups = CardBrand.detect(digits) == .amex ? [4, 6, 5] : [4, 4, 4, 4, 3]
        var out: [String] = []
        var rest = Substring(digits)
        for size in groups where !rest.isEmpty {
            out.append(String(rest.prefix(size)))
            rest = rest.dropFirst(size)
        }
        return out.joined(separator: " ")
    }

    /// «MM/AA» mientras se escribe.
    static func formatExpiry(_ text: String) -> String {
        let d = digits(text).prefix(4)
        if d.count <= 2 { return String(d) }
        return String(d.prefix(2)) + "/" + String(d.dropFirst(2))
    }

    /// nil si está bien; si no, qué le pasa.
    static func expiryProblem(_ text: String, now: Date = Date()) -> String? {
        let d = digits(text)
        guard d.count == 4, let month = Int(d.prefix(2)), let year = Int(d.suffix(2)) else { return "Escribe el vencimiento como MM/AA." }
        guard (1...12).contains(month) else { return "El mes va de 01 a 12." }
        let calendar = Calendar(identifier: .gregorian)
        let current = calendar.dateComponents([.year, .month], from: now)
        let thisYear = (current.year ?? 2026) % 100
        let thisMonth = current.month ?? 1
        if year < thisYear || (year == thisYear && month < thisMonth) { return "Esta tarjeta ya venció." }
        return nil
    }
}
