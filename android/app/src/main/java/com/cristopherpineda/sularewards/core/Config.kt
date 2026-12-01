package com.cristopherpineda.sularewards.core

import com.cristopherpineda.sularewards.BuildConfig

object Config {
    /** La marca de esta app (sabor de Gradle): «Sula Rewards», «ClinPays Rewards». */
    const val BRAND_ID = BuildConfig.BRAND_ID
    const val BRAND_NAME = BuildConfig.BRAND_NAME
    const val BRAND_FOOTER = BuildConfig.BRAND_FOOTER

    /** La API de la marca (Cloudflare Worker), la misma que usan su web y la app de iPhone. */
    const val API_URL = BuildConfig.API_URL

    /** La web de la marca: la tarjeta del cliente, la página para unirse, el panel y las páginas legales. */
    const val WEB_URL = BuildConfig.WEB_URL
    const val PANEL_URL = WEB_URL + "panel"
    const val PRIVACY_URL = WEB_URL + "privacidad.html"
    const val SUPPORT_URL = WEB_URL + "soporte.html"

    /** Lo que abre el cliente para ver su tarjeta y guardarla en el Wallet. */
    fun cardUrl(id: String) = WEB_URL + "tarjeta/" + id

    /** El QR del mostrador: el cliente se une y saca su tarjeta. */
    fun joinUrl(slug: String) = WEB_URL + "unete/" + slug

    val version: String get() = "${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})"
}
