package com.cristopherpineda.sularewards.ui.customer

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.QrCode2
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.cristopherpineda.sularewards.core.BalanceStore
import com.cristopherpineda.sularewards.core.Fmt
import com.cristopherpineda.sularewards.core.MyWallet
import com.cristopherpineda.sularewards.core.Nav
import com.cristopherpineda.sularewards.core.Screen
import com.cristopherpineda.sularewards.core.WalletApi
import com.cristopherpineda.sularewards.core.WalletMovement
import com.cristopherpineda.sularewards.core.WalletPayCode
import com.cristopherpineda.sularewards.core.WalletTopupResult
import com.cristopherpineda.sularewards.core.userMessage
import com.cristopherpineda.sularewards.ui.BusinessLogo
import com.cristopherpineda.sularewards.ui.EmptyState
import com.cristopherpineda.sularewards.ui.FinePrint
import com.cristopherpineda.sularewards.ui.Haptics
import com.cristopherpineda.sularewards.ui.Loading
import com.cristopherpineda.sularewards.ui.Notice
import com.cristopherpineda.sularewards.ui.Page
import com.cristopherpineda.sularewards.ui.Panel
import com.cristopherpineda.sularewards.ui.PrimaryButton
import com.cristopherpineda.sularewards.ui.ProgressBar
import com.cristopherpineda.sularewards.ui.QrCode
import com.cristopherpineda.sularewards.ui.RowDivider
import com.cristopherpineda.sularewards.ui.SecondaryButton
import com.cristopherpineda.sularewards.ui.SectionTitle
import com.cristopherpineda.sularewards.ui.Segmented
import com.cristopherpineda.sularewards.ui.Sula
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.time.Instant

// «Mi saldo»: la billetera del cliente (api/src/billetera.ts). Solo aparece si GET /me/wallet responde 200.

/** Cifras tabulares: los montos no bailan al cambiar. */
private val Tabular = TextStyle(fontFeatureSettings = "tnum")

/** La entrada a «Mi saldo» arriba de las tarjetas: saldo, puntos y nivel. */
@Composable
internal fun BalanceEntry(wallet: MyWallet) {
    val c = Sula.colors
    Panel(
        modifier = Modifier
            .clip(RoundedCornerShape(Sula.radius))
            .clickable { Nav.push(Screen.MyBalance) },
        spacing = 0.dp,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            Icon(Icons.Outlined.AccountBalanceWallet, contentDescription = null, tint = c.accent, modifier = Modifier.size(28.dp))
            Column(Modifier.weight(1f)) {
                Text("Mi saldo", color = c.muted, fontSize = 14.sp)
                Text(Fmt.lempiras(wallet.balanceCents), color = c.ink, fontSize = 24.sp, fontWeight = FontWeight.Bold, style = Tabular)
                Text("${Fmt.number(wallet.points)} puntos, nivel ${wallet.level.name}", color = c.muted, fontSize = 14.sp)
            }
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = c.muted)
        }
    }
}

/** «Mi saldo»: el saldo (y en cada negocio), Mi QR, recargar, el estado de cuenta y los puntos con su nivel. */
@Composable
fun MyBalanceScreen() {
    val scope = rememberCoroutineScope()
    val wallet = BalanceStore.wallet
    val error = BalanceStore.error
    var loaded by remember { mutableStateOf(wallet != null) }
    LaunchedEffect(Unit) {
        BalanceStore.refresh()
        loaded = true
    }

    Page(title = "Mi saldo", onBack = { Nav.pop() }, onRefresh = { BalanceStore.refresh() }, spacing = 16.dp) {
        when {
            wallet != null -> {
                BalancePanel(wallet)
                PrimaryButton("Mi QR", onClick = { Nav.push(Screen.PayQr) }, big = true, icon = Icons.Filled.QrCode2)
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Box(Modifier.weight(1f)) { SecondaryButton("Recargar", onClick = { Nav.push(Screen.TopUp) }) }
                    Box(Modifier.weight(1f)) { SecondaryButton("Estado de cuenta", onClick = { Nav.push(Screen.Statement) }) }
                }
                LevelPanel(wallet)
            }
            error != null -> EmptyState(
                "No se pudo abrir tu saldo",
                error,
                action = "Intentar de nuevo",
                onAction = { scope.launch { BalanceStore.refresh() } },
            )
            loaded -> EmptyState("Tu saldo no está disponible", "Esta app no tiene billetera por ahora.")
            else -> Loading()
        }
    }
}

/** El saldo total y, si el saldo es de cada negocio, la lista «Tu saldo en cada negocio». */
@Composable
private fun BalancePanel(wallet: MyWallet) {
    val c = Sula.colors
    Panel(spacing = 14.dp) {
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(if (wallet.perBusiness) "Tu saldo total" else "Tu saldo", color = c.muted, fontSize = 14.sp)
            Text(Fmt.lempiras(wallet.balanceCents), color = c.ink, fontSize = 36.sp, fontWeight = FontWeight.Black, style = Tabular)
        }
        if (wallet.perBusiness) {
            if (wallet.balances.isEmpty()) {
                FinePrint("Paga en efectivo en caja y muestra tu QR: te cargan el saldo en ese negocio.")
            } else {
                Text("Tu saldo en cada negocio", color = c.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                Column {
                    wallet.balances.forEachIndexed { index, row ->
                        Row(
                            Modifier.fillMaxWidth().padding(vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            BusinessLogo(row.business.logoUrl, row.business.name, size = 36.dp)
                            Text(row.business.name, color = c.ink, fontSize = 16.sp, modifier = Modifier.weight(1f))
                            Text(Fmt.lempiras(row.balanceCents), color = c.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, style = Tabular)
                        }
                        if (index < wallet.balances.lastIndex) RowDivider(startPadding = 48.dp)
                    }
                }
            }
        }
    }
}

/** Los puntos, el nivel con su barra y lo que falta para el siguiente. */
@Composable
private fun LevelPanel(wallet: MyWallet) {
    val c = Sula.colors
    Panel(spacing = 10.dp) {
        Row(verticalAlignment = Alignment.Bottom) {
            Column(Modifier.weight(1f)) {
                Text("Tus puntos", color = c.muted, fontSize = 14.sp)
                Text(Fmt.number(wallet.points), color = c.ink, fontSize = 28.sp, fontWeight = FontWeight.Bold, style = Tabular)
            }
            Column(horizontalAlignment = Alignment.End) {
                Text("Nivel", color = c.muted, fontSize = 14.sp)
                Text(wallet.level.name, color = c.accent, fontSize = 20.sp, fontWeight = FontWeight.Bold)
            }
        }
        ProgressBar(wallet.level.progress.toFloat(), c.accent)
        val next = wallet.level.next
        val missing = wallet.pointsToNext
        Text(
            if (next != null && missing != null) "Te faltan ${Fmt.number(missing)} puntos para ${next.name}" else "Llegaste al nivel más alto",
            color = c.ink,
            fontSize = 15.sp,
            fontWeight = FontWeight.Medium,
        )
        FinePrint("Ganas 1 punto por cada L 10 que recargas o pagas con tu saldo.")
    }
}

/** Mi QR: el código de pago (CPW1.…) que vale 30 s; se renueva solo con su cuenta regresiva. */
@Composable
fun PayQrScreen() {
    val view = LocalView.current
    var payCode by remember { mutableStateOf<WalletPayCode?>(null) }
    var secondsLeft by remember { mutableIntStateOf(0) }
    var error by remember { mutableStateOf<String?>(null) }
    var attempt by remember { mutableIntStateOf(0) }

    // Que la pantalla no se apague mientras el cajero lo escanea.
    DisposableEffect(view) {
        view.keepScreenOn = true
        onDispose { view.keepScreenOn = false }
    }

    LaunchedEffect(attempt) {
        error = null
        while (true) {
            val fresh = try {
                WalletApi.payCode()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                payCode = null
                error = e.userMessage
                break
            }
            // Se renueva cuando vence según la API; si el reloj del teléfono no cuadra, a los 30 s.
            val now = System.currentTimeMillis()
            val ttl = fresh.expiresAt
                ?.let { runCatching { Instant.parse(it).toEpochMilli() - now }.getOrNull() }
                ?.takeIf { it in 5_000L..60_000L }
                ?: 30_000L
            payCode = fresh
            val deadline = now + ttl
            while (true) {
                val left = deadline - System.currentTimeMillis()
                if (left <= 0) break
                secondsLeft = ((left + 999) / 1000).toInt()
                delay(250)
            }
        }
    }

    Page(title = "Mi QR", onBack = { Nav.pop() }, spacing = 16.dp) {
        val shown = payCode
        when {
            shown != null -> PayQrPanel(shown.code, secondsLeft)
            error != null -> EmptyState("No se pudo mostrar tu QR", error, action = "Intentar de nuevo", onAction = { attempt++ })
            else -> Loading()
        }
        FinePrint(
            "Muéstralo en caja para pagar con tu saldo, recargar en efectivo y sumar tus premios.",
            modifier = Modifier.fillMaxWidth(),
            textAlign = TextAlign.Center,
        )
        BalanceStore.wallet?.let { wallet ->
            Text(
                "Tu saldo: ${Fmt.lempiras(wallet.balanceCents)}",
                color = Sula.colors.ink,
                fontSize = 17.sp,
                fontWeight = FontWeight.SemiBold,
                textAlign = TextAlign.Center,
                style = Tabular,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

/** El QR en un cuadro blanco (también en modo oscuro, para que la cámara de caja lo lea bien). */
@Composable
private fun PayQrPanel(code: String, secondsLeft: Int) {
    val qr = remember(code) { QrCode.bitmap(code).asImageBitmap() }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(Color.White, RoundedCornerShape(Sula.radius))
            .padding(20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Image(
            bitmap = qr,
            contentDescription = "Tu QR para pagar en caja",
            filterQuality = FilterQuality.None,
            contentScale = ContentScale.Fit,
            modifier = Modifier.widthIn(max = 260.dp).fillMaxWidth().aspectRatio(1f),
        )
        Text(
            "Se renueva en $secondsLeft s",
            color = Color(0xFF6B6880),
            fontSize = 14.sp,
            fontWeight = FontWeight.Medium,
            style = Tabular,
        )
    }
}

/** Estado de cuenta: los movimientos en lempiras o en puntos (los últimos 50). */
@Composable
fun StatementScreen() {
    var tab by rememberSaveable { mutableIntStateOf(0) }
    val type = if (tab == 0) "lempiras" else "puntos"
    var movements by remember(type) { mutableStateOf<List<WalletMovement>?>(null) }
    var error by remember(type) { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }

    suspend fun load() {
        try {
            movements = WalletApi.movements(type)
            error = null
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            error = e.userMessage
        }
    }
    LaunchedEffect(type, reload) { load() }

    Page(title = "Estado de cuenta", onBack = { Nav.pop() }, onRefresh = { load() }, spacing = 16.dp) {
        Segmented(listOf("Lempiras", "Puntos"), selected = tab, onSelect = { tab = it })
        val list = movements
        val points = tab == 1
        when {
            list == null && error != null -> EmptyState(
                "No se pudo cargar tu estado de cuenta",
                error,
                action = "Intentar de nuevo",
                onAction = { reload++ },
            )
            list == null -> Loading()
            list.isEmpty() -> EmptyState(
                "Todavía no tienes movimientos",
                if (points) "Aquí verás los puntos que ganas al recargar y al pagar con tu saldo." else "Aquí verás tus recargas y tus pagos con saldo.",
            )
            else -> Panel(spacing = 0.dp, padding = 14.dp) {
                list.forEachIndexed { index, movement ->
                    MovementRow(movement, points)
                    if (index < list.lastIndex) RowDivider()
                }
            }
        }
    }
}

@Composable
private fun MovementRow(movement: WalletMovement, points: Boolean) {
    val c = Sula.colors
    val value = if (points) movement.points else movement.cents
    Row(
        Modifier.fillMaxWidth().padding(vertical = 12.dp),
        verticalAlignment = Alignment.Top,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(movement.title, color = c.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
            movement.detail?.takeIf { it.isNotBlank() }?.let { Text(it, color = c.muted, fontSize = 14.sp) }
            Text(Fmt.dateTime(movement.createdAt), color = c.muted, fontSize = 13.sp)
        }
        Text(
            if (points) Fmt.signedPoints(value) else Fmt.signedLempiras(value),
            color = if (value > 0) c.success else c.ink,
            fontSize = 16.sp,
            fontWeight = FontWeight.Bold,
            style = Tabular,
        )
    }
}

/** Los montos de la recarga de prueba. */
private val DemoAmounts = listOf(20_000, 50_000, 100_000, 200_000)

/** Recargar: cómo se recarga en caja y, solo si la marca lo tiene (topup = «demo»), el pago de prueba. */
@Composable
fun TopUpScreen() {
    val view = LocalView.current
    val scope = rememberCoroutineScope()
    val wallet = BalanceStore.wallet
    val demo = wallet?.demoTopup == true
    var amount by rememberSaveable { mutableIntStateOf(DemoAmounts[1]) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var done by remember { mutableStateOf<WalletTopupResult?>(null) }
    LaunchedEffect(Unit) { if (BalanceStore.wallet == null) BalanceStore.refresh() }

    fun topUp() {
        if (busy) return
        scope.launch {
            busy = true
            error = null
            done = null
            try {
                done = WalletApi.demoTopup(amount)
                Haptics.success(view)
                BalanceStore.refresh()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = e.userMessage
                Haptics.error(view)
            }
            busy = false
        }
    }

    Page(title = "Recargar", onBack = { Nav.pop() }, spacing = 16.dp) {
        Panel(spacing = 14.dp) {
            SectionTitle("Recarga en caja")
            Step(1, "Paga en efectivo", "En la caja del negocio, el monto que quieras cargar.")
            Step(2, "Muestra tu QR", "Quien te atiende lo escanea y te carga el saldo al momento.")
            Step(
                3,
                "Listo",
                if (wallet?.perBusiness == true) "El saldo es de ese negocio: lo usas ahí mismo." else "Ya puedes pagar con tu saldo y sumar puntos.",
            )
            if (demo) {
                SecondaryButton("Mostrar mi QR", onClick = { Nav.replace(Screen.PayQr) }, icon = Icons.Filled.QrCode2)
            } else {
                PrimaryButton("Mostrar mi QR", onClick = { Nav.replace(Screen.PayQr) }, icon = Icons.Filled.QrCode2)
            }
        }

        if (demo) {
            Panel(spacing = 14.dp) {
                SectionTitle("Recarga de prueba")
                FinePrint("Es una demo: no se cobra nada y no se piden datos de tarjeta.")
                Segmented(
                    options = DemoAmounts.map { "L ${Fmt.number(it / 100)}" },
                    selected = DemoAmounts.indexOf(amount),
                    onSelect = { amount = DemoAmounts[it] },
                    enabled = !busy,
                )
                done?.let {
                    Notice(
                        "Recarga lista. Tu saldo es ${Fmt.lempiras(it.balanceCents)} y ganaste ${Fmt.number(it.pointsEarned)} puntos.",
                        success = true,
                    )
                }
                error?.let { Notice(it) }
                PrimaryButton("Recargar ${Fmt.lempiras(amount)} de prueba", onClick = ::topUp, busy = busy)
            }
        }
    }
}

/** Un paso numerado de «Recarga en caja». */
@Composable
private fun Step(number: Int, title: String, detail: String) {
    val c = Sula.colors
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.Top) {
        Box(
            Modifier.size(28.dp).background(c.sunken, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Text("$number", color = c.ink, fontSize = 14.sp, fontWeight = FontWeight.Bold)
        }
        Column(Modifier.weight(1f)) {
            Text(title, color = c.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
            Text(detail, color = c.muted, fontSize = 14.sp)
        }
    }
}
