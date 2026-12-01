package com.cristopherpineda.sularewards.ui.customer

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.cristopherpineda.sularewards.core.Api
import com.cristopherpineda.sularewards.core.ApiError
import com.cristopherpineda.sularewards.core.CardGame
import com.cristopherpineda.sularewards.core.Fmt
import com.cristopherpineda.sularewards.core.SpinResult
import com.cristopherpineda.sularewards.core.Wheel
import com.cristopherpineda.sularewards.core.WheelPrize
import com.cristopherpineda.sularewards.core.userMessage
import com.cristopherpineda.sularewards.ui.FinePrint
import com.cristopherpineda.sularewards.ui.Haptics
import com.cristopherpineda.sularewards.ui.Notice
import com.cristopherpineda.sularewards.ui.Panel
import com.cristopherpineda.sularewards.ui.PrimaryButton
import com.cristopherpineda.sularewards.ui.RowDivider
import com.cristopherpineda.sularewards.ui.SectionTitle
import com.cristopherpineda.sularewards.ui.Sula
import com.cristopherpineda.sularewards.ui.hexColor
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlin.random.Random

/**
 * «Juega y gana» en la tarjeta del cliente: la ruleta y las rifas activas del negocio (GET /public/cards/:id/games).
 * Cada visita da una vuelta o un boleto. Sin juegos (o si la API no los tiene) no se muestra nada.
 * [reload] cambia al jalar para actualizar.
 */
@Composable
fun CardGames(cardId: String, businessName: String, reload: Int = 0) {
    var games by remember(cardId) { mutableStateOf<List<CardGame>>(emptyList()) }

    LaunchedEffect(cardId, reload) {
        try {
            games = Api.request<List<CardGame>>("GET", "/public/cards/$cardId/games").filter { it.isRuleta || it.isRifa }
        } catch (e: CancellationException) {
            throw e
        } catch (ignored: Exception) {
            // Los juegos son un extra: si no cargan, la tarjeta se ve igual.
        }
    }
    if (games.isEmpty()) return

    Panel(spacing = 14.dp) {
        SectionTitle("Juega y gana")
        FinePrint("Cada visita a $businessName te da una vuelta en la ruleta o un boleto para la rifa.")
        games.forEachIndexed { index, game ->
            if (index > 0) RowDivider()
            key(game.id) {
                if (game.isRuleta) {
                    RouletteGame(cardId, game) { left ->
                        games = games.map { if (it.id == game.id) it.copy(spins = left) else it }
                    }
                } else {
                    RaffleGame(game)
                }
            }
        }
    }
}

/** La ruleta: se gira con las vueltas que tiene la tarjeta; la API decide el premio y aquí solo se anima. */
@Composable
private fun RouletteGame(cardId: String, game: CardGame, onSpinsLeft: (Int) -> Unit) {
    val view = LocalView.current
    val scope = rememberCoroutineScope()
    val rotation = remember { Animatable(0f) }
    var spinning by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<SpinResult?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    val spins = game.spins

    fun spin() {
        if (spinning || spins <= 0 || game.prizes.isEmpty()) return
        scope.launch {
            spinning = true
            result = null
            error = null
            try {
                val spun = Api.request<SpinResult>("POST", "/public/cards/$cardId/games/${game.id}/spin")
                val count = game.prizes.size
                val index = spun.index.takeIf { it in 0 until count }
                    ?: game.prizes.indexOfFirst { it.id == spun.prize.id }.takeIf { it >= 0 }
                    ?: 0
                rotation.snapTo(rotation.value % 360f)
                val turn = Wheel.turnTo(index, count, rotation.value, turns = 6, offset = Random.nextFloat() - 0.5f)
                rotation.animateTo(rotation.value + turn, tween(durationMillis = 4200, easing = LinearOutSlowInEasing))
                result = spun
                onSpinsLeft(spun.spins)
                if (spun.code != null) Haptics.success(view) else Haptics.tap(view)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = e.userMessage
                if ((e as? ApiError)?.status == 409) onSpinsLeft(0)
                Haptics.error(view)
            }
            spinning = false
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(game.name, color = Sula.colors.ink, fontSize = 17.sp, fontWeight = FontWeight.Bold)
        Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
            WheelDial(
                prizes = game.prizes,
                rotation = { rotation.value },
                modifier = Modifier.widthIn(max = 300.dp).fillMaxWidth().aspectRatio(1f),
            )
        }
        PrimaryButton(
            when {
                spinning -> "Girando…"
                spins == 1 -> "Girar (te queda 1)"
                else -> "Girar (te quedan $spins)"
            },
            onClick = ::spin,
            enabled = spins > 0 && !spinning && game.prizes.isNotEmpty(),
            icon = Icons.Filled.Refresh,
        )
        if (spins <= 0 && !spinning && result == null) {
            FinePrint("Cada visita te da una vuelta.", Modifier.fillMaxWidth(), textAlign = TextAlign.Center)
        }
        result?.let { SpinOutcome(it) }
        error?.let { Notice(it) }
    }
}

/** Lo que salió en la ruleta: el cupón para caja, o «Sigue intentando». */
@Composable
private fun SpinOutcome(result: SpinResult) {
    val c = Sula.colors
    val code = result.code
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background((if (code != null) c.success else c.muted).copy(alpha = 0.12f), RoundedCornerShape(14.dp))
            .padding(14.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (code != null) {
            Text(
                "¡Ganaste ${result.prize.label}!",
                color = c.success,
                fontSize = 18.sp,
                fontWeight = FontWeight.Bold,
                textAlign = TextAlign.Center,
            )
            SelectionContainer {
                Text(code, color = c.ink, fontSize = 28.sp, fontWeight = FontWeight.Black, fontFamily = FontFamily.Monospace, letterSpacing = 4.sp)
            }
            FinePrint("Enséñale este código al cajero para canjear tu premio.", textAlign = TextAlign.Center)
        } else {
            Text("Sigue intentando", color = c.ink, fontSize = 18.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
            FinePrint(
                if (result.spins > 0) "Esta vez no hubo premio. Todavía tienes vueltas." else "Esta vez no hubo premio. Con tu próxima visita tienes otra vuelta.",
                textAlign = TextAlign.Center,
            )
        }
    }
}

/** La ruleta dibujada: un gajo por premio con su color y su nombre, la flecha fija arriba y el centro. */
@Composable
private fun WheelDial(prizes: List<WheelPrize>, rotation: () -> Float, modifier: Modifier = Modifier) {
    val measurer = rememberTextMeasurer(cacheSize = 16)
    val pointer = Sula.colors.ink
    val fills = prizes.mapIndexed { i, prize -> segmentColor(prize, i) }

    Box(modifier, contentAlignment = Alignment.Center) {
        // Solo gira la capa: el dibujo no se repite en cada cuadro de la animación.
        Canvas(Modifier.fillMaxSize().padding(top = 12.dp).graphicsLayer { rotationZ = rotation() }) {
            val diameter = size.minDimension
            if (diameter <= 0f || prizes.isEmpty()) return@Canvas
            val radius = diameter / 2f
            val topLeft = Offset(center.x - radius, center.y - radius)
            val square = Size(diameter, diameter)
            val sweep = Wheel.sweep(prizes.size)
            val labelWidth = (radius * 0.6f).toInt().coerceAtLeast(1)
            prizes.forEachIndexed { i, prize ->
                val start = -90f + i * sweep
                drawArc(fills[i], startAngle = start, sweepAngle = sweep, useCenter = true, topLeft = topLeft, size = square)
                drawArc(
                    Color.White,
                    startAngle = start,
                    sweepAngle = sweep,
                    useCenter = true,
                    topLeft = topLeft,
                    size = square,
                    style = Stroke(width = 2.dp.toPx()),
                )
                val label = measurer.measure(
                    text = AnnotatedString(prize.label),
                    style = TextStyle(
                        color = if (fills[i].luminance() > 0.6f) Sula.logoInk else Color.White,
                        fontSize = if (prizes.size > 6) 11.sp else 13.sp,
                        fontWeight = FontWeight.Bold,
                    ),
                    overflow = TextOverflow.Ellipsis,
                    maxLines = 1,
                    constraints = Constraints(maxWidth = labelWidth),
                )
                // El nombre va a lo largo del gajo, del centro hacia afuera.
                rotate(degrees = start + sweep / 2f, pivot = center) {
                    drawText(label, topLeft = Offset(center.x + radius * 0.3f, center.y - label.size.height / 2f))
                }
            }
            drawCircle(Color.White, radius = radius - 2.dp.toPx(), center = center, style = Stroke(width = 4.dp.toPx()))
        }
        // El centro de la ruleta.
        Box(
            Modifier
                .padding(top = 12.dp)
                .size(40.dp)
                .background(Color.White, CircleShape)
                .border(3.dp, pointer, CircleShape),
        )
        // La flecha, fija arriba.
        Canvas(Modifier.align(Alignment.TopCenter).size(width = 26.dp, height = 30.dp)) {
            val arrow = Path().apply {
                moveTo(0f, 0f)
                lineTo(size.width, 0f)
                lineTo(size.width / 2f, size.height)
                close()
            }
            drawPath(arrow, pointer)
            drawPath(arrow, Color.White, style = Stroke(width = 2.dp.toPx()))
        }
    }
}

/** El color del gajo: el del premio, o uno de la paleta (gris para «Sigue intentando»). */
private fun segmentColor(prize: WheelPrize, index: Int): Color {
    val hex = prize.color
    return when {
        !hex.isNullOrBlank() -> hexColor(hex)
        prize.losing -> Color(0xFF9A98A8)
        else -> hexColor(Sula.swatches[index % Sula.swatches.size])
    }
}

/** Una rifa: sus boletos, el premio, la fecha del sorteo y si ganó. */
@Composable
private fun RaffleGame(game: CardGame) {
    val c = Sula.colors
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(game.name, color = c.ink, fontSize = 17.sp, fontWeight = FontWeight.Bold)
        game.prize?.takeIf { it.isNotBlank() }?.let {
            Text("Premio: $it", color = c.ink, fontSize = 15.sp)
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(Fmt.number(game.tickets), color = c.accent, fontSize = 32.sp, fontWeight = FontWeight.Black)
            Text(if (game.tickets == 1) "boleto" else "boletos", color = c.muted, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
        }
        game.drawOn?.takeIf { it.isNotBlank() }?.let {
            Text("Sorteo: ${Fmt.day(it)}", color = c.muted, fontSize = 15.sp)
        }
        when (game.winner) {
            true -> Notice("¡Ganaste la rifa! Pasa al negocio a reclamar tu premio.", success = true)
            false -> FinePrint("Ya se sorteó y esta vez no ganaste. ¡Suerte en la próxima!")
            null -> FinePrint("Cada visita te da un boleto: más boletos, más chances de ganar.")
        }
    }
}
