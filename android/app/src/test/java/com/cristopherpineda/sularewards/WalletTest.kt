package com.cristopherpineda.sularewards

import com.cristopherpineda.sularewards.core.Api
import com.cristopherpineda.sularewards.core.CardCode
import com.cristopherpineda.sularewards.core.Fmt
import com.cristopherpineda.sularewards.core.MyWallet
import com.cristopherpineda.sularewards.core.WalletCashTopupResult
import com.cristopherpineda.sularewards.core.WalletChargeResult
import com.cristopherpineda.sularewards.core.WalletLookup
import com.cristopherpineda.sularewards.core.WalletMovement
import com.cristopherpineda.sularewards.core.WalletPayCode
import kotlinx.serialization.decodeFromString
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** La billetera (api/src/billetera.ts): se lee igual con el saldo de toda la red (ClinPays) y por negocio (Sula). */
class WalletTest {
    @Test
    fun walletPerBusiness() {
        val text = """
            {"balance_cents":62000,"points":1240,"lifetime_points":1240,
             "level":{"name":"Bronce","min":0,"next":{"name":"Plata","min":2000},"progress":0.62},
             "phone":"+50499990000","scope":"negocio","topup":"caja","transfer":false,
             "balances":[{"business":{"id":"b1","name":"Café La Ceiba","slug":"cafe-la-ceiba","logo_url":null},"balance_cents":50000},
                         {"business":{"id":"b2","name":"Panadería","slug":"panaderia","logo_url":"https://x/logo.png"},"balance_cents":12000}]}
        """.trimIndent()
        val wallet = Api.json.decodeFromString<MyWallet>(text)
        assertTrue(wallet.perBusiness)
        assertFalse(wallet.demoTopup)
        assertFalse(wallet.transfer)
        assertEquals(2, wallet.balances.size)
        assertEquals("Café La Ceiba", wallet.balances.first().business.name)
        assertEquals(12000, wallet.balances.last().balanceCents)
        assertEquals("https://x/logo.png", wallet.balances.last().business.logoUrl)
        assertEquals(0.62, wallet.level.progress, 0.0001)
        assertEquals(760, wallet.pointsToNext)
    }

    @Test
    fun walletWithoutNewFields() {
        // La API de antes (solo la red de ClinPays): sin scope, topup, transfer ni balances.
        val text = """
            {"balance_cents":35000,"points":20000,"lifetime_points":20000,
             "level":{"name":"Platino","min":15000,"next":null,"progress":1},"phone":null}
        """.trimIndent()
        val wallet = Api.json.decodeFromString<MyWallet>(text)
        assertFalse(wallet.perBusiness)
        assertTrue(wallet.demoTopup)
        assertTrue(wallet.balances.isEmpty())
        assertNull(wallet.level.next)
        assertNull(wallet.pointsToNext)
        assertEquals(1.0, wallet.level.progress, 0.0)
    }

    @Test
    fun movementsAndPayCode() {
        val text = """
            [{"id":"m1","kind":"recarga","cents":50000,"points":50,"business":{"name":"Café","slug":"cafe"},
              "counterpart":null,"note":"Efectivo en caja","created_at":"2026-12-01T17:00:00.000Z"},
             {"id":"m2","kind":"envio","cents":-2000,"points":0,"business":null,"counterpart":"Luis Mejía","note":null,
              "created_at":"2026-12-02T17:00:00.000Z"}]
        """.trimIndent()
        val movements = Api.json.decodeFromString<List<WalletMovement>>(text)
        assertEquals("Recarga", movements[0].title)
        assertEquals("Café", movements[0].detail)
        assertEquals("Enviaste", movements[1].title)
        assertEquals("Luis Mejía", movements[1].detail)
        assertEquals("+L 500.00", Fmt.signedLempiras(movements[0].cents))
        assertEquals("−L 20.00", Fmt.signedLempiras(movements[1].cents))
        assertEquals("+50 puntos", Fmt.signedPoints(50))
        assertEquals("−1 punto", Fmt.signedPoints(-1))

        val code = Api.json.decodeFromString<WalletPayCode>("""{"code":"CPW1.u1.1700000000000.abc","expires_at":"2026-12-03T00:00:30.000Z"}""")
        assertEquals("CPW1.u1.1700000000000.abc", CardCode.walletPayCode(" ${code.code}\n"))
        assertNull(CardCode.walletPayCode("K7M2Q9XD3F8A"))
        assertNull(CardCode.walletPayCode("CPW1."))
    }

    @Test
    fun register() {
        val lookup = Api.json.decodeFromString<WalletLookup>(
            """{"customer":{"name":"Andrea Paz"},"balance_cents":12000,"level":{"name":"Bronce"},"scope":"negocio"}""",
        )
        assertEquals("Andrea Paz", lookup.customer.name)
        assertTrue(lookup.perBusiness)
        val oldLookup = Api.json.decodeFromString<WalletLookup>("""{"customer":{"name":"Ana"},"balance_cents":0,"level":{"name":"Oro"}}""")
        assertFalse(oldLookup.perBusiness)

        val charge = Api.json.decodeFromString<WalletChargeResult>(
            """{"charged_cents":8000,"balance_cents":4000,"points_earned":8,"customer":{"name":"Andrea Paz"},"card":null,"loyalty":"+1 sello (5 de 8)"}""",
        )
        assertEquals(4000, charge.balanceCents)
        assertEquals("+1 sello (5 de 8)", charge.loyalty)

        val topup = Api.json.decodeFromString<WalletCashTopupResult>(
            """{"loaded_cents":50000,"balance_cents":62000,"points_earned":50,"customer":{"name":"Andrea Paz"},"movement":{"id":"m1"}}""",
        )
        assertEquals(50000, topup.loadedCents)
        assertEquals(50, topup.pointsEarned)
    }
}
