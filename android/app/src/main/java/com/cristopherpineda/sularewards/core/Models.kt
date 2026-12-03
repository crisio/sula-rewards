package com.cristopherpineda.sularewards.core

import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.descriptors.PrimitiveKind
import kotlinx.serialization.descriptors.PrimitiveSerialDescriptor
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.intOrNull

// Lo que manda la API (api/src). Las llaves llegan en snake_case y el decodificador las pasa a camelCase (Api.json).

@Serializable
data class User(
    val id: String,
    val email: String,
    val fullName: String? = null,
    /** Su celular como cliente (+504XXXXXXXX): con él se une a programas desde la app. */
    val phone: String? = null,
)

@Serializable
data class Business(
    val id: String,
    val name: String,
    val slug: String,
    val category: String? = null,
    val city: String,
    /** Cuántos programas tiene (solo en GET /businesses). */
    val programs: Int? = null,
    /** El logo que subió el negocio (URL con versión), o null. */
    val logoUrl: String? = null,
    /** El logo horizontal (va arriba en la tarjeta, como «ITALO»), o null. */
    val wordmarkUrl: String? = null,
)

@Serializable
enum class ProgramType(val label: String, val hint: String, val defaultName: String, val defaultColor: String) {
    @SerialName("sellos") SELLOS("Sellos", "Un sello por visita o por compra", "Tarjeta de sellos", "#4f3fe0"),
    @SerialName("puntos") PUNTOS("Puntos", "Puntos según lo que gastan", "Puntos", "#f2820f"),
    @SerialName("cashback") CASHBACK("Cashback", "Un % de vuelta en saldo", "Cashback", "#16a34a"),
    @SerialName("giftcard") GIFTCARD("Gift card", "Saldo de regalo para cobrar", "Gift card", "#2e2b38");

    /** Como viaja en la API. */
    val apiName: String get() = name.lowercase()
}

/** Lo que define cada programa. Cada tipo usa sus campos (ver api/src/rules.ts). */
interface ProgramRules {
    val type: ProgramType
    val reward: String?
    val stampsGoal: Int?
    val pointsPer100: Int?
    val rewardPoints: Int?
    val cashbackBp: Int?

    /** «8 sellos = Café gratis», «10 puntos por cada L 100 · 200 puntos = Postre»… */
    val rules: String
        get() = when (type) {
            ProgramType.SELLOS -> "${stampsGoal ?: 0} sellos = ${reward ?: ""}"
            ProgramType.PUNTOS -> "${pointsPer100 ?: 0} puntos por cada L 100 · ${Fmt.number(rewardPoints ?: 0)} puntos = ${reward ?: ""}"
            ProgramType.CASHBACK -> "${Fmt.percent(cashbackBp ?: 0)}% de cada compra regresa como saldo"
            ProgramType.GIFTCARD -> "Saldo de regalo que se cobra en caja"
        }

    fun pointsFor(cents: Int): Int = (cents.toLong() * (pointsPer100 ?: 0) / 10_000).toInt()
    fun cashbackFor(cents: Int): Int = (cents.toLong() * (cashbackBp ?: 0) / 10_000).toInt()
}

@Serializable
data class Program(
    val id: String,
    val businessId: String,
    override val type: ProgramType,
    val name: String,
    val color: String,
    override val reward: String? = null,
    override val stampsGoal: Int? = null,
    @SerialName("points_per_100") override val pointsPer100: Int? = null,
    override val rewardPoints: Int? = null,
    override val cashbackBp: Int? = null,
    val active: Int = 1,
    /** Cuántos clientes tiene (solo en la lista del negocio). */
    val cards: Int? = null,
    // El diseño de la tarjeta (null = por defecto; ver api/src/cardDesign.ts)
    val textColor: String? = null,
    val stampIcon: String? = null,
    val rewardIcon: String? = null,
    val pattern: String? = null,
    val logoText: String? = null,
    val memberLabel: String? = null,
) : ProgramRules {
    val isActive: Boolean get() = active != 0
}

/** GET /programs/:id trae el programa con su negocio y sus números en el mismo objeto. */
@Serializable
data class ProgramExtras(val business: Business, val stats: Stats) {
    @Serializable
    data class Stats(val cards: Int, val rewardsPending: Int, val balanceCents: Int)
}

data class ProgramDetail(val program: Program, val business: Business, val stats: ProgramExtras.Stats)

/** Lo grande de la tarjeta, como en el Wallet: «SELLOS 7/8», «PUNTOS 1,250». */
@Serializable
data class Headline(val label: String, val value: String)

/** El programa como viaja dentro de la tarjeta (y en la página pública del negocio). */
@Serializable
data class CardProgram(
    val id: String,
    override val type: ProgramType,
    val name: String,
    val color: String,
    override val reward: String? = null,
    override val stampsGoal: Int? = null,
    @SerialName("points_per_100") override val pointsPer100: Int? = null,
    override val rewardPoints: Int? = null,
    override val cashbackBp: Int? = null,
    /** El diseño ya resuelto por la API (sus llaves vienen en camelCase: se lee a mano en ui/CardDesign.kt). */
    val design: JsonObject? = null,
) : ProgramRules

@Serializable
data class CardBusiness(
    val name: String,
    val slug: String,
    val city: String,
    val category: String? = null,
    val logoUrl: String? = null,
    val wordmarkUrl: String? = null,
)

@Serializable
enum class MovementKind {
    @SerialName("alta") ALTA,
    @SerialName("sello") SELLO,
    @SerialName("compra") COMPRA,
    @SerialName("canje") CANJE,
    @SerialName("uso") USO,
    @SerialName("recarga") RECARGA,
}

@Serializable
data class Movement(
    val id: String,
    val kind: MovementKind,
    val stamps: Int = 0,
    val rewards: Int = 0,
    val points: Int = 0,
    val cents: Int = 0,
    val purchaseCents: Int? = null,
    val createdAt: String,
) {
    /** «+1 sello», «Compra de L 250.00 · +25 puntos»… */
    val summary: String
        get() = when (kind) {
            MovementKind.ALTA -> if (cents > 0) "Tarjeta creada con ${Fmt.lempiras(cents)}" else "Tarjeta creada"
            MovementKind.SELLO -> {
                val prize = if (rewards > 0) " · ¡${if (rewards == 1) "premio" else "$rewards premios"}!" else ""
                "+$stamps ${if (stamps == 1) "sello" else "sellos"}$prize"
            }
            MovementKind.COMPRA -> {
                val earned = if (points > 0) "+${Fmt.number(points)} puntos" else "+${Fmt.lempiras(cents)}"
                "Compra de ${Fmt.lempiras(purchaseCents ?: 0)} · $earned"
            }
            MovementKind.CANJE -> if (points != 0) "Canjeó premio (−${Fmt.number(-points)} puntos)" else "Canjeó premio"
            MovementKind.USO -> "Usó ${Fmt.lempiras(-cents)}"
            MovementKind.RECARGA -> "Recarga de ${Fmt.lempiras(cents)}"
        }
}

/** Lo que cambió con el último movimiento (POST /cards/:id/actions). */
@Serializable
data class ActionResult(
    val kind: MovementKind,
    val stamps: Int = 0,
    val rewards: Int = 0,
    val points: Int = 0,
    val cents: Int = 0,
)

/** La tarjeta vista desde caja (GET /cards/:id): con celular, correo e historial. */
@Serializable
data class StaffCard(
    val id: String,
    val code: String,
    val customerName: String,
    val stamps: Int = 0,
    val rewards: Int = 0,
    val points: Int = 0,
    val balanceCents: Int = 0,
    val headline: Headline,
    val status: String,
    val program: CardProgram,
    val business: CardBusiness,
    val phone: String,
    val email: String? = null,
    val movements: List<Movement>? = null,
    val result: ActionResult? = null,
)

/** Un cliente en la lista del programa (GET /programs/:id/cards). */
@Serializable
data class CardRow(
    val id: String,
    val code: String,
    val customerName: String,
    val phone: String,
    val headline: Headline,
    val rewards: Int = 0,
)

/** POST /programs/:id/cards */
@Serializable
data class CreatedCard(val id: String)

/** Si la tarjeta se puede guardar en Apple Wallet o en Google Wallet (según lo que tenga configurado la API). */
@Serializable
data class WalletAvailability(val apple: Boolean = false, val google: Boolean = false)

/** Una tarjeta en la cuenta del cliente (GET /wallet, /wallet/cards/:id). Sin celular ni correo. */
@Serializable
data class CustomerCard(
    val id: String,
    val code: String,
    val customerName: String,
    val stamps: Int = 0,
    val rewards: Int = 0,
    val points: Int = 0,
    val balanceCents: Int = 0,
    val headline: Headline,
    val status: String,
    val program: CardProgram,
    val business: CardBusiness,
    val wallet: WalletAvailability = WalletAvailability(),
    val movements: List<Movement>? = null,
)

/** Promoción de un negocio, como la ve el cliente. */
@Serializable
data class BusinessPromotion(
    val id: String,
    val title: String,
    val body: String? = null,
    val endsOn: String? = null,
    val createdAt: String,
)

/** Un negocio en «Explorar» (GET /public/businesses y dentro de cada promoción). */
@Serializable
data class DirectoryBusiness(
    val name: String,
    val slug: String,
    val category: String? = null,
    val city: String,
    val logoUrl: String? = null,
    val programs: Int? = null,
)

/** GET /public/promotions */
@Serializable
data class FeedPromotion(
    val id: String,
    val title: String,
    val body: String? = null,
    val endsOn: String? = null,
    val createdAt: String,
    val business: DirectoryBusiness,
)

/** GET /public/b/:slug: el negocio con sus programas abiertos y sus promociones vigentes. */
@Serializable
data class PublicBusiness(
    val name: String,
    val slug: String,
    val city: String,
    val category: String? = null,
    val logoUrl: String? = null,
    val programs: List<CardProgram> = emptyList(),
    val promotions: List<BusinessPromotion> = emptyList(),
)

/** Una promoción vista por su dueño (GET /businesses/:id/promotions). */
@Serializable
data class Promotion(
    val id: String,
    val businessId: String,
    val title: String,
    val body: String? = null,
    val endsOn: String? = null,
    val active: Int = 1,
    val createdAt: String,
) {
    val isActive: Boolean get() = active != 0
    val isExpired: Boolean get() = endsOn?.let { it < Fmt.today() } ?: false
}

/** Qué formas de entrar están listas (GET /auth/config). En Android se entra con Google con el client ID «web». */
@Serializable
data class AuthConfig(
    val apple: Boolean = false,
    val googleIosClientId: String? = null,
    val googleWebClientId: String? = null,
    /** El asistente de Claude (POST /assistant): solo si la API tiene la llave de Anthropic. */
    val assistant: Boolean = false,
)

/** POST /assistant */
@Serializable
data class AssistantReply(val reply: String)

/** POST /auth/verify, /auth/google y POST /demo/session (la cuenta compartida de la demo, demo@demo.invalid). */
@Serializable
data class SignedIn(val token: String, val user: User)

/** GET /public/cards/:id/google: el enlace para guardar la tarjeta en Google Wallet. */
@Serializable
data class GoogleSaveUrl(val url: String)

/** El texto que se muestra debajo del nombre: «Cafetería · San Pedro Sula». */
fun subtitle(category: String?, city: String?): String =
    listOfNotNull(category, city).filter { it.isNotBlank() }.joinToString(" · ")

/** La API guarda los sí/no de D1 como 0/1: aquí se aceptan 0/1 y true/false. */
object FlexibleBoolean : KSerializer<Boolean> {
    override val descriptor: SerialDescriptor =
        PrimitiveSerialDescriptor("com.cristopherpineda.sularewards.FlexibleBoolean", PrimitiveKind.BOOLEAN)

    override fun serialize(encoder: Encoder, value: Boolean) = encoder.encodeBoolean(value)

    override fun deserialize(decoder: Decoder): Boolean {
        val json = decoder as? JsonDecoder ?: return decoder.decodeBoolean()
        val value = json.decodeJsonElement() as? JsonPrimitive ?: return false
        return value.booleanOrNull ?: value.intOrNull?.let { it != 0 } ?: false
    }
}

/** Un premio de la ruleta (en el orden en que se dibuja). losing = «Sigue intentando». */
@Serializable
data class WheelPrize(
    val id: String,
    val label: String,
    val color: String? = null,
    @Serializable(with = FlexibleBoolean::class) val losing: Boolean = false,
)

/**
 * Un juego activo del negocio, como lo ve el cliente en su tarjeta (GET /public/cards/:id/games). Cada visita da una
 * vuelta de ruleta o un boleto de rifa. winner: null = la rifa no se ha sorteado.
 */
@Serializable
data class CardGame(
    val id: String,
    val type: String,
    val name: String,
    val prize: String? = null,
    val drawOn: String? = null,
    val prizes: List<WheelPrize> = emptyList(),
    val spins: Int = 0,
    val tickets: Int = 0,
    @Serializable(with = FlexibleBoolean::class) val winner: Boolean? = null,
) {
    val isRuleta: Boolean get() = type == "ruleta"
    val isRifa: Boolean get() = type == "rifa"
}

/** POST /public/cards/:id/games/:gameId/spin: el premio, su posición en la ruleta y el cupón para caja (null si perdió). */
@Serializable
data class SpinResult(
    val prize: WheelPrize,
    val index: Int,
    val code: String? = null,
    val spins: Int = 0,
)

/** Un premio de ruleta que el cliente ganó y falta canjear en caja (GET /cards/:id/prizes). */
@Serializable
data class PendingPrize(
    val id: String,
    val gameName: String,
    val label: String,
    val code: String,
    val createdAt: String,
)

// --- Billetera (api/src/billetera.ts): saldo en lempiras, puntos y nivel. Solo existe si GET /me/wallet responde 200. ---
// Los campos nuevos (scope, topup, transfer, balances) vienen con valores por defecto: así la app sirve con las dos marcas.

/** El nivel siguiente (null en Platino). */
@Serializable
data class WalletNextLevel(val name: String, val min: Int = 0)

/** El nivel por los puntos ganados en total; progress va de 0 a 1 hacia el siguiente. */
@Serializable
data class WalletLevel(
    val name: String,
    val min: Int = 0,
    val next: WalletNextLevel? = null,
    val progress: Double = 0.0,
)

/** El negocio de un saldo (en «negocio», cada negocio tiene el suyo). */
@Serializable
data class WalletBusiness(
    val id: String = "",
    val name: String,
    val slug: String = "",
    val logoUrl: String? = null,
)

@Serializable
data class WalletBalance(val business: WalletBusiness, val balanceCents: Int = 0)

/** GET /me/wallet */
@Serializable
data class MyWallet(
    val balanceCents: Int = 0,
    val points: Int = 0,
    val lifetimePoints: Int = 0,
    val level: WalletLevel = WalletLevel(name = "Bronce"),
    val phone: String? = null,
    /** «red»: un solo saldo para toda la red. «negocio»: el saldo es de cada negocio donde se cargó. */
    val scope: String = "red",
    /** «demo»: hay recarga de prueba. «caja»: solo se recarga en efectivo en caja. */
    val topup: String = "demo",
    val transfer: Boolean = true,
    /** En «negocio», el saldo en cada negocio (el de más saldo primero). */
    val balances: List<WalletBalance> = emptyList(),
) {
    val perBusiness: Boolean get() = scope == "negocio"
    val demoTopup: Boolean get() = topup == "demo"

    /** Los puntos que le faltan para el siguiente nivel (null si ya está en el último). */
    val pointsToNext: Int? get() = level.next?.let { (it.min - lifetimePoints).coerceAtLeast(0) }
}

/** El negocio de un movimiento de la billetera. */
@Serializable
data class WalletMovementBusiness(val name: String, val slug: String = "")

/** GET /me/wallet/movements: kind es recarga, pago, envio o recibido; cents y points llevan signo. */
@Serializable
data class WalletMovement(
    val id: String,
    val kind: String,
    val cents: Int = 0,
    val points: Int = 0,
    val business: WalletMovementBusiness? = null,
    val counterpart: String? = null,
    val note: String? = null,
    val createdAt: String,
) {
    /** «Recarga», «Pago», «Enviaste», «Recibiste». */
    val title: String
        get() = when (kind) {
            "recarga" -> "Recarga"
            "pago" -> "Pago"
            "envio" -> "Enviaste"
            "recibido" -> "Recibiste"
            else -> kind.replaceFirstChar { it.uppercase() }
        }

    /** El negocio o la persona (o la nota, si no hay ninguno). */
    val detail: String?
        get() = business?.name ?: counterpart ?: note
}

/** POST /me/wallet/pay-code: el texto del QR (CPW1.…) y cuándo vence (ISO, a 30 s). */
@Serializable
data class WalletPayCode(val code: String, val expiresAt: String? = null)

/** POST /me/wallet/topup (la recarga de prueba). */
@Serializable
data class WalletTopupResult(val balanceCents: Int = 0, val points: Int = 0, val pointsEarned: Int = 0)

@Serializable
data class WalletCustomer(val name: String)

@Serializable
data class WalletLevelName(val name: String)

/** POST /businesses/:id/wallet/lookup: quién es y su saldo (en «negocio», el de ese negocio). */
@Serializable
data class WalletLookup(
    val customer: WalletCustomer,
    val balanceCents: Int = 0,
    val level: WalletLevelName? = null,
    val scope: String = "red",
) {
    val perBusiness: Boolean get() = scope == "negocio"
}

/** POST /businesses/:id/wallet/charge: lo cobrado, lo que le queda y la línea de lealtad («+1 sello (5 de 8)»). */
@Serializable
data class WalletChargeResult(
    val chargedCents: Int = 0,
    val balanceCents: Int = 0,
    val pointsEarned: Int = 0,
    val customer: WalletCustomer? = null,
    val loyalty: String? = null,
)

/** POST /businesses/:id/wallet/topup: la recarga en efectivo en caja. */
@Serializable
data class WalletCashTopupResult(
    val loadedCents: Int = 0,
    val balanceCents: Int = 0,
    val pointsEarned: Int = 0,
    val customer: WalletCustomer? = null,
)
