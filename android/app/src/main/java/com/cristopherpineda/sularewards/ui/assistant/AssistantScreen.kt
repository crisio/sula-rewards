package com.cristopherpineda.sularewards.ui.assistant

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.outlined.DeleteSweep
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.cristopherpineda.sularewards.core.AssistantStore
import com.cristopherpineda.sularewards.core.Config
import com.cristopherpineda.sularewards.core.Nav
import com.cristopherpineda.sularewards.core.userMessage
import com.cristopherpineda.sularewards.ui.FinePrint
import com.cristopherpineda.sularewards.ui.Input
import com.cristopherpineda.sularewards.ui.Notice
import com.cristopherpineda.sularewards.ui.Page
import com.cristopherpineda.sularewards.ui.SecondaryButton
import com.cristopherpineda.sularewards.ui.Sula
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

private val SUGGESTIONS = listOf(
    "¿Cómo le fue a mi negocio este mes?",
    "¿Quiénes son los clientes que más vienen?",
    "¿Cuánto me falta para mi premio?",
    "Propón una promoción para los lunes",
)

/** El asistente de Claude: contesta con los datos de la persona (POST /assistant en la API). */
@Composable
fun AssistantScreen() {
    val scope = rememberCoroutineScope()
    val messages = AssistantStore.messages
    var text by rememberSaveable { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun send(question: String) {
        val q = question.trim()
        if (q.isEmpty() || busy) return
        scope.launch {
            busy = true
            error = null
            text = ""
            try {
                AssistantStore.ask(q)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = e.userMessage
                text = q
            }
            busy = false
        }
    }

    Page(
        title = "Asistente",
        onBack = { Nav.pop() },
        actions = {
            if (messages.isNotEmpty() && !busy) {
                IconButton(onClick = { AssistantStore.clear() }) { Icon(Icons.Outlined.DeleteSweep, contentDescription = "Empezar otra conversación") }
            }
        },
        spacing = 12.dp,
    ) {
        if (messages.isEmpty()) {
            FinePrint("Pregúntale por tus clientes, visitas, premios, tarjetas y promociones de ${Config.BRAND_NAME}. Contesta con tus datos, con Claude.")
            SUGGESTIONS.forEach { suggestion -> SecondaryButton(suggestion, onClick = { send(suggestion) }, enabled = !busy) }
        }
        messages.forEach { message -> Bubble(message.text, message.fromUser) }
        if (busy) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                CircularProgressIndicator(modifier = Modifier.size(20.dp), color = Sula.colors.muted, strokeWidth = 2.dp)
                FinePrint("Pensando…")
            }
        }
        error?.let { Notice(it) }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(Modifier.weight(1f)) {
                Input(value = text, onValueChange = { text = it }, placeholder = "Escribe tu pregunta", enabled = !busy, onDone = { send(text) })
            }
            FilledIconButton(
                onClick = { send(text) },
                enabled = !busy && text.isNotBlank(),
                colors = IconButtonDefaults.filledIconButtonColors(containerColor = Sula.colors.brand, contentColor = Sula.colors.onBrand),
            ) {
                Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "Enviar")
            }
        }
    }
}

@Composable
private fun Bubble(text: String, fromUser: Boolean) {
    val c = Sula.colors
    val shape = RoundedCornerShape(
        topStart = 18.dp,
        topEnd = 18.dp,
        bottomStart = if (fromUser) 18.dp else 6.dp,
        bottomEnd = if (fromUser) 6.dp else 18.dp,
    )
    Column(Modifier.fillMaxWidth(), horizontalAlignment = if (fromUser) Alignment.End else Alignment.Start) {
        Text(
            text,
            color = if (fromUser) c.onBrand else c.ink,
            fontSize = 16.sp,
            lineHeight = 22.sp,
            modifier = Modifier
                .widthIn(max = 320.dp)
                .background(if (fromUser) c.brand else c.surface, shape)
                .then(if (fromUser) Modifier else Modifier.border(1.dp, c.line, shape))
                .padding(horizontal = 16.dp, vertical = 12.dp),
        )
    }
}
