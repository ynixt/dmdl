package com.ynixt.dmdl.resource.service

import com.ynixt.dmdl.domain.model.AddonCatalog
import com.ynixt.dmdl.domain.model.AddonConfiguration
import com.ynixt.dmdl.domain.model.AddonManifest
import com.ynixt.dmdl.domain.model.AddonResource
import com.ynixt.dmdl.domain.model.ArrCategory
import com.ynixt.dmdl.domain.model.ArrSearchQuery
import com.ynixt.dmdl.domain.model.ContentIdentity
import com.ynixt.dmdl.domain.model.DebridCacheStatus
import com.ynixt.dmdl.domain.model.DebridProvider
import com.ynixt.dmdl.domain.model.DiscoveryQuery
import com.ynixt.dmdl.domain.model.MediaKind
import com.ynixt.dmdl.domain.model.MetadataDetails
import com.ynixt.dmdl.domain.model.MetadataVideo
import com.ynixt.dmdl.domain.model.ReleaseGroup
import com.ynixt.dmdl.domain.model.ReleaseProvenance
import com.ynixt.dmdl.domain.model.ReleaseReference
import com.ynixt.dmdl.domain.model.ReleaseReferenceType
import com.ynixt.dmdl.domain.model.ReleaseSnapshot
import com.ynixt.dmdl.domain.model.SourceOutcome
import com.ynixt.dmdl.domain.model.StreamFileHints
import com.ynixt.dmdl.domain.repository.ConfigurationStore
import com.ynixt.dmdl.domain.service.DiscoveryService
import com.ynixt.dmdl.resource.gateway.arr.ArrStreamSizeProbe
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import java.net.InetAddress
import java.util.UUID
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class ArrSearchServiceImplTest {
    private val configuration = mockk<ConfigurationStore>()
    private val discovery = mockk<DiscoveryService>()
    private val probe = mockk<ArrStreamSizeProbe>()
    private val service = ArrSearchServiceImpl(configuration, discovery, probe)
    private val source = UUID.randomUUID()
    private val addon = UUID.randomUUID()
    private val movie = MetadataDetails(ContentIdentity(source, 1, "movie", "tt1254207"), "Big Buck Bunny", 2008)
    private val show =
        MetadataDetails(
            ContentIdentity(source, 1, "series", "tvdb:123", mappedIds = mapOf("tvdb" to "123")),
            "Fixture & Series",
            videos = listOf(MetadataVideo("v1", 1, 1), MetadataVideo("v2", 1, 2), MetadataVideo("v3", 2, 1)),
        )

    @AfterEach
    fun stop() = service.stop()

    @Test
    fun `movie search keeps usable HTTP streams when another addon fails`() {
        every { discovery.lookup(MediaKind.MOVIE, "tt1254207") } returns movie
        every { discovery.releases(any()) } returns
            listOf(
                ReleaseGroup(UUID.randomUUID(), "Offline", 0, SourceOutcome.ERROR),
                group(stream("http://media.example.test/main", 42), stream("http://media.example.test/playlist.m3u8", 10)),
            )
        val query = ArrSearchQuery(ArrCategory.MOVIES, "tt1254207", null, null, null, null)
        val release = service.search(query).single().release
        assertEquals("Big Buck Bunny 2008 1080p WEB-DL", release.title)
        assertEquals(42L, release.bytes)
        assertEquals(
            release.guid(),
            service
                .search(query)
                .single()
                .release
                .guid(),
        )
        verify(exactly = 0) { probe.size(any()) }
    }

    @Test
    fun `movie offers the original release name with cache and seed hints`() {
        val filename = "Way.of.the.Warrior.Kid.2026.Hybrid.MULTI.2160p.WEB-DL.DV.HDR.DDP5.1.Atmos.H265-AOC"
        every { discovery.lookup(MediaKind.MOVIE, "tt1254207") } returns movie.copy(title = "O Pequeno Guerreiro", year = 2026)
        val cached =
            stream("http://media.example.test/cached", 42).let {
                it.copy(
                    provenance = it.provenance.copy(addonName = "AIOStreams", boundProvider = DebridProvider.TORBOX),
                    cacheStatus = DebridCacheStatus.CACHED,
                    fileHints = StreamFileHints(filename = "$filename.mkv", bytes = 42, seeders = 14, upstreamAddonName = "Torrentio"),
                )
            }
        val uncached =
            cached.copy(
                reference = ReleaseReference(ReleaseReferenceType.PROVIDER_HTTP, "http://media.example.test/uncached"),
                cacheStatus = DebridCacheStatus.UNCACHED,
            )
        val unknown =
            uncached.copy(
                reference = ReleaseReference(ReleaseReferenceType.PROVIDER_HTTP, "http://media.example.test/unknown"),
                cacheStatus = DebridCacheStatus.UNKNOWN,
                fileHints = uncached.fileHints.copy(seeders = null),
            )
        every { discovery.releases(any()) } returns listOf(group(cached, uncached, unknown))
        val results = service.search(ArrSearchQuery(ArrCategory.MOVIES, "tt1254207", null, null, null, null))
        val title = filename.replace('.', ' ')
        val titles = results.map { it.titleContext }
        assertEquals(List(3) { title }, titles.map { it.release })
        assertEquals(List(3) { "AIOStreams" }, titles.map { it.addon })
        assertEquals(List(3) { "Torrentio" }, titles.map { it.upstreamAddon })
        assertEquals(List(3) { "Torbox" }, titles.map { it.debrid })
        assertEquals(listOf(true, false, false), titles.map { it.cached })
        assertEquals(listOf(14L, 14L, null), titles.map { it.seeds })
        assertEquals(List(3) { "O Pequeno Guerreiro 2026 2160p WEB-DL h265" }, results.map { it.release.deliveryTitle })
    }

    @Test
    fun `season and episode searches use only the requested canonical video IDs`() {
        every { discovery.lookup(MediaKind.SHOW, "tvdb:123") } returns show
        every { discovery.releases(match { it.identity.videoId in setOf("v1", "v2") }) } returns
            listOf(
                group(stream("http://media.example.test/file", 42)),
            )
        val season = ArrSearchQuery(ArrCategory.TV, null, "tvdb:123", null, 1, null)
        assertEquals(listOf("v1", "v2"), service.search(season).map { it.release.content.identity.videoId })
        assertEquals(
            "Fixture & Series S01E02 1080p WEB-DL",
            service
                .search(season.copy(episode = 2))
                .single()
                .release.title,
        )
        verify(exactly = 0) { discovery.releases(match { it.identity.videoId == "v3" }) }
    }

    @Test
    fun `title lookup finds a movie in a later addon and rejects ambiguous results across sources`() {
        val catalog = AddonCatalog("catalog", "movie", "Movies", true)
        val later =
            AddonConfiguration(
                source,
                1,
                "https://metadata.example.test/manifest.json",
                AddonManifest(
                    "meta",
                    "Meta",
                    listOf("movie"),
                    listOf(AddonResource("catalog", emptyList(), emptyList())),
                    listOf(catalog),
                ),
            )
        val first = later.copy(id = UUID.randomUUID())
        val query = ArrSearchQuery(ArrCategory.MOVIES, null, null, "Big Buck Bunny (2008)", null, null)
        val firstQuery = DiscoveryQuery("movie", "catalog", movie.title, first.id)
        every { configuration.metadataAddons() } returns listOf(first, later)
        every { discovery.search(firstQuery) } returns emptyList()
        every { discovery.search(DiscoveryQuery("movie", "catalog", movie.title, source)) } returns listOf(movie)
        every { discovery.details(movie.identity) } returns movie
        every { discovery.releases(any()) } returns listOf(group(stream("http://media.example.test/main", 42)))

        assertEquals(
            "Big Buck Bunny 2008 1080p WEB-DL",
            service
                .search(query)
                .single()
                .release.title,
        )
        every { discovery.search(firstQuery) } returns listOf(movie.copy(identity = movie.identity.copy(contentId = "tt99999")))
        assertTrue(service.search(query).isEmpty())
        verify(exactly = 1) { discovery.releases(any()) }
    }

    @Test
    fun `metadata probes are bounded and reject private destinations`() {
        every { discovery.lookup(MediaKind.MOVIE, "tt1254207") } returns movie
        every { discovery.releases(any()) } returns listOf(group(*Array(20) { stream("http://media.example.test/$it", null) }))
        every { probe.size(any()) } returns null
        assertTrue(service.search(ArrSearchQuery(ArrCategory.MOVIES, "tt1254207", null, null, null, null)).isEmpty())
        verify(exactly = 16) { probe.size(any()) }
        for (host in listOf(
            "127.0.0.1",
            "169.254.169.254",
            "192.168.0.1",
            "100.64.0.1",
            "::1",
            "::ffff:127.0.0.1",
            "fe80::1",
            "2002:7f00:1::1",
        )) {
            assertFalse(ArrStreamSizeProbe.isPublic(InetAddress.getByName(host)), host)
        }
        assertTrue(ArrStreamSizeProbe.isPublic(InetAddress.getByName("1.1.1.1")))
        assertTrue(ArrStreamSizeProbe.isPublic(InetAddress.getByName("2606:4700:4700::1111")))
    }

    private fun group(vararg streams: ReleaseSnapshot) = ReleaseGroup(addon, "HTTP", 1, SourceOutcome.SUCCESS, streams.toList())

    private fun stream(
        url: String,
        bytes: Long?,
    ) = ReleaseSnapshot(
        "1080p WEB-DL",
        ReleaseProvenance(addon, 1, "HTTP", 1, 0),
        ReleaseReference(ReleaseReferenceType.PROVIDER_HTTP, url),
        fileHints = StreamFileHints(bytes = bytes),
    )
}
