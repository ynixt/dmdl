package com.ynixt.dmdl.domain.model

import java.net.URI
import java.security.MessageDigest

data class ArrSettings(
    val enabled: Boolean = false,
    val apiKey: String = "",
    val baseUrl: String = "",
    val titleTemplate: String = DEFAULT_ARR_TITLE_TEMPLATE,
) {
    fun normalized(): ArrSettings = copy(apiKey = apiKey.trim(), baseUrl = baseUrl.trim().trimEnd('/'))

    fun validationErrors(): Map<String, String> =
        buildMap {
            if (enabled) {
                val uri = runCatching { URI(baseUrl) }.getOrNull()
                if (
                    uri == null || uri.scheme !in setOf("http", "https") || uri.host.isNullOrBlank() ||
                    uri.userInfo != null || uri.rawQuery != null || uri.rawFragment != null ||
                    (uri.port != -1 && uri.port !in 1..65535) || baseUrl.length > 2048
                ) {
                    put("arr.baseUrl", "KZ.ARR_BASE_URL_INVALID")
                }
            }
            if (enabled && apiKey.codePointCount(0, apiKey.length) < 6) {
                put("arr.apiKey", "KZ.ARR_API_KEY_INVALID")
            }
        }

    fun authorizes(key: String?): Boolean =
        enabled && key != null && MessageDigest.isEqual(apiKey.toByteArray(Charsets.UTF_8), key.toByteArray(Charsets.UTF_8))

    override fun toString(): String = "ArrSettings(enabled=$enabled)"
}
