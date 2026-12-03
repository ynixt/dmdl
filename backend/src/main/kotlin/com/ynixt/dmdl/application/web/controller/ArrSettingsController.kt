package com.ynixt.dmdl.application.web.controller

import com.ynixt.dmdl.domain.gateway.ArrTitleRenderer
import com.ynixt.dmdl.domain.model.ArrSettings
import com.ynixt.dmdl.domain.model.ArrTitleContext
import com.ynixt.dmdl.domain.repository.ConfigurationStore
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

@RestController
class ArrSettingsController(
    private val configuration: ConfigurationStore,
    private val titleRenderer: ArrTitleRenderer,
) {
    @GetMapping("/api/settings/arr")
    fun settings(): ResponseEntity<ArrSettings> = response(configuration.arrSettings())

    @PutMapping("/api/settings/arr")
    fun save(
        @RequestBody input: ArrSettings,
    ): ResponseEntity<*> {
        val settings = input.normalized()
        val errors = settings.validationErrors(titleRenderer)
        if (errors.isNotEmpty()) {
            return ResponseEntity.badRequest().body(mapOf("error" to "KZ.INVALID_CONFIGURATION", "errors" to errors))
        }
        configuration.saveArrSettings(settings)
        return response(settings)
    }

    @PostMapping("/api/settings/arr/title-preview")
    fun preview(
        @RequestBody input: ArrTitlePreviewInput,
    ): ResponseEntity<*> {
        val render =
            titleRenderer.compile(input.titleTemplate)
                ?: return ResponseEntity.badRequest().body(mapOf("errors" to INVALID_TITLE_TEMPLATE))
        return ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore())
            .body(
                mapOf(
                    "cached" to render(SAMPLE.copy(cached = true), "1"),
                    "uncached" to render(SAMPLE, "1"),
                ),
            )
    }

    private fun response(settings: ArrSettings): ResponseEntity<ArrSettings> =
        ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(settings)

    private companion object {
        val SAMPLE =
            ArrTitleContext(
                release = "Fake.movie.to.help.2026.Hybrid.MULTI.2160p.WEB-DL.DV.HDR.DDP5.1.Atmos.H265-AOC".replace('.', ' '),
                addon = "AIOStreams",
                upstreamAddon = "Torrentio",
                debrid = "Torbox",
                seeds = 27,
                cached = false,
            )
    }
}

data class ArrTitlePreviewInput(
    val titleTemplate: String,
)

private val INVALID_TITLE_TEMPLATE = mapOf("arr.titleTemplate" to "KZ.ARR_TITLE_FORMAT_INVALID")

internal fun ArrSettings.validationErrors(titleRenderer: ArrTitleRenderer): Map<String, String> {
    val errors = validationErrors()
    return if (enabled && titleRenderer.compile(titleTemplate) == null) errors + INVALID_TITLE_TEMPLATE else errors
}
