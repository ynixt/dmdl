package com.ynixt.dmdl.application.web.controller

import com.ynixt.dmdl.application.web.dto.CreateDownloadRequest
import com.ynixt.dmdl.application.web.dto.StrictRequest
import com.ynixt.dmdl.domain.model.CatalogLayout
import com.ynixt.dmdl.domain.model.ContentIdentity
import com.ynixt.dmdl.domain.model.ContentSnapshot
import com.ynixt.dmdl.domain.model.DiscoveryQuery
import com.ynixt.dmdl.domain.model.DownloadControl
import com.ynixt.dmdl.domain.model.DownloadStatusUpdate
import com.ynixt.dmdl.domain.model.MediaKind
import com.ynixt.dmdl.domain.model.MetadataDetails
import com.ynixt.dmdl.domain.model.ReleaseGroup
import com.ynixt.dmdl.domain.model.ReleasePage
import com.ynixt.dmdl.domain.model.SpeedSample
import com.ynixt.dmdl.domain.model.StreamBadgeRules
import com.ynixt.dmdl.domain.repository.ConfigurationStore
import com.ynixt.dmdl.domain.repository.DownloadStore
import com.ynixt.dmdl.domain.repository.WebhookDeliveryStore
import com.ynixt.dmdl.domain.service.DiscoveryService
import com.ynixt.dmdl.domain.service.DownloadService
import org.springframework.context.event.ContextClosedEvent
import org.springframework.context.event.EventListener
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

data class ControlInput(
    val generation: Long,
    val action: DownloadControl,
) : StrictRequest()

@RestController
@RequestMapping("/api")
class DownloadsController(
    private val downloads: DownloadService,
    private val store: DownloadStore,
    private val deliveries: WebhookDeliveryStore,
    private val discovery: DiscoveryService,
    private val configuration: ConfigurationStore,
) {
    private val updates = Executors.newSingleThreadScheduledExecutor(Thread.ofVirtual().factory())
    private val emitters = ConcurrentHashMap.newKeySet<SseEmitter>()

    @EventListener(ContextClosedEvent::class)
    fun closeStreams() {
        emitters.forEach(SseEmitter::complete)
        updates.shutdownNow()
    }

    @PostMapping("/discovery/search")
    fun search(
        @RequestBody query: DiscoveryQuery,
        @RequestParam(defaultValue = "false") forceRefresh: Boolean = false,
    ) = discovery.search(query, forceRefresh)

    @GetMapping("/discovery/catalogs")
    fun catalogs() = discovery.catalogs()

    @PutMapping("/discovery/catalogs/layout")
    fun saveCatalogLayout(
        @RequestBody layout: CatalogLayout,
    ) = discovery.saveCatalogLayout(layout)

    @GetMapping("/discovery/catalogs/{type}/{id}", "/discovery/catalogs/{addonId}/{type}/{id}")
    fun catalog(
        @PathVariable type: String,
        @PathVariable id: String,
        @RequestParam(defaultValue = "0") skip: Int = 0,
        @RequestParam(defaultValue = "false") forceRefresh: Boolean = false,
        @RequestParam parameters: Map<String, String> = emptyMap(),
        @PathVariable(required = false) addonId: UUID? = null,
    ) = discovery.catalog(type, id, skip, forceRefresh, parameters - setOf("skip", "forceRefresh"), addonId)

    @PostMapping("/discovery/details")
    fun details(
        @RequestBody identity: ContentIdentity,
    ) = discovery.details(identity)

    @GetMapping("/discovery/meta")
    fun meta(
        @RequestParam kind: String,
        @RequestParam contentId: String,
        @RequestParam(defaultValue = "false") forceRefresh: Boolean = false,
    ): MetadataDetails {
        val mediaKind =
            requireNotNull(MediaKind.entries.singleOrNull { it.name.equals(kind, ignoreCase = true) }) { "KZ.UNSUPPORTED_TYPE" }
        require(contentId.isNotBlank()) { "KZ.UNSUPPORTED_TYPE" }
        return discovery.lookup(mediaKind, contentId, forceRefresh)
    }

    @PostMapping("/discovery/releases/page")
    fun releasePage(
        @RequestBody content: ContentSnapshot,
        @RequestParam addonId: UUID,
        @RequestParam(defaultValue = "1") page: Int = 1,
        @RequestParam(defaultValue = "false") forceRefresh: Boolean = false,
    ): ReleasePage {
        val result = discovery.releasePage(content, addonId, page, forceRefresh)
        val rules = StreamBadgeRules.parse(configuration.settings()?.streamBadgeJson ?: StreamBadgeRules.defaultJson)
        return result.copy(
            group =
                result.group.copy(
                    releases =
                        result.group.releases.map { release ->
                            release.copy(badges = rules.match(release))
                        },
                ),
        )
    }

    @PostMapping("/discovery/releases")
    fun releases(
        @RequestBody content: ContentSnapshot,
        @RequestParam(defaultValue = "false") forceRefresh: Boolean = false,
    ): List<ReleaseGroup> {
        val rules = StreamBadgeRules.parse(configuration.settings()?.streamBadgeJson ?: StreamBadgeRules.defaultJson)
        return discovery.releases(content, forceRefresh).map { group ->
            group.copy(
                releases =
                    group.releases.map { release ->
                        release.copy(badges = rules.match(release))
                    },
            )
        }
    }

    @PostMapping("/downloads")
    fun create(
        @RequestBody input: CreateDownloadRequest,
    ) = downloads.submit(input.content, input.release, input.destinationId)

    @GetMapping("/downloads")
    fun list(): List<DownloadStatusUpdate> = downloadStatuses(downloads, deliveries)

    @DeleteMapping("/downloads/completed")
    fun removeFinished() = downloads.removeFinishedFromHistory()

    @DeleteMapping("/downloads/{id}")
    fun removeFinished(
        @PathVariable id: UUID,
    ) = downloads.removeFinishedFromHistory(id)

    @GetMapping("/downloads/{id}")
    fun get(
        @PathVariable id: UUID,
    ) = DownloadStatusUpdate(requireNotNull(downloads.find(id)) { "Download not found" }, deliveries.forRequest(id))

    @GetMapping("/downloads/{id}/history")
    fun history(
        @PathVariable id: UUID,
    ) = store.events(id)

    @GetMapping("/downloads/{id}/speed-history")
    fun speedHistory(
        @PathVariable id: UUID,
    ): ResponseEntity<List<SpeedSample>> = downloads.speedHistory(id)?.let { ResponseEntity.ok(it) } ?: ResponseEntity.notFound().build()

    @PostMapping("/downloads/{id}/control")
    fun control(
        @PathVariable id: UUID,
        @RequestBody input: ControlInput,
    ) = downloads.control(id, input.generation, input.action)

    @GetMapping("/downloads/events", produces = ["text/event-stream"])
    fun events(): SseEmitter {
        val emitter = SseEmitter(0L)
        emitters.add(emitter)
        var previous: Map<UUID, DownloadStatusUpdate>? = null
        val task =
            updates.scheduleAtFixedRate({
                try {
                    val current = list().associateBy { it.request.id }
                    val last = previous
                    if (last == null) {
                        emitter.send(SseEmitter.event().name("downloads").data(current.values.toList()))
                    } else {
                        val changed = current.values.filter { last[it.request.id] != it }
                        val removed = last.keys - current.keys
                        if (changed.isNotEmpty()) {
                            emitter.send(SseEmitter.event().name("download-updates").data(changed))
                        }
                        if (removed.isNotEmpty()) {
                            emitter.send(SseEmitter.event().name("downloads-removed").data(removed))
                        }
                        if (changed.isEmpty() && removed.isEmpty()) {
                            emitter.send(SseEmitter.event().name("heartbeat").data(emptyList<UUID>()))
                        }
                    }
                    previous = current
                } catch (
                    _: Exception,
                ) {
                    emitter.complete()
                }
            }, 0, 1, TimeUnit.SECONDS)
        emitter.onCompletion {
            task.cancel(false)
            emitters.remove(emitter)
        }
        emitter.onTimeout {
            task.cancel(false)
            emitters.remove(emitter)
        }
        emitter.onError {
            task.cancel(false)
            emitters.remove(emitter)
        }
        return emitter
    }
}

internal fun downloadStatuses(
    downloads: DownloadService,
    deliveries: WebhookDeliveryStore,
): List<DownloadStatusUpdate> {
    val byRequest = deliveries.forVisibleRequests()
    return downloads.history().map { DownloadStatusUpdate(it, byRequest[it.id].orEmpty()) }
}
