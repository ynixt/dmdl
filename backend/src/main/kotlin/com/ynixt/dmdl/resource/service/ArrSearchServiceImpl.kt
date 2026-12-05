package com.ynixt.dmdl.resource.service

import com.ynixt.dmdl.domain.gateway.ArrStreamSizeGateway
import com.ynixt.dmdl.domain.model.ArrCategory
import com.ynixt.dmdl.domain.model.ArrRelease
import com.ynixt.dmdl.domain.model.ArrSearchQuery
import com.ynixt.dmdl.domain.model.ArrSearchResult
import com.ynixt.dmdl.domain.model.ArrTitleContext
import com.ynixt.dmdl.domain.model.ContentSnapshot
import com.ynixt.dmdl.domain.model.DebridCacheStatus
import com.ynixt.dmdl.domain.model.DebridProvider
import com.ynixt.dmdl.domain.model.DiscoveryQuery
import com.ynixt.dmdl.domain.model.MediaKind
import com.ynixt.dmdl.domain.model.MetadataDetails
import com.ynixt.dmdl.domain.model.ReleaseSnapshot
import com.ynixt.dmdl.domain.model.arrHash
import com.ynixt.dmdl.domain.model.arrStreamKey
import com.ynixt.dmdl.domain.model.isArrDownloadable
import com.ynixt.dmdl.domain.repository.ConfigurationStore
import com.ynixt.dmdl.domain.service.ArrSearchService
import com.ynixt.dmdl.domain.service.DiscoveryService
import jakarta.annotation.PreDestroy
import org.springframework.stereotype.Service
import java.net.URI
import java.time.Instant
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit

@Service
class ArrSearchServiceImpl(
    private val configuration: ConfigurationStore,
    private val discovery: DiscoveryService,
    private val probe: ArrStreamSizeGateway,
) : ArrSearchService {
    private val workers = Executors.newVirtualThreadPerTaskExecutor()
    private val discoveryLimit = Semaphore(8, true)
    private val probeLimit = Semaphore(8, true)

    @PreDestroy
    fun stop() {
        workers.shutdownNow()
    }

    override fun search(query: ArrSearchQuery): List<ArrSearchResult> {
        val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(40)
        val metadata = parallel(listOf(query), deadline) { resolve(it, deadline) }.singleOrNull() ?: return emptyList()
        val contents = content(metadata, query)
        val streams =
            parallel(contents, deadline) { content ->
                discoveryLimit.withPermit {
                    val streams =
                        discovery.releases(content).flatMap { group -> group.releases }.filter {
                            it.isArrDownloadable() && !PLAYLIST.containsMatchIn(URI(it.reference.value).path.orEmpty())
                        }
                    val stableKeys = streams.groupingBy { it.provenance.addonId to it.arrStreamKey() }.eachCount()
                    streams.map {
                        val key = it.arrStreamKey()?.takeIf { key -> stableKeys[it.provenance.addonId to key] == 1 }
                        Candidate(content, it, key)
                    }
                }
            }.flatten()
        val missing = streams.filter { it.stream.fileHints.bytes == null }.take(MAX_PROBES)
        val probed =
            parallel(missing, deadline) { candidate ->
                probeLimit.withPermit { probe.size(candidate.stream.reference.value)?.let { candidate to it } }
            }.toMap()
        val now = Instant.now()
        return streams
            .mapNotNull { candidate ->
                val bytes = candidate.stream.fileHints.bytes ?: probed[candidate] ?: return@mapNotNull null
                candidate.result(query.category, bytes, now)
            }.distinctBy { it.release.guid() }
    }

    private fun resolve(
        query: ArrSearchQuery,
        deadline: Long,
    ): MetadataDetails? {
        val kind = if (query.category == ArrCategory.MOVIES) MediaKind.MOVIE else MediaKind.SHOW
        val ids =
            listOfNotNull(
                query.imdbId?.let { "imdb" to it },
                query.providerId?.substringBefore(':')?.let {
                    it to query.providerId.substringAfter(':')
                },
            )
        for ((provider, id) in ids) {
            val key = if (provider == "imdb") id else "$provider:$id"
            val result = runCatching { discovery.lookup(kind, key) }.getOrNull() ?: continue
            if (
                (result.identity.resourceType == "movie") == (kind == MediaKind.MOVIE) &&
                ids.none { (namespace, value) -> result.identity.mappedIds[namespace]?.let { it != value } == true } &&
                (result.identity.contentId == key || result.identity.mappedIds[provider] == id)
            ) {
                return result
            }
        }
        val search = query.title ?: return null
        val movie = if (kind == MediaKind.MOVIE) MOVIE_QUERY.matchEntire(search.trim()) ?: return null else null
        val title = movie?.groupValues?.get(1)?.trim() ?: search.trim()
        val year = movie?.groupValues?.get(2)?.toInt()
        val wantedTitle = normalizedTitle(title)
        if (wantedTitle.isBlank()) return null
        val types = if (kind == MediaKind.MOVIE) setOf("movie") else setOf("series", "anime")
        val catalogs =
            configuration
                .metadataAddons()
                .filter { it.enabled }
                .flatMap { source ->
                    source.manifest.catalogs
                        .filter { it.searchable && it.type in types && source.manifest.supports("catalog", it.type) }
                        .map { DiscoveryQuery(it.type, it.id, title, source.id) }
                }
        val matches =
            parallel(catalogs, deadline) { query ->
                discoveryLimit.withPermit { discovery.search(query) }
            }.flatten()
                .filter {
                    normalizedTitle(it.title) == wantedTitle && (year == null || it.year == year) &&
                        ids.none { (namespace, value) -> it.identity.mappedIds[namespace]?.let { actual -> actual != value } == true }
                }.distinctBy { it.identity.contentId }
        val matched = matches.singleOrNull() ?: return null
        return discovery.details(matched.identity)
    }

    private fun content(
        metadata: MetadataDetails,
        query: ArrSearchQuery,
    ): List<ContentSnapshot> {
        if (query.category == ArrCategory.MOVIES) {
            return listOf(
                ContentSnapshot(metadata.identity, metadata.category, metadata.title, metadata.year, posterUrl = metadata.posterUrl),
            )
        }
        return metadata.videos
            .filter { it.season == query.season && (query.episode == null || it.episode == query.episode) }
            .groupBy { it.episode }
            .toSortedMap()
            .values
            .mapNotNull { it.singleOrNull() }
            .take(MAX_EPISODES)
            .map { video ->
                ContentSnapshot(
                    metadata.identity.copy(videoId = video.id),
                    metadata.category,
                    metadata.title,
                    metadata.year,
                    video.season,
                    video.episode,
                    video.title,
                    metadata.posterUrl,
                )
            }
    }

    private fun <T, R : Any> parallel(
        items: List<T>,
        deadline: Long,
        task: (T) -> R?,
    ): List<R> {
        val remaining = deadline - System.nanoTime()
        if (remaining <= 0 || items.isEmpty()) return emptyList()
        return workers
            .invokeAll(items.map { item -> Callable { task(item) } }, remaining, TimeUnit.NANOSECONDS)
            .mapNotNull { future -> if (future.isCancelled) null else runCatching { future.get() }.getOrNull() }
    }

    private inline fun <T> Semaphore.withPermit(task: () -> T): T {
        acquire()
        try {
            return task()
        } finally {
            release()
        }
    }

    private fun Candidate.result(
        category: ArrCategory,
        bytes: Long,
        now: Instant,
    ): ArrSearchResult {
        val releaseName =
            sequenceOf(stream.fileHints.filename, stream.fileHints.releaseName, stream.title)
                .filterNotNull()
                .flatMap { it.lineSequence() }
                .map { it.trim().replace(MEDIA_EXTENSION, "").replace('.', ' ') }
                .firstOrNull {
                    val marker = if (category == ArrCategory.MOVIES) MOVIE_YEAR else EPISODE
                    it.length <= 250 && marker.containsMatchIn(it) && !it.contains("://")
                }
        val texts = listOfNotNull(releaseName, stream.fileHints.filename, stream.badgeText, stream.title).joinToString(" ")
        val resolution = RESOLUTION.find(texts)?.value?.lowercase()
        val source =
            SOURCE.find(texts)?.value?.uppercase()?.replace(Regex("[ .-]"), "")?.let {
                if (it == "WEBDL") "WEB-DL" else it
            }
        val codec =
            CODEC
                .find(texts)
                ?.value
                ?.lowercase()
                ?.replace(".", "")
        val contentTitle =
            content.title
                .take(100)
                .replace(INVALID_FILENAME, " ")
                .trim()
                .trimEnd('.', ' ')
                .ifEmpty { "Media" }
        val name =
            if (category == ArrCategory.MOVIES) {
                listOfNotNull(contentTitle, content.year?.toString())
            } else {
                listOf(contentTitle, "S${content.season.toString().padStart(2, '0')}E${content.episode.toString().padStart(2, '0')}")
            }
        val deliveryTitle = (name + listOfNotNull(resolution, source, codec)).joinToString(" ")
        val originalTitle = releaseName ?: deliveryTitle
        val provider =
            when (stream.provenance.boundProvider) {
                DebridProvider.TORBOX -> "Torbox"
                DebridProvider.REAL_DEBRID -> "Real-Debrid"
                DebridProvider.ALL_DEBRID -> "AllDebrid"
                null -> null
            }
        val categoryCode =
            when (category) {
                ArrCategory.MOVIES -> {
                    when (resolution) {
                        "2160p" -> 2045
                        "720p", "1080p" -> 2040
                        else -> 2030
                    }
                }

                ArrCategory.TV -> {
                    when (resolution) {
                        "2160p" -> 5045
                        "720p", "1080p" -> 5040
                        else -> 5030
                    }
                }
            }
        return ArrSearchResult(
            ArrRelease(
                content,
                stream.provenance.addonId,
                stream.provenance.addonRevision,
                arrHash(stream.reference.value),
                key,
                originalTitle,
                category,
                bytes,
                deliveryTitle,
            ),
            stream.fileHints.publishedAt?.let { runCatching { Instant.parse(it) }.getOrNull() } ?: now,
            categoryCode,
            ArrTitleContext(
                release = originalTitle,
                addon = stream.provenance.addonName,
                upstreamAddon = stream.fileHints.upstreamAddonName,
                debrid = provider,
                seeds = stream.fileHints.seeders,
                cached = stream.cacheStatus == DebridCacheStatus.CACHED,
            ),
        )
    }

    private data class Candidate(
        val content: ContentSnapshot,
        val stream: ReleaseSnapshot,
        val key: String?,
    )

    companion object {
        private const val MAX_EPISODES = 200
        private const val MAX_PROBES = 16
        private val MOVIE_QUERY = Regex("""(.+?)[\s.+_-]+[\[(]?(19\d{2}|20\d{2})[\])]?""")
        private val PLAYLIST = Regex("(?i)\\.(m3u8?|mpd)$")
        private val RESOLUTION = Regex("(?i)\\b(2160p|1080[pi]|720p|576p|480p)\\b")
        private val SOURCE = Regex("(?i)\\b(web[ .-]?dl|web[ .-]?rip|blu[ .-]?ray|hdtv|dvd[ .-]?rip)\\b")
        private val CODEC = Regex("(?i)\\b([xh]\\.?26[45]|hevc|av1)\\b")
        private val INVALID_FILENAME = Regex("[<>:\"/\\\\|?*\\p{Cntrl}]")
        private val MOVIE_YEAR = Regex("""\b(?:19|20)\d{2}\b""")
        private val EPISODE = Regex("""(?i)\b(?:S\d{1,3}E\d{1,4}|\d{1,3}x\d{1,4})\b""")
        private val MEDIA_EXTENSION = Regex("""(?i)\.(?:mkv|mp4|webm|avi|m4v|mov|ts|m2ts)$""")

        private fun normalizedTitle(title: String): String = title.lowercase().replace(Regex("[^\\p{L}\\p{N}]+"), " ").trim()
    }
}
