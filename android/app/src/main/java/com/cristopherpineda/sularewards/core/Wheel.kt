package com.cristopherpineda.sularewards.core

/**
 * Las cuentas de la ruleta: n premios en n gajos iguales, en el orden de la API, el primero empezando arriba y
 * siguiendo en el sentido del reloj. La flecha está fija arriba y la ruleta gira en el sentido del reloj.
 */
object Wheel {
    /** Los grados de cada gajo. */
    fun sweep(count: Int): Float = 360f / count.coerceAtLeast(1)

    /**
     * Cuántos grados más hay que girar desde [current] para que el gajo [index] quede bajo la flecha después de [turns]
     * vueltas completas. [offset] (de −0.5 a 0.5) mueve el final dentro del gajo para que no caiga siempre en el centro.
     */
    fun turnTo(index: Int, count: Int, current: Float, turns: Int = 5, offset: Float = 0f): Float {
        val sweep = sweep(count)
        val target = index * sweep + sweep / 2f + offset.coerceIn(-0.4f, 0.4f) * sweep
        return turns * 360f + positive(-target - current)
    }

    /** El gajo que queda bajo la flecha con la ruleta girada [rotation] grados. */
    fun indexAt(rotation: Float, count: Int): Int =
        (positive(-rotation) / sweep(count)).toInt().coerceIn(0, (count - 1).coerceAtLeast(0))

    private fun positive(degrees: Float): Float = ((degrees % 360f) + 360f) % 360f
}
