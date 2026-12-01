package com.cristopherpineda.sularewards.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.cristopherpineda.sularewards.core.Fmt
import com.cristopherpineda.sularewards.core.Headline
import com.cristopherpineda.sularewards.core.ProgramType
import kotlin.math.PI
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * La tarjeta como se ve en Apple Wallet o Google Wallet, con el diseño del comercio (src/components/WalletCard.tsx y
 * el pase de api/src/apple.ts): «SELLOS 1 de 5», la tira con los sellos y «Para tu premio: faltan N».
 */
@Composable
fun WalletCard(
    type: ProgramType,
    color: String,
    businessName: String,
    headline: Headline,
    modifier: Modifier = Modifier,
    logoUrl: String? = null,
    customerName: String? = null,
    reward: String? = null,
    stamps: Int = 0,
    stampsGoal: Int? = null,
    rewards: Int = 0,
    points: Int? = null,
    rewardPoints: Int? = null,
    wordmarkUrl: String? = null,
    design: CardDesign? = null,
    compact: Boolean = false,
) {
    val d = design ?: cardDesign(color)
    val cardColor = hexColor(color)
    val ink = hexColor(d.textColor)
    val label = hexColor(mixHex(d.textColor, color, 0.28f))
    val goal = if (type == ProgramType.SELLOS) stampsGoal ?: 0 else 0
    val shape = RoundedCornerShape(20.dp)
    var wordmarkFailed by remember(wordmarkUrl) { mutableStateOf(false) }
    val hasWordmark = wordmarkUrl != null && !wordmarkFailed

    val header = when (type) {
        ProgramType.SELLOS -> Headline("SELLOS", "$stamps de $goal")
        ProgramType.PUNTOS -> headline
        else -> Headline("SALDO", headline.value)
    }
    val big = when (type) {
        ProgramType.SELLOS -> header.value to "sellos"
        ProgramType.PUNTOS -> headline.value to "puntos"
        else -> headline.value to headline.label.lowercase()
    }
    val goalText: Pair<String, String>? = when {
        type == ProgramType.SELLOS && customerName != null -> "PARA TU PREMIO" to (if (rewards > 0) "¡Ya lo ganaste!" else "Faltan ${goal - stamps}")
        type == ProgramType.PUNTOS && points != null && rewardPoints != null && rewardPoints > 0 -> {
            val left = rewardPoints - points
            "PARA TU PREMIO" to (if (left <= 0) "¡Ya puedes canjear!" else "Faltan ${Fmt.number(left)} ${if (left == 1) "punto" else "puntos"}")
        }
        reward != null -> "PREMIO" to reward
        else -> null
    }
    val logoText = d.logoText ?: if (hasWordmark) "" else businessName

    Column(
        modifier = modifier
            .fillMaxWidth()
            .shadow(14.dp, shape, ambientColor = cardColor, spotColor = cardColor)
            .background(cardColor, shape)
            .padding(vertical = 16.dp)
            .clearAndSetSemantics { contentDescription = "$businessName: ${header.label} ${header.value}" },
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(Modifier.padding(horizontal = 18.dp), verticalAlignment = Alignment.CenterVertically) {
            Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                if (hasWordmark) {
                    AsyncImage(
                        model = wordmarkUrl,
                        contentDescription = null,
                        contentScale = ContentScale.Fit,
                        alignment = Alignment.CenterStart,
                        onError = { wordmarkFailed = true },
                        modifier = Modifier.height(30.dp).widthIn(max = 170.dp),
                    )
                } else {
                    Box(
                        Modifier.size(30.dp).clip(RoundedCornerShape(9.dp)).background(Color.White.copy(alpha = 0.92f)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(type.icon, contentDescription = null, tint = cardColor, modifier = Modifier.size(16.dp))
                        if (logoUrl != null) {
                            AsyncImage(model = logoUrl, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                        }
                    }
                }
                if (logoText.isNotEmpty()) {
                    Text(logoText, color = ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            Spacer(Modifier.size(8.dp))
            Column(horizontalAlignment = Alignment.End) {
                DesignLabel(header.label, label)
                Text(header.value, color = ink, fontSize = 22.sp, fontWeight = FontWeight.Bold, maxLines = 1)
            }
        }

        if (!compact) {
            val drawn = goal > 0 || d.pattern != "liso"
            Box(
                if (drawn) Modifier.fillMaxWidth().aspectRatio(STRIP_W / STRIP_H) else Modifier.fillMaxWidth().heightIn(min = 64.dp),
                contentAlignment = Alignment.CenterStart,
            ) {
                if (drawn) {
                    Canvas(Modifier.fillMaxSize()) {
                        val s = size.width / STRIP_W
                        clipRect { drawPattern(d.pattern, ink, s) }
                        // El regalo se llena solo con la tarjeta completa (el premio pendiente lo dice el texto de abajo).
                        if (goal > 0) drawStamps(goal, stamps, stamps >= goal, d, color, ink, s)
                    }
                }
                // El número grande solo sin sellos (puntos, saldo): con sellos va arriba, como en el pase de Wallet.
                if (goal == 0) {
                    Column(Modifier.padding(start = 18.dp)) {
                        Text(big.first, color = ink, fontSize = 32.sp, fontWeight = FontWeight.Light, maxLines = 1, softWrap = false)
                        Text(big.second, color = label, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }

            if (customerName != null || goalText != null) {
                Row(Modifier.padding(horizontal = 18.dp), verticalAlignment = Alignment.Bottom) {
                    Column(Modifier.weight(1f)) {
                        if (customerName != null) {
                            DesignLabel(d.memberLabel.uppercase(), label)
                            Text(customerName.substringBefore(' ').ifEmpty { customerName }, color = ink, fontSize = 17.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                    if (goalText != null) {
                        Column(Modifier.weight(1f), horizontalAlignment = Alignment.End) {
                            DesignLabel(goalText.first, label)
                            Text(goalText.second, color = ink, fontSize = 17.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun DesignLabel(text: String, color: Color) {
    Text(text, color = color, fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.2.sp)
}

// La tira mide como la del pase (375×144 puntos) y los sellos se acomodan igual que en api/src/images.ts.
private const val STRIP_W = 375f
private const val STRIP_H = 144f

private class Slot(val x: Float, val y: Float, val d: Float)

/** Los sellos a todo lo ancho, en las filas (1 a 3) que los dejen más grandes (máximo 56 puntos). */
private fun stampLayout(goal: Int): List<Slot> {
    val margin = 14f
    val gap = 8f
    val areaW = STRIP_W - 2 * margin
    val areaH = STRIP_H - 2 * margin
    val layouts = (1..3).map { rows ->
        val perRow = ceil(goal / rows.toFloat()).toInt()
        Triple(rows, perRow, floor(min(min((areaW - (perRow - 1) * gap) / perRow, (areaH - (rows - 1) * gap) / rows), 56f)))
    }
    val (rows, perRow, d) = layouts.reduce { a, b -> if (b.third > a.third) b else a }
    val left = margin + (areaW - (perRow * d + (perRow - 1) * gap)) / 2
    val top = (STRIP_H - (rows * d + (rows - 1) * gap)) / 2
    return (0 until goal).map { Slot(left + (it % perRow) * (d + gap), top + (it / perRow) * (d + gap), d) }
}

/** El dibujo suave del fondo, del color del texto con poca opacidad. */
private fun DrawScope.drawPattern(pattern: String, ink: Color, s: Float) {
    val soft = ink.copy(alpha = 0.13f)
    when (pattern) {
        "circulos", "puntos" -> {
            val centers = listOf(9f to 9f, 27f to 9f, 0f to 27f, 18f to 27f, 36f to 27f)
            var ty = 0f
            while (ty * s < size.height) {
                var tx = 0f
                while (tx * s < size.width) {
                    for ((cx, cy) in centers) {
                        val c = Offset((tx + cx) * s, (ty + cy) * s)
                        if (pattern == "puntos") drawCircle(soft, 1.4f * s, c) else drawCircle(soft, 3.2f * s, c, style = Stroke(1.2f * s))
                    }
                    tx += 36f
                }
                ty += 36f
            }
        }
        "rayas" -> {
            // Líneas a 45° (x + y = constante), una cada 9 puntos.
            var k = 0f
            while (k < STRIP_W + STRIP_H) {
                drawLine(soft, Offset(k * s, 0f), Offset(0f, k * s), strokeWidth = 1.2f * s)
                k += 9f
            }
        }
    }
}

private fun DrawScope.drawStamps(goal: Int, stamps: Int, rewardReady: Boolean, d: CardDesign, background: String, ink: Color, s: Float) {
    val bg = hexColor(background)
    val darkText = luminance(d.textColor) < luminance(background)
    val light = hexColor(mixHex(background, "#ffffff", if (darkText) 0.82f else 0.14f))
    stampLayout(goal).forEachIndexed { i, slot ->
        val last = i == goal - 1
        val full = if (last) rewardReady else i < stamps
        val icon = STAMP_ICONS[if (last) d.rewardIcon else d.stampIcon] ?: STAMP_ICONS.getValue("check")
        val r = slot.d / 2 * s
        val center = Offset((slot.x + slot.d / 2) * s, (slot.y + slot.d / 2) * s)
        val unit = 0.54f * slot.d / 24f * s
        fun drawIcon(color: Color) {
            for (points in icon.paths) {
                val path = Path()
                for (p in points.indices step 2) {
                    val x = center.x + (points[p] - 12f) * unit
                    val y = center.y + (points[p + 1] - 12f) * unit
                    if (p == 0) path.moveTo(x, y) else path.lineTo(x, y)
                }
                drawPath(path, color, style = Stroke(width = 2f * unit, cap = StrokeCap.Round, join = StrokeJoin.Round))
            }
        }
        if (full) {
            drawCircle(ink, r, center)
            drawIcon(bg)
        } else {
            drawCircle(light, r, center)
            val ring = max(1.5f, 1.6f * s)
            val ringR = r - ring / 2 - 1.2f * s
            if (last) {
                drawCircle(ink.copy(alpha = 0.7f), ringR, center, style = Stroke(ring))
                drawIcon(ink.copy(alpha = 0.8f))
            } else {
                val dashes = max(10, ((2 * PI * ringR) / (5 * s)).roundToInt())
                val period = (2 * PI * ringR / dashes).toFloat()
                drawCircle(
                    ink.copy(alpha = 0.45f),
                    ringR,
                    center,
                    style = Stroke(ring, pathEffect = PathEffect.dashPathEffect(floatArrayOf(period * 0.55f, period * 0.45f))),
                )
                drawIcon(ink.copy(alpha = 0.5f))
            }
        }
    }
}
