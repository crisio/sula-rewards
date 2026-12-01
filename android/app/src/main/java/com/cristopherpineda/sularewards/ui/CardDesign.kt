package com.cristopherpineda.sularewards.ui

import com.cristopherpineda.sularewards.core.CardProgram
import com.cristopherpineda.sularewards.core.Program
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlin.math.pow

// El diseño de la tarjeta del comercio, igual que en la API y la web (api/src/cardDesign.ts): color del texto, íconos
// de los sellos y del premio, fondo, texto junto al logo y cómo se le dice al cliente.

data class CardDesign(
    val textColor: String,
    val stampIcon: String,
    val rewardIcon: String,
    val pattern: String,
    /** null = el nombre del negocio (o nada si tiene logo horizontal); "" = nada a propósito. */
    val logoText: String?,
    val memberLabel: String,
)

const val DARK_TEXT = "#1d1b26"
const val LIGHT_TEXT = "#ffffff"
private val PATTERNS = setOf("liso", "circulos", "puntos", "rayas")

private fun channels(hex: String) = listOf(1, 3, 5).map { (hex.substring(it, it + 2).toIntOrNull(16) ?: 0) / 255.0 }

/** Luminancia relativa (WCAG) de un color #rrggbb. */
fun luminance(hex: String): Double {
    if (!Regex("^#[0-9a-fA-F]{6}$").matches(hex)) return 0.0
    val (r, g, b) = channels(hex).map { if (it <= 0.03928) it / 12.92 else ((it + 0.055) / 1.055).pow(2.4) }
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** El texto que se lee mejor sobre ese fondo: oscuro en fondos claros, blanco en los oscuros. */
fun autoTextColor(background: String): String {
    val l = luminance(background)
    fun contrast(a: Double, b: Double) = (maxOf(a, b) + 0.05) / (minOf(a, b) + 0.05)
    return if (contrast(l, luminance(DARK_TEXT)) >= contrast(l, luminance(LIGHT_TEXT))) DARK_TEXT else LIGHT_TEXT
}

/** Mezcla dos colores #rrggbb (t = 0 → a, t = 1 → b). */
fun mixHex(a: String, b: String, t: Float): String {
    val ca = channels(a)
    val cb = channels(b)
    return "#" + ca.indices.joinToString("") { "%02x".format(((ca[it] + (cb[it] - ca[it]) * t) * 255).toInt().coerceIn(0, 255)) }
}

fun cardDesign(
    color: String,
    textColor: String? = null,
    stampIcon: String? = null,
    rewardIcon: String? = null,
    pattern: String? = null,
    logoText: String? = null,
    memberLabel: String? = null,
): CardDesign = CardDesign(
    textColor = textColor?.takeIf { it.isNotEmpty() } ?: autoTextColor(color),
    stampIcon = stampIcon?.takeIf { STAMP_ICONS.containsKey(it) } ?: "check",
    rewardIcon = rewardIcon?.takeIf { STAMP_ICONS.containsKey(it) } ?: "regalo",
    pattern = pattern?.takeIf { it in PATTERNS } ?: "liso",
    logoText = logoText,
    memberLabel = memberLabel?.takeIf { it.isNotEmpty() } ?: "Cliente",
)

private fun JsonObject.text(key: String) = (this[key] as? JsonPrimitive)?.takeIf { it.isString }?.content

/** El diseño de la tarjeta de un cliente (lo manda la API ya resuelto). */
fun CardProgram.cardDesign(): CardDesign {
    val d = design ?: return cardDesign(color)
    return cardDesign(color, d.text("textColor"), d.text("stampIcon"), d.text("rewardIcon"), d.text("pattern"), d.text("logoText"), d.text("memberLabel"))
}

/** El diseño de un programa del negocio (con sus columnas tal cual). */
fun Program.cardDesign(): CardDesign = cardDesign(color, textColor, stampIcon, rewardIcon, pattern, logoText, memberLabel)
