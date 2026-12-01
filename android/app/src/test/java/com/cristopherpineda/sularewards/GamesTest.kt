package com.cristopherpineda.sularewards

import com.cristopherpineda.sularewards.core.Api
import com.cristopherpineda.sularewards.core.CardGame
import com.cristopherpineda.sularewards.core.PendingPrize
import com.cristopherpineda.sularewards.core.SignedIn
import com.cristopherpineda.sularewards.core.SpinResult
import com.cristopherpineda.sularewards.core.Wheel
import kotlinx.serialization.decodeFromString
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Las respuestas de la demo, la ruleta y las rifas (contratos de la API) se leen bien, y la ruleta para donde debe. */
class GamesTest {
    @Test
    fun publicGames() {
        // GET /public/cards/:id/games. «losing» y «winner» pueden llegar como 0/1 (D1) o como true/false.
        val text = """
            [{"id":"g1","type":"ruleta","name":"Ruleta de la suerte","prize":null,"draw_on":null,
              "prizes":[{"id":"z1","label":"Café gratis","color":"#4f3fe0","losing":false},
                        {"id":"z2","label":"Sigue intentando","color":null,"losing":1},
                        {"id":"z3","label":"10% de descuento","losing":0}],
              "spins":2,"tickets":null,"winner":null},
             {"id":"g2","type":"rifa","name":"Rifa navideña","prize":"Canasta navideña","draw_on":"2026-12-24",
              "prizes":[],"spins":null,"tickets":5,"winner":true},
             {"id":"g3","type":"rifa","name":"Rifa de enero","prize":"Termo","draw_on":"2027-01-15","tickets":0,"winner":0}]
        """.trimIndent()
        val games = Api.json.decodeFromString<List<CardGame>>(text)
        assertEquals(3, games.size)

        val ruleta = games[0]
        assertTrue(ruleta.isRuleta)
        assertEquals(2, ruleta.spins)
        assertEquals(0, ruleta.tickets)
        assertNull(ruleta.winner)
        assertEquals(listOf("z1", "z2", "z3"), ruleta.prizes.map { it.id })
        assertFalse(ruleta.prizes[0].losing)
        assertTrue(ruleta.prizes[1].losing)
        assertNull(ruleta.prizes[1].color)
        assertFalse(ruleta.prizes[2].losing)

        val rifa = games[1]
        assertTrue(rifa.isRifa)
        assertEquals("Canasta navideña", rifa.prize)
        assertEquals("2026-12-24", rifa.drawOn)
        assertEquals(5, rifa.tickets)
        assertEquals(0, rifa.spins)
        assertEquals(true, rifa.winner)
        assertEquals(false, games[2].winner)
    }

    @Test
    fun spin() {
        val won = Api.json.decodeFromString<SpinResult>(
            """{"prize":{"id":"z1","label":"Café gratis","color":"#4f3fe0","losing":false},"index":0,"code":"K7M2Q9","spins":1}""",
        )
        assertEquals(0, won.index)
        assertEquals("K7M2Q9", won.code)
        assertEquals(1, won.spins)
        assertEquals("Café gratis", won.prize.label)

        val lost = Api.json.decodeFromString<SpinResult>(
            """{"prize":{"id":"z2","label":"Sigue intentando","color":"#9a98a8","losing":true},"index":1,"code":null,"spins":0}""",
        )
        assertNull(lost.code)
        assertTrue(lost.prize.losing)
        assertEquals(0, lost.spins)
    }

    @Test
    fun pendingPrizesAndDemoSession() {
        val prizes = Api.json.decodeFromString<List<PendingPrize>>(
            """[{"id":"pl1","game_name":"Ruleta de la suerte","label":"Café gratis","code":"K7M2Q9","created_at":"2026-12-01T15:00:00.000Z"}]""",
        )
        assertEquals("Ruleta de la suerte", prizes.single().gameName)
        assertEquals("K7M2Q9", prizes.single().code)
        assertEquals("2026-12-01T15:00:00.000Z", prizes.single().createdAt)

        // POST /demo/session tiene la misma forma que entrar con código.
        val session = Api.json.decodeFromString<SignedIn>(
            """{"token":"t0k3n","user":{"id":"u1","email":"demo@demo.invalid","full_name":"Demo ClinPays","phone":null}}""",
        )
        assertEquals("t0k3n", session.token)
        assertEquals("Demo ClinPays", session.user.fullName)
        assertEquals("demo@demo.invalid", session.user.email)
    }

    @Test
    fun wheelStopsOnTheChosenPrize() {
        for (count in 2..10) {
            for (index in 0 until count) {
                for (current in listOf(0f, 37.5f, 359.9f, -120f, 1234.5f)) {
                    for (offset in listOf(-0.5f, -0.2f, 0f, 0.3f, 0.5f)) {
                        val turn = Wheel.turnTo(index, count, current, turns = 6, offset = offset)
                        val where = "count=$count index=$index current=$current offset=$offset"
                        assertTrue(where, turn >= 6 * 360f && turn < 7 * 360f)
                        assertEquals(where, index, Wheel.indexAt(current + turn, count))
                    }
                }
            }
        }
        // Sin girar, arriba queda el primer premio; girada un gajo en el sentido del reloj, queda el último.
        assertEquals(0, Wheel.indexAt(0f, 4))
        assertEquals(3, Wheel.indexAt(90f, 4))
    }
}
