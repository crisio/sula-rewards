package com.cristopherpineda.sularewards.ui

// Generado de api/src/cardDesign.ts (los íconos de los sellos): no lo edites a mano. Cada ícono es una lista de
// trazos y cada trazo, pares x, y en una caja de 24 (trazo de 2 de grueso).

internal class StampIcon(val label: String, val paths: List<FloatArray>)

internal val STAMP_ICONS: Map<String, StampIcon> = linkedMapOf(
    "check" to StampIcon(
        "Palomita",
        listOf(
            floatArrayOf(5.0f, 12.5f, 9.5f, 17.0f, 19.0f, 7.5f),
        ),
    ),
    "cafe" to StampIcon(
        "Café",
        listOf(
            floatArrayOf(4.0f, 8.0f, 16.0f, 8.0f, 16.0f, 13.0f, 16.0f, 13.0f, 15.96f, 13.65f, 15.83f, 14.29f, 15.62f, 14.91f, 15.33f, 15.5f, 14.97f, 16.04f, 14.54f, 16.54f, 14.04f, 16.97f, 13.5f, 17.33f, 12.91f, 17.62f, 12.29f, 17.83f, 11.65f, 17.96f, 11.0f, 18.0f, 9.0f, 18.0f, 9.0f, 18.0f, 8.35f, 17.96f, 7.71f, 17.83f, 7.09f, 17.62f, 6.5f, 17.33f, 5.96f, 16.97f, 5.46f, 16.54f, 5.03f, 16.04f, 4.67f, 15.5f, 4.38f, 14.91f, 4.17f, 14.29f, 4.04f, 13.65f, 4.0f, 13.0f, 4.0f, 8.0f),
            floatArrayOf(16.0f, 10.0f, 17.5f, 10.0f, 17.5f, 10.0f, 18.15f, 10.09f, 18.75f, 10.33f, 19.27f, 10.73f, 19.67f, 11.25f, 19.91f, 11.85f, 20.0f, 12.5f, 19.91f, 13.15f, 19.67f, 13.75f, 19.27f, 14.27f, 18.75f, 14.67f, 18.15f, 14.91f, 17.5f, 15.0f, 16.0f, 15.0f),
            floatArrayOf(7.0f, 3.0f, 7.0f, 5.0f),
            floatArrayOf(11.0f, 3.0f, 11.0f, 5.0f),
            floatArrayOf(3.0f, 21.0f, 19.0f, 21.0f),
        ),
    ),
    "helado" to StampIcon(
        "Helado",
        listOf(
            floatArrayOf(7.4f, 10.5f, 7.65f, 10.53f, 7.28f, 9.39f, 7.21f, 8.19f, 7.44f, 7.01f, 7.95f, 5.92f, 8.72f, 5.0f, 9.69f, 4.29f, 10.81f, 3.85f, 12.0f, 3.7f, 13.19f, 3.85f, 14.31f, 4.29f, 15.28f, 5.0f, 16.05f, 5.92f, 16.56f, 7.01f, 16.79f, 8.19f, 16.72f, 9.39f, 16.35f, 10.53f),
            floatArrayOf(7.0f, 10.5f, 17.0f, 10.5f),
            floatArrayOf(7.6f, 10.5f, 12.0f, 21.5f, 16.4f, 10.5f),
            floatArrayOf(9.4f, 14.5f, 14.6f, 14.5f),
        ),
    ),
    "pizza" to StampIcon(
        "Pizza",
        listOf(
            floatArrayOf(3.5f, 6.5f, 20.5f, 6.5f, 12.0f, 21.5f, 3.5f, 6.5f),
            floatArrayOf(3.05f, 4.74f, 5.11f, 3.56f, 7.32f, 2.7f, 9.64f, 2.18f, 12.0f, 2.0f, 14.36f, 2.18f, 16.68f, 2.7f, 18.89f, 3.56f, 20.95f, 4.74f),
            floatArrayOf(10.9f, 10.0f, 10.63f, 10.82f, 9.93f, 11.33f, 9.07f, 11.33f, 8.37f, 10.82f, 8.1f, 10.0f, 8.37f, 9.18f, 9.07f, 8.67f, 9.93f, 8.67f, 10.63f, 9.18f, 10.9f, 10.0f),
            floatArrayOf(15.9f, 9.6f, 15.63f, 10.42f, 14.93f, 10.93f, 14.07f, 10.93f, 13.37f, 10.42f, 13.1f, 9.6f, 13.37f, 8.78f, 14.07f, 8.27f, 14.93f, 8.27f, 15.63f, 8.78f, 15.9f, 9.6f),
            floatArrayOf(13.4f, 14.6f, 13.13f, 15.42f, 12.43f, 15.93f, 11.57f, 15.93f, 10.87f, 15.42f, 10.6f, 14.6f, 10.87f, 13.78f, 11.57f, 13.27f, 12.43f, 13.27f, 13.13f, 13.78f, 13.4f, 14.6f),
        ),
    ),
    "hamburguesa" to StampIcon(
        "Hamburguesa",
        listOf(
            floatArrayOf(4.0f, 11.0f, 4.0f, 11.0f, 4.15f, 9.44f, 4.61f, 7.94f, 5.35f, 6.56f, 6.34f, 5.34f, 7.56f, 4.35f, 8.94f, 3.61f, 10.44f, 3.15f, 12.0f, 3.0f, 13.56f, 3.15f, 15.06f, 3.61f, 16.44f, 4.35f, 17.66f, 5.34f, 18.65f, 6.56f, 19.39f, 7.94f, 19.85f, 9.44f, 20.0f, 11.0f, 4.0f, 11.0f),
            floatArrayOf(3.5f, 14.5f, 20.5f, 14.5f),
            floatArrayOf(4.5f, 17.5f, 19.5f, 17.5f, 18.5f, 20.5f, 5.5f, 20.5f, 4.5f, 17.5f),
            floatArrayOf(9.0f, 7.0f, 9.8f, 7.6f),
            floatArrayOf(14.0f, 7.0f, 14.8f, 7.6f),
        ),
    ),
    "taco" to StampIcon(
        "Baleada / taco",
        listOf(
            floatArrayOf(3.5f, 16.0f, 3.5f, 16.0f, 3.66f, 14.34f, 4.15f, 12.75f, 4.93f, 11.28f, 5.99f, 9.99f, 7.28f, 8.93f, 8.75f, 8.15f, 10.34f, 7.66f, 12.0f, 7.5f, 13.66f, 7.66f, 15.25f, 8.15f, 16.72f, 8.93f, 18.01f, 9.99f, 19.07f, 11.28f, 19.85f, 12.75f, 20.34f, 14.34f, 20.5f, 16.0f, 3.5f, 16.0f),
            floatArrayOf(6.83f, 14.12f, 7.44f, 12.92f, 8.32f, 11.91f, 9.42f, 11.14f, 10.67f, 10.66f, 12.0f, 10.5f, 13.33f, 10.66f, 14.58f, 11.14f, 15.68f, 11.91f, 16.56f, 12.92f, 17.17f, 14.12f),
            floatArrayOf(3.5f, 16.0f, 20.5f, 16.0f),
        ),
    ),
    "pan" to StampIcon(
        "Pan",
        listOf(
            floatArrayOf(5.0f, 20.0f, 5.0f, 12.0f, 5.0f, 12.0f, 5.18f, 10.44f, 5.69f, 8.96f, 6.53f, 7.64f, 7.64f, 6.53f, 8.96f, 5.69f, 10.44f, 5.18f, 12.0f, 5.0f, 13.56f, 5.18f, 15.04f, 5.69f, 16.36f, 6.53f, 17.47f, 7.64f, 18.31f, 8.96f, 18.82f, 10.44f, 19.0f, 12.0f, 19.0f, 20.0f, 5.0f, 20.0f),
            floatArrayOf(9.0f, 8.5f, 10.0f, 11.5f),
            floatArrayOf(12.0f, 7.5f, 13.0f, 10.5f),
            floatArrayOf(15.0f, 8.5f, 16.0f, 11.5f),
        ),
    ),
    "bebida" to StampIcon(
        "Bebida",
        listOf(
            floatArrayOf(6.0f, 8.0f, 18.0f, 8.0f, 16.5f, 21.0f, 7.5f, 21.0f, 6.0f, 8.0f),
            floatArrayOf(5.0f, 8.0f, 19.0f, 8.0f),
            floatArrayOf(12.0f, 8.0f, 14.0f, 3.0f, 17.5f, 3.0f),
            floatArrayOf(6.8f, 13.0f, 17.2f, 13.0f),
        ),
    ),
    "cerveza" to StampIcon(
        "Cerveza",
        listOf(
            floatArrayOf(5.0f, 7.0f, 15.0f, 7.0f, 15.0f, 20.0f, 5.0f, 20.0f, 5.0f, 7.0f),
            floatArrayOf(15.0f, 10.0f, 18.5f, 10.0f, 18.5f, 16.5f, 15.0f, 16.5f),
            floatArrayOf(8.5f, 10.5f, 8.5f, 16.5f),
            floatArrayOf(11.5f, 10.5f, 11.5f, 16.5f),
            floatArrayOf(4.5f, 7.0f, 5.0f, 6.0f, 5.15f, 5.14f, 5.58f, 4.39f, 6.25f, 3.83f, 7.07f, 3.54f, 7.93f, 3.54f, 8.75f, 3.83f, 9.4f, 4.0f, 10.07f, 3.2f, 10.97f, 2.68f, 12.0f, 2.5f, 13.03f, 2.68f, 13.93f, 3.2f, 14.6f, 4.0f, 15.5f, 7.0f),
        ),
    ),
    "tijeras" to StampIcon(
        "Tijeras",
        listOf(
            floatArrayOf(10.0f, 17.5f, 9.9f, 18.28f, 9.6f, 19.0f, 9.12f, 19.62f, 8.5f, 20.1f, 7.78f, 20.4f, 7.0f, 20.5f, 6.22f, 20.4f, 5.5f, 20.1f, 4.88f, 19.62f, 4.4f, 19.0f, 4.1f, 18.28f, 4.0f, 17.5f, 4.1f, 16.72f, 4.4f, 16.0f, 4.88f, 15.38f, 5.5f, 14.9f, 6.22f, 14.6f, 7.0f, 14.5f, 7.78f, 14.6f, 8.5f, 14.9f, 9.12f, 15.38f, 9.6f, 16.0f, 9.9f, 16.72f, 10.0f, 17.5f),
            floatArrayOf(20.0f, 17.5f, 19.9f, 18.28f, 19.6f, 19.0f, 19.12f, 19.62f, 18.5f, 20.1f, 17.78f, 20.4f, 17.0f, 20.5f, 16.22f, 20.4f, 15.5f, 20.1f, 14.88f, 19.62f, 14.4f, 19.0f, 14.1f, 18.28f, 14.0f, 17.5f, 14.1f, 16.72f, 14.4f, 16.0f, 14.88f, 15.38f, 15.5f, 14.9f, 16.22f, 14.6f, 17.0f, 14.5f, 17.78f, 14.6f, 18.5f, 14.9f, 19.12f, 15.38f, 19.6f, 16.0f, 19.9f, 16.72f, 20.0f, 17.5f),
            floatArrayOf(9.2f, 15.4f, 19.0f, 4.0f),
            floatArrayOf(14.8f, 15.4f, 5.0f, 4.0f),
        ),
    ),
    "estrella" to StampIcon(
        "Estrella",
        listOf(
            floatArrayOf(12.0f, 3.0f, 14.7f, 8.6f, 20.8f, 9.5f, 16.4f, 13.8f, 17.4f, 19.9f, 12.0f, 17.0f, 6.6f, 19.9f, 7.6f, 13.8f, 3.2f, 9.5f, 9.3f, 8.6f, 12.0f, 3.0f),
        ),
    ),
    "corazon" to StampIcon(
        "Corazón",
        listOf(
            floatArrayOf(12.0f, 20.5f, 5.2f, 13.4f, 5.26f, 12.24f, 4.47f, 11.15f, 4.05f, 9.87f, 4.05f, 8.53f, 4.47f, 7.25f, 5.26f, 6.16f, 6.35f, 5.37f, 7.63f, 4.95f, 8.97f, 4.95f, 10.25f, 5.37f, 11.34f, 6.16f, 12.0f, 7.4f, 12.66f, 6.16f, 13.75f, 5.37f, 15.03f, 4.95f, 16.37f, 4.95f, 17.65f, 5.37f, 18.74f, 6.16f, 19.53f, 7.25f, 19.95f, 8.53f, 19.95f, 9.87f, 19.53f, 11.15f, 18.74f, 12.24f, 12.0f, 20.5f),
        ),
    ),
    "huella" to StampIcon(
        "Mascotas",
        listOf(
            floatArrayOf(15.8f, 16.0f, 15.67f, 16.98f, 15.29f, 17.9f, 14.69f, 18.69f, 13.9f, 19.29f, 12.98f, 19.67f, 12.0f, 19.8f, 11.02f, 19.67f, 10.1f, 19.29f, 9.31f, 18.69f, 8.71f, 17.9f, 8.33f, 16.98f, 8.2f, 16.0f, 8.33f, 15.02f, 8.71f, 14.1f, 9.31f, 13.31f, 10.1f, 12.71f, 11.02f, 12.33f, 12.0f, 12.2f, 12.98f, 12.33f, 13.9f, 12.71f, 14.69f, 13.31f, 15.29f, 14.1f, 15.67f, 15.02f, 15.8f, 16.0f),
            floatArrayOf(7.8f, 10.5f, 7.56f, 11.4f, 6.9f, 12.06f, 6.0f, 12.3f, 5.1f, 12.06f, 4.44f, 11.4f, 4.2f, 10.5f, 4.44f, 9.6f, 5.1f, 8.94f, 6.0f, 8.7f, 6.9f, 8.94f, 7.56f, 9.6f, 7.8f, 10.5f),
            floatArrayOf(11.4f, 6.4f, 11.16f, 7.3f, 10.5f, 7.96f, 9.6f, 8.2f, 8.7f, 7.96f, 8.04f, 7.3f, 7.8f, 6.4f, 8.04f, 5.5f, 8.7f, 4.84f, 9.6f, 4.6f, 10.5f, 4.84f, 11.16f, 5.5f, 11.4f, 6.4f),
            floatArrayOf(16.2f, 6.4f, 15.96f, 7.3f, 15.3f, 7.96f, 14.4f, 8.2f, 13.5f, 7.96f, 12.84f, 7.3f, 12.6f, 6.4f, 12.84f, 5.5f, 13.5f, 4.84f, 14.4f, 4.6f, 15.3f, 4.84f, 15.96f, 5.5f, 16.2f, 6.4f),
            floatArrayOf(19.8f, 10.5f, 19.56f, 11.4f, 18.9f, 12.06f, 18.0f, 12.3f, 17.1f, 12.06f, 16.44f, 11.4f, 16.2f, 10.5f, 16.44f, 9.6f, 17.1f, 8.94f, 18.0f, 8.7f, 18.9f, 8.94f, 19.56f, 9.6f, 19.8f, 10.5f),
        ),
    ),
    "pesa" to StampIcon(
        "Gimnasio",
        listOf(
            floatArrayOf(7.0f, 12.0f, 17.0f, 12.0f),
            floatArrayOf(4.0f, 9.0f, 4.0f, 15.0f),
            floatArrayOf(7.0f, 6.5f, 7.0f, 17.5f),
            floatArrayOf(17.0f, 6.5f, 17.0f, 17.5f),
            floatArrayOf(20.0f, 9.0f, 20.0f, 15.0f),
        ),
    ),
    "pastilla" to StampIcon(
        "Farmacia",
        listOf(
            floatArrayOf(8.0f, 8.0f, 16.0f, 8.0f, 16.0f, 8.0f, 17.24f, 8.2f, 18.35f, 8.76f, 19.24f, 9.65f, 19.8f, 10.76f, 20.0f, 12.0f, 19.8f, 13.24f, 19.24f, 14.35f, 18.35f, 15.24f, 17.24f, 15.8f, 16.0f, 16.0f, 8.0f, 16.0f, 8.0f, 16.0f, 6.76f, 15.8f, 5.65f, 15.24f, 4.76f, 14.35f, 4.2f, 13.24f, 4.0f, 12.0f, 4.2f, 10.76f, 4.76f, 9.65f, 5.65f, 8.76f, 6.76f, 8.2f, 8.0f, 8.0f),
            floatArrayOf(12.0f, 8.0f, 12.0f, 16.0f),
        ),
    ),
    "bolsa" to StampIcon(
        "Compras",
        listOf(
            floatArrayOf(5.0f, 8.0f, 19.0f, 8.0f, 18.0f, 21.0f, 6.0f, 21.0f, 5.0f, 8.0f),
            floatArrayOf(8.5f, 8.0f, 8.67f, 6.92f, 9.17f, 5.94f, 9.94f, 5.17f, 10.92f, 4.67f, 12.0f, 4.5f, 13.08f, 4.67f, 14.06f, 5.17f, 14.83f, 5.94f, 15.33f, 6.92f, 15.5f, 8.0f),
        ),
    ),
    "gota" to StampIcon(
        "Lavandería",
        listOf(
            floatArrayOf(12.0f, 3.0f, 16.8f, 11.7f, 16.76f, 11.75f, 17.31f, 13.08f, 17.5f, 14.5f, 17.31f, 15.92f, 16.76f, 17.25f, 15.89f, 18.39f, 14.75f, 19.26f, 13.42f, 19.81f, 12.0f, 20.0f, 10.58f, 19.81f, 9.25f, 19.26f, 8.11f, 18.39f, 7.24f, 17.25f, 6.69f, 15.92f, 6.5f, 14.5f, 6.69f, 13.08f, 7.24f, 11.75f, 12.0f, 3.0f),
        ),
    ),
    "corona" to StampIcon(
        "Corona",
        listOf(
            floatArrayOf(4.0f, 18.0f, 4.0f, 8.0f, 8.5f, 12.0f, 12.0f, 6.0f, 15.5f, 12.0f, 20.0f, 8.0f, 20.0f, 18.0f, 4.0f, 18.0f),
            floatArrayOf(4.0f, 21.0f, 20.0f, 21.0f),
        ),
    ),
    "regalo" to StampIcon(
        "Regalo",
        listOf(
            floatArrayOf(5.0f, 8.0f, 19.0f, 8.0f, 19.0f, 8.0f, 19.77f, 8.15f, 20.41f, 8.59f, 20.85f, 9.23f, 21.0f, 10.0f, 21.0f, 19.0f, 21.0f, 19.0f, 20.85f, 19.77f, 20.41f, 20.41f, 19.77f, 20.85f, 19.0f, 21.0f, 5.0f, 21.0f, 5.0f, 21.0f, 4.23f, 20.85f, 3.59f, 20.41f, 3.15f, 19.77f, 3.0f, 19.0f, 3.0f, 10.0f, 3.0f, 10.0f, 3.15f, 9.23f, 3.59f, 8.59f, 4.23f, 8.15f, 5.0f, 8.0f),
            floatArrayOf(12.0f, 8.0f, 12.0f, 21.0f),
            floatArrayOf(3.0f, 12.0f, 21.0f, 12.0f),
            floatArrayOf(12.0f, 8.0f, 10.6f, 6.0f, 8.5f, 5.3f, 6.6f, 5.8f, 6.0f, 7.0f, 6.8f, 7.8f, 9.0f, 8.0f, 12.0f, 8.0f),
            floatArrayOf(12.0f, 8.0f, 13.4f, 6.0f, 15.5f, 5.3f, 17.4f, 5.8f, 18.0f, 7.0f, 17.2f, 7.8f, 15.0f, 8.0f, 12.0f, 8.0f),
        ),
    ),
)
