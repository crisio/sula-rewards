package com.cristopherpineda.sularewards.ui.business

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.QrCodeScanner
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.cristopherpineda.sularewards.core.BusinessStore
import com.cristopherpineda.sularewards.core.CardCode
import com.cristopherpineda.sularewards.core.Fmt
import com.cristopherpineda.sularewards.core.Nav
import com.cristopherpineda.sularewards.core.WalletApi
import com.cristopherpineda.sularewards.core.WalletLookup
import com.cristopherpineda.sularewards.core.userMessage
import com.cristopherpineda.sularewards.ui.EmptyState
import com.cristopherpineda.sularewards.ui.FieldLabel
import com.cristopherpineda.sularewards.ui.FinePrint
import com.cristopherpineda.sularewards.ui.Haptics
import com.cristopherpineda.sularewards.ui.LempirasInput
import com.cristopherpineda.sularewards.ui.Loading
import com.cristopherpineda.sularewards.ui.Notice
import com.cristopherpineda.sularewards.ui.Page
import com.cristopherpineda.sularewards.ui.Panel
import com.cristopherpineda.sularewards.ui.PrimaryButton
import com.cristopherpineda.sularewards.ui.RowDivider
import com.cristopherpineda.sularewards.ui.Scanner
import com.cristopherpineda.sularewards.ui.SecondaryButton
import com.cristopherpineda.sularewards.ui.Segmented
import com.cristopherpineda.sularewards.ui.Sula
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

// La caja de la billetera (api/src/billetera.ts): el cajero escanea «Mi QR» del cliente (CPW1.…, vale 30 s), ve quién
// es y su saldo aquí, y cobra con ese saldo o le recarga el efectivo que recibió.

/** Cifras tabulares: los montos no bailan al cambiar. */
private val Tabular = TextStyle(fontFeatureSettings = "tnum")

private const val CHARGE = 0
private const val TOPUP = 1

/** Lo que pasó después de cobrar o recargar. */
private data class RegisterResult(
    val title: String,
    val balanceCents: Int,
    val pointsEarned: Int,
    val loyalty: String?,
)

@Composable
fun WalletRegisterScreen(code: String) {
    val business = BusinessStore.current
    val context = LocalContext.current
    val view = LocalView.current
    val focus = LocalFocusManager.current
    val scope = rememberCoroutineScope()
    // El código cambia si el cajero escanea otro QR sin salir de esta pantalla.
    var currentCode by rememberSaveable { mutableStateOf(code) }
    var scans by remember { mutableIntStateOf(0) }
    var lookup by remember { mutableStateOf<WalletLookup?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var mode by rememberSaveable { mutableIntStateOf(CHARGE) }
    var amountText by rememberSaveable { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var actionError by remember { mutableStateOf<String?>(null) }
    var confirm by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<RegisterResult?>(null) }

    LaunchedEffect(currentCode, scans, business?.id) {
        val businessId = business?.id ?: return@LaunchedEffect
        try {
            lookup = WalletApi.lookup(businessId, currentCode)
            error = null
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            lookup = null
            error = e.userMessage
            Haptics.error(view)
        }
    }

    fun scanAgain() {
        scope.launch {
            actionError = null
            val payload = try {
                Scanner.scan(context)
            } catch (e: Scanner.Unavailable) {
                actionError = e.message
                null
            } ?: return@launch
            val next = CardCode.walletPayCode(payload)
            if (next == null) {
                actionError = "Ese QR no es «Mi QR» de un cliente. Pídele que lo abra en su app."
                Haptics.error(view)
                return@launch
            }
            currentCode = next
            scans++
            lookup = null
            error = null
            result = null
            confirm = false
        }
    }

    fun submit(cents: Int) {
        val businessId = business?.id ?: return
        val customer = lookup ?: return
        if (busy) return
        scope.launch {
            busy = true
            actionError = null
            try {
                result = if (mode == CHARGE) {
                    val r = WalletApi.charge(businessId, currentCode, cents)
                    RegisterResult(
                        title = "Cobraste ${Fmt.lempiras(r.chargedCents)} a ${r.customer?.name ?: customer.customer.name}",
                        balanceCents = r.balanceCents,
                        pointsEarned = r.pointsEarned,
                        loyalty = r.loyalty,
                    )
                } else {
                    val r = WalletApi.cashTopup(businessId, currentCode, cents)
                    RegisterResult(
                        title = "Recargaste ${Fmt.lempiras(r.loadedCents)} a ${r.customer?.name ?: customer.customer.name}",
                        balanceCents = r.balanceCents,
                        pointsEarned = r.pointsEarned,
                        loyalty = null,
                    )
                }
                amountText = ""
                focus.clearFocus()
                Haptics.success(view)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                actionError = e.userMessage
                Haptics.error(view)
            }
            busy = false
        }
    }

    val cents = Fmt.parseLempiras(amountText)

    Page(title = "Billetera", onBack = { Nav.pop() }, spacing = 16.dp) {
        val done = result
        val shown = lookup
        when {
            business == null -> EmptyState("Abre tu negocio primero", "La billetera se cobra desde la caja de tu negocio.")
            done != null -> {
                ResultPanel(done, perBusiness = shown?.perBusiness == true)
                PrimaryButton("Listo", onClick = { Nav.pop() })
                SecondaryButton("Escanear otro QR", onClick = ::scanAgain, icon = Icons.Filled.QrCodeScanner)
                actionError?.let { Notice(it) }
            }
            shown != null -> {
                CustomerPanel(shown)
                Panel(spacing = 14.dp) {
                    Segmented(
                        listOf("Cobrar con saldo", "Recargar efectivo"),
                        selected = mode,
                        onSelect = {
                            mode = it
                            actionError = null
                        },
                        enabled = !busy,
                    )
                    FieldLabel(if (mode == CHARGE) "Monto a cobrar" else "Efectivo que recibes")
                    LempirasInput(amountText, { amountText = it }, enabled = !busy, onDone = { if (cents != null) confirm = true })
                    FinePrint(
                        if (mode == CHARGE) {
                            "Se descuenta de su saldo" + (if (shown.perBusiness) " en este negocio" else "") + " y suma a tu programa de lealtad."
                        } else {
                            "De L 10.00 a L 5,000.00 por vez. Gana 1 punto por cada L 10."
                        },
                    )
                    actionError?.let { Notice(it) }
                    PrimaryButton(
                        buttonLabel(mode, cents),
                        onClick = { if (cents != null) confirm = true },
                        enabled = cents != null,
                        busy = busy,
                    )
                }
                FinePrint("El QR del cliente vale 30 segundos. Si vence, pídele que lo abra de nuevo y escanéalo otra vez.")
                SecondaryButton("Escanear otro QR", onClick = ::scanAgain, icon = Icons.Filled.QrCodeScanner)
            }
            error != null -> {
                EmptyState("No se pudo leer el QR", error, action = "Escanear de nuevo", onAction = ::scanAgain)
                actionError?.let { Notice(it) }
            }
            else -> Loading()
        }
    }

    val shown = lookup
    if (confirm && shown != null && cents != null) {
        val name = shown.customer.name
        AlertDialog(
            onDismissRequest = { confirm = false },
            title = { Text(if (mode == CHARGE) "¿Cobrar ${Fmt.lempiras(cents)}?" else "¿Recargar ${Fmt.lempiras(cents)} a $name?") },
            text = {
                Text(
                    if (mode == CHARGE) "Se descuenta del saldo de $name." else "Confirma que ya recibiste el efectivo.",
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    confirm = false
                    submit(cents)
                }) {
                    Text(
                        if (mode == CHARGE) "Cobrar ${Fmt.lempiras(cents)}" else "Recibí ${Fmt.lempiras(cents)} en efectivo",
                        fontWeight = FontWeight.Bold,
                    )
                }
            },
            dismissButton = { TextButton(onClick = { confirm = false }) { Text("Cancelar") } },
        )
    }
}

/** «Cobrar L 120.00 con saldo», «Recargar L 500.00» (sin monto, solo la acción). */
private fun buttonLabel(mode: Int, cents: Int?): String {
    if (cents == null) return if (mode == CHARGE) "Cobrar con saldo" else "Recargar efectivo"
    return if (mode == CHARGE) "Cobrar ${Fmt.lempiras(cents)} con saldo" else "Recargar ${Fmt.lempiras(cents)}"
}

/** El cliente: su nombre, su saldo aquí y su nivel. */
@Composable
private fun CustomerPanel(lookup: WalletLookup) {
    val c = Sula.colors
    Panel(spacing = 10.dp) {
        Text(lookup.customer.name, color = c.ink, fontSize = 22.sp, fontWeight = FontWeight.Bold)
        Row(verticalAlignment = Alignment.Bottom) {
            Column(Modifier.weight(1f)) {
                Text(if (lookup.perBusiness) "Saldo aquí" else "Saldo", color = c.muted, fontSize = 14.sp)
                Text(Fmt.lempiras(lookup.balanceCents), color = c.ink, fontSize = 28.sp, fontWeight = FontWeight.Bold, style = Tabular)
            }
            lookup.level?.let { level ->
                Column(horizontalAlignment = Alignment.End) {
                    Text("Nivel", color = c.muted, fontSize = 14.sp)
                    Text(level.name, color = c.accent, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                }
            }
        }
    }
}

/** El resultado: el saldo nuevo, los puntos y, al cobrar, la línea de lealtad («+1 sello (5 de 8)»). */
@Composable
private fun ResultPanel(result: RegisterResult, perBusiness: Boolean) {
    Panel(spacing = 12.dp) {
        Notice(result.title, success = true)
        Column {
            ResultLine(if (perBusiness) "Saldo nuevo aquí" else "Saldo nuevo", Fmt.lempiras(result.balanceCents))
            RowDivider()
            ResultLine("Puntos ganados", "+${Fmt.number(result.pointsEarned)}")
            result.loyalty?.takeIf { it.isNotBlank() }?.let {
                RowDivider()
                ResultLine("Lealtad", it)
            }
        }
    }
}

@Composable
private fun ResultLine(label: String, value: String) {
    val c = Sula.colors
    Row(
        Modifier.fillMaxWidth().padding(vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(label, color = c.muted, fontSize = 15.sp, modifier = Modifier.weight(1f))
        Text(value, color = c.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, style = Tabular)
    }
}
