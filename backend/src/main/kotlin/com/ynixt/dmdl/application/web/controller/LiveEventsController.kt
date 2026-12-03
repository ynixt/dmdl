package com.ynixt.dmdl.application.web.controller

import com.ynixt.dmdl.domain.model.DownloadStatusUpdate
import com.ynixt.dmdl.domain.model.LogFilter
import com.ynixt.dmdl.domain.model.LogLevel
import com.ynixt.dmdl.domain.model.LogPage
import com.ynixt.dmdl.domain.model.LogSource
import com.ynixt.dmdl.domain.repository.WebhookDeliveryStore
import com.ynixt.dmdl.domain.service.ApplicationLogs
import com.ynixt.dmdl.domain.service.DownloadService
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.context.event.ContextClosedEvent
import org.springframework.context.event.EventListener
import org.springframework.http.HttpStatus
import org.springframework.session.Session
import org.springframework.session.SessionRepository
import org.springframework.session.events.SessionDestroyedEvent
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.server.ResponseStatusException
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

data class LiveSubscriptions(
    val revision: Long,
    val downloads: Long? = null,
    val logs: List<LiveLogSubscription> = emptyList(),
)

data class LiveLogSubscription(
    val id: String,
    val cursor: String? = null,
    val source: String = "all",
    val text: String = "",
    val levels: List<String> = emptyList(),
) {
    internal fun filter(): LogFilter {
        require(text.length <= 4096 && (cursor?.length ?: 0) <= 4096) { "Invalid log subscription" }
        val origin = if (source == "all") null else LogSource.valueOf(source)
        return LogFilter(origin, text, levels.mapTo(mutableSetOf(), LogLevel::valueOf))
    }
}

@RestController
@RequestMapping("/api/events")
class LiveEventsController(
    private val downloads: DownloadService,
    private val deliveries: WebhookDeliveryStore,
    private val logs: ApplicationLogs,
    private val sessions: SessionRepository<out Session>,
) {
    private val workers = Executors.newVirtualThreadPerTaskExecutor()
    private val streams = ConcurrentHashMap<UUID, Stream>()

    @GetMapping(produces = ["text/event-stream"])
    fun events(
        request: HttpServletRequest,
        response: HttpServletResponse,
    ): SseEmitter {
        val session = sessionId(request)
        val id = UUID.randomUUID()
        val stream = Stream(session, SseEmitter(0L))
        synchronized(streams) {
            if (streams.size >= 64) throw ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS)
            streams[id] = stream
        }
        response.setHeader("Cache-Control", "no-store")
        response.setHeader("X-Accel-Buffering", "no")
        stream.emitter.onCompletion { streams.remove(id, stream) }
        stream.emitter.onTimeout { streams.remove(id, stream) }
        stream.emitter.onError { streams.remove(id, stream) }
        workers.submit { deliver(id, stream) }
        return stream.emitter
    }

    @PutMapping("/{id}/subscriptions", consumes = ["application/json"])
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun subscriptions(
        @PathVariable id: UUID,
        @RequestBody input: LiveSubscriptions,
        request: HttpServletRequest,
    ) {
        val session = sessionId(request)
        val stream = streams[id]?.takeIf { it.session == session } ?: throw ResponseStatusException(HttpStatus.NOT_FOUND)
        if (input.logs.size > 64) throw ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS)
        require(
            input.revision > 0 && (input.downloads == null || input.downloads > 0) &&
                input.logs.all { it.id.length in 1..80 } && input.logs.distinctBy { it.id }.size == input.logs.size,
        ) {
            "Invalid subscriptions"
        }
        stream.requested.updateAndGet { current -> if (input.revision > current.revision) input else current }
    }

    @EventListener
    fun sessionDestroyed(event: SessionDestroyedEvent) {
        streams.forEach { (id, stream) ->
            if (stream.session == event.sessionId) close(id, stream)
        }
    }

    @EventListener(ContextClosedEvent::class)
    fun shutdown() {
        streams.forEach(::close)
        workers.shutdownNow()
    }

    private fun deliver(
        id: UUID,
        stream: Stream,
    ) {
        try {
            stream.send("ready", mapOf("id" to id))
            val activeLogs = mutableMapOf<String, LogSubscription>()
            var previousDownloads: Map<UUID, DownloadStatusUpdate>? = null
            var downloadGeneration: Long? = null
            var nextDownloads = System.nanoTime()
            var heartbeat = System.nanoTime()
            var nextSessionCheck = System.nanoTime()
            var nextLog = 0
            while (streams[id] === stream) {
                val now = System.nanoTime()
                if (now - nextSessionCheck >= 0) {
                    if (sessions.findById(stream.session)?.isExpired != false) {
                        stream.send("session-ended", emptyMap<String, String>())
                        break
                    }
                    nextSessionCheck = now + TimeUnit.MILLISECONDS.toNanos(500)
                }
                val requested = stream.requested.get()
                if (downloadGeneration != requested.downloads) {
                    downloadGeneration = requested.downloads
                    previousDownloads = null
                }
                if (downloadGeneration != null && (previousDownloads == null || now - nextDownloads >= 0)) {
                    previousDownloads = sendDownloads(stream, downloadGeneration, previousDownloads)
                    nextDownloads = now + TimeUnit.SECONDS.toNanos(1)
                }
                activeLogs.keys.retainAll(requested.logs.mapTo(mutableSetOf()) { it.id })
                repeat(minOf(requested.logs.size, 8)) {
                    val index = nextLog % requested.logs.size
                    nextLog = index + 1
                    val subscription = requested.logs[index]
                    val active = activeLogs.getOrPut(subscription.id) { LogSubscription(subscription.cursor) }
                    if (!active.failed && now - active.nextPoll >= 0 && streams[id] === stream) {
                        sendLogs(stream, subscription, active, now)
                    }
                }
                if (now - heartbeat >= 0) {
                    stream.send("heartbeat", emptyMap<String, String>())
                    heartbeat = now + TimeUnit.SECONDS.toNanos(2)
                }
                Thread.sleep(100)
            }
        } catch (_: Exception) {
            // The client may have disconnected, or a dependency may be unavailable.
        } finally {
            close(id, stream)
        }
    }

    private fun sendDownloads(
        stream: Stream,
        generation: Long,
        previous: Map<UUID, DownloadStatusUpdate>?,
    ): Map<UUID, DownloadStatusUpdate> {
        val current = downloadStatuses(downloads, deliveries).associateBy { it.request.id }
        if (previous == null) {
            stream.send("downloads", DownloadBatch(generation, current.values.toList()))
        } else {
            val changed = current.values.filter { previous[it.request.id] != it }
            val removed = previous.keys - current.keys
            if (changed.isNotEmpty()) stream.send("download-updates", DownloadBatch(generation, changed))
            if (removed.isNotEmpty()) stream.send("downloads-removed", DownloadBatch(generation, removed))
        }
        return current
    }

    private fun sendLogs(
        stream: Stream,
        subscription: LiveLogSubscription,
        active: LogSubscription,
        now: Long,
    ) {
        val page =
            try {
                logs.replay(subscription.filter(), active.cursor, 50)
            } catch (_: IllegalArgumentException) {
                active.failed = true
                stream.send("log-subscription-error", mapOf("subscriptionId" to subscription.id))
                return
            }
        if (page != active.previous) stream.send("logs", LogBatch(subscription.id, page))
        active.previous = page
        active.cursor = page.cursor
        active.nextPoll = if (page.hasMore) now else now + TimeUnit.MILLISECONDS.toNanos(500)
    }

    private fun close(
        id: UUID,
        stream: Stream,
    ) {
        if (streams.remove(id, stream)) stream.emitter.complete()
    }

    private fun sessionId(request: HttpServletRequest): String =
        request.getSession(false)?.id ?: throw ResponseStatusException(HttpStatus.UNAUTHORIZED)

    private class Stream(
        val session: String,
        val emitter: SseEmitter,
    ) {
        val requested = AtomicReference(LiveSubscriptions(0))

        fun send(
            event: String,
            payload: Any,
        ) = emitter.send(SseEmitter.event().name(event).data(payload))
    }

    private class LogSubscription(
        var cursor: String?,
        var previous: LogPage? = null,
        var failed: Boolean = false,
        var nextPoll: Long = System.nanoTime(),
    )

    private data class LogBatch(
        val subscriptionId: String,
        val page: LogPage,
    )

    private data class DownloadBatch<T>(
        val generation: Long,
        val data: T,
    )
}
