package com.ynixt.dmdl.application.web.controller

import com.ynixt.dmdl.application.config.ArrRoutes
import com.ynixt.dmdl.application.config.SecurityConfig
import com.ynixt.dmdl.domain.gateway.ArrDeliveryGateway
import com.ynixt.dmdl.domain.model.ArrCategory
import com.ynixt.dmdl.domain.model.ArrJob
import com.ynixt.dmdl.domain.model.ArrRelease
import com.ynixt.dmdl.domain.model.ArrSearchQuery
import com.ynixt.dmdl.domain.model.ArrSearchResult
import com.ynixt.dmdl.domain.model.ArrSettings
import com.ynixt.dmdl.domain.model.ArrSubmission
import com.ynixt.dmdl.domain.model.ArrTitleContext
import com.ynixt.dmdl.domain.model.CategoryOrganization
import com.ynixt.dmdl.domain.model.ContentIdentity
import com.ynixt.dmdl.domain.model.ContentSnapshot
import com.ynixt.dmdl.domain.model.DownloadExecution
import com.ynixt.dmdl.domain.model.DownloadRequest
import com.ynixt.dmdl.domain.model.DownloadState
import com.ynixt.dmdl.domain.model.MediaCategory
import com.ynixt.dmdl.domain.model.OrganizationSnapshot
import com.ynixt.dmdl.domain.model.ReleaseProvenance
import com.ynixt.dmdl.domain.model.ReleaseReference
import com.ynixt.dmdl.domain.model.ReleaseReferenceType
import com.ynixt.dmdl.domain.model.ReleaseSnapshot
import com.ynixt.dmdl.domain.repository.ArrStore
import com.ynixt.dmdl.domain.repository.ConfigurationStore
import com.ynixt.dmdl.domain.service.ArrSearchService
import com.ynixt.dmdl.domain.service.DownloadService
import com.ynixt.dmdl.resource.gateway.arr.MustacheArrTitleRenderer
import org.hamcrest.Matchers.containsString
import org.hamcrest.Matchers.not
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import org.mockito.ArgumentMatchers.any
import org.mockito.ArgumentMatchers.anyList
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.Mockito.`when`
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpSession
import org.springframework.mock.web.MockMultipartFile
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity
import org.springframework.security.core.authority.SimpleGrantedAuthority
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.web.context.HttpSessionSecurityContextRepository
import org.springframework.test.context.bean.override.mockito.MockitoBean
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.content
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.xpath
import java.nio.file.Path
import java.time.Instant
import java.util.UUID

@WebMvcTest(
    controllers = [ArrNewznabController::class, ArrSabnzbdController::class, ArrSettingsController::class],
)
@Import(SecurityConfig::class, MustacheArrTitleRenderer::class)
@EnableWebSecurity
class ArrProtocolTest {
    @Autowired lateinit var mvc: MockMvc

    @MockitoBean lateinit var search: ArrSearchService

    @MockitoBean lateinit var store: ArrStore

    @MockitoBean lateinit var downloads: DownloadService

    @MockitoBean lateinit var configuration: ConfigurationStore

    @MockitoBean lateinit var delivery: ArrDeliveryGateway

    @BeforeEach
    fun configure() {
        `when`(configuration.arrSettings()).thenReturn(ArrSettings(true, KEY, "https://media.example.test/dmdl"))
    }

    private fun session(): MockHttpSession {
        val session = MockHttpSession()
        val context =
            SecurityContextHolder.createEmptyContext().apply {
                authentication =
                    UsernamePasswordAuthenticationToken.authenticated("admin", "hash", listOf(SimpleGrantedAuthority("ROLE_ADMIN")))
            }
        session.setAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY, context)
        return session
    }

    @Test
    fun `only the configured key authorizes either protocol or scopes it to Arr`() {
        mvc
            .perform(get(ArrRoutes.NEWZNAB_PATH).param("t", "caps").session(session()))
            .andExpect(status().isUnauthorized)
            .andExpect(xpath("/error/@code").string("100"))
        mvc
            .perform(get(ArrRoutes.SABNZBD_PATH).param("mode", "version").param("apikey", "supplied-wrong-key"))
            .andExpect(status().isUnauthorized)
            .andExpect(jsonPath("$.status").value(false))
            .andExpect(content().string(not(containsString("supplied-wrong-key"))))
        mvc
            .perform(get(ArrRoutes.SABNZBD_PATH).param("mode", "version").param("apikey", KEY))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.version").exists())
        mvc.perform(get("/api/settings").param("apikey", KEY)).andExpect(status().isUnauthorized)
        `when`(configuration.arrSettings()).thenReturn(ArrSettings())
        mvc.perform(get(ArrRoutes.NEWZNAB_PATH).param("t", "caps").param("apikey", KEY)).andExpect(status().isNotFound)
        mvc.perform(get(ArrRoutes.SABNZBD_PATH).param("mode", "version").param("apikey", KEY)).andExpect(status().isNotFound)
        verifyNoInteractions(search, store, downloads)
    }

    @Test
    fun `only a browser session can read or update Arr settings`() {
        val path = "/api/settings/arr"
        val body = """{"enabled":true,"baseUrl":" https://media.example.test/arr/ ","apiKey":"$KEY"}"""
        mvc.perform(get(path).param("apikey", KEY)).andExpect(status().isUnauthorized)
        mvc.perform(put(path).contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isUnauthorized)
        mvc
            .perform(get(path).session(session()))
            .andExpect(status().isOk)
            .andExpect(
                org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string(
                    "Cache-Control",
                    containsString("no-store"),
                ),
            ).andExpect(jsonPath("$.apiKey").value(KEY))
        mvc
            .perform(put(path).session(session()).contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.baseUrl").value("https://media.example.test/arr"))
        verify(configuration).saveArrSettings(ArrSettings(true, KEY, "https://media.example.test/arr"))
        mvc
            .perform(
                put(path).session(session()).contentType(MediaType.APPLICATION_JSON).content(
                    """{"enabled":true,"baseUrl":"https://media.example.test/?token=secret","apiKey":""}""",
                ),
            ).andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.errors['arr.baseUrl']").value("KZ.ARR_BASE_URL_INVALID"))
            .andExpect(jsonPath("$.errors['arr.apiKey']").value("KZ.ARR_API_KEY_INVALID"))
            .andExpect(content().string(not(containsString("token=secret"))))
    }

    @Test
    fun `a weak six character key is accepted and hidden settings do not block disabling`() {
        val url = "http://dmdl:8080"
        for ((enabled, baseUrl, key) in listOf(Triple(true, url, "aaaaaa"), Triple(false, "invalid", "a"))) {
            mvc
                .perform(
                    put("/api/settings/arr")
                        .session(session())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""{"enabled":$enabled,"baseUrl":"$baseUrl","apiKey":"$key"}"""),
                ).andExpect(status().isOk)
            verify(configuration).saveArrSettings(ArrSettings(enabled, key, baseUrl))
        }
        mvc
            .perform(
                put("/api/settings/arr")
                    .session(session())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"enabled":true,"baseUrl":"$url","apiKey":"aaaaa"}"""),
            ).andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.errors['arr.apiKey']").value("KZ.ARR_API_KEY_INVALID"))
    }

    @Test
    fun `title preview renders both branches from the draft and settings reject invalid Mustache`() {
        val path = "/api/settings/arr/title-preview"
        val template =
            "#{{releasePosition}} {{#cached}}⚡{{/cached}}{{upstreamAddon}} ({{debrid}})" +
                "{{^cached}} 👤 {{seeds}}{{/cached}} - {{release}}"
        val body = """{"titleTemplate":"$template"}"""
        val sample = "Fake movie to help 2026 Hybrid MULTI 2160p WEB-DL DV HDR DDP5 1 Atmos H265-AOC"
        mvc
            .perform(post(path).param("apikey", KEY).contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isUnauthorized)
        mvc
            .perform(post(path).session(session()).contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.cached").value("#1 ⚡Torrentio (Torbox) - $sample"))
            .andExpect(jsonPath("$.uncached").value("#1 Torrentio (Torbox) 👤 27 - $sample"))
        mvc
            .perform(
                post(path)
                    .session(session())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"titleTemplate":"{{release}}{{>missing}}"}"""),
            ).andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.errors['arr.titleTemplate']").value("KZ.ARR_TITLE_FORMAT_INVALID"))
        mvc
            .perform(
                put("/api/settings/arr")
                    .session(session())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"enabled":true,"apiKey":"$KEY","baseUrl":"http://dmdl:8080","titleTemplate":"{{#cached}}{{release}}"}"""),
            ).andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.errors['arr.titleTemplate']").value("KZ.ARR_TITLE_FORMAT_INVALID"))
        verifyNoInteractions(configuration)
    }

    @ParameterizedTest
    @CsvSource("9,0,1,2", "90,0,01,02", "900,0,001,002", "900,99,100,101")
    fun `release position uses the filtered total and continues across pages`(
        total: Int,
        offset: Int,
        firstPosition: String,
        secondPosition: String,
    ) {
        val releases = List(total) { i -> searchResult(i + 1, 2045, cached = i == offset) }
        stubSearch(listOf(searchResult(0, 2040, cached = true)) + releases)

        mvc
            .perform(movieSearch(offset))
            .andExpect(status().isOk)
            .andExpect(xpath("/rss/channel/*[local-name()='response']/@total").string(total.toString()))
            .andExpect(xpath("/rss/channel/item").nodeCount(2))
            .andExpect(xpath("/rss/channel/item[1]/title").string("#$firstPosition ⚡Torrentio (Torbox) - Release ${offset + 1} 2026"))
            .andExpect(xpath("/rss/channel/item[2]/title").string("#$secondPosition Torrentio (Torbox) 👤 27 - Release ${offset + 2} 2026"))
    }

    @Test
    fun `custom search title can place the padded position anywhere`() {
        val settings =
            ArrSettings(
                true,
                KEY,
                "https://media.example.test/dmdl",
                "{{release}} [{{addon}} / {{upstreamAddon}}] {{releasePosition}}",
            )
        `when`(configuration.arrSettings()).thenReturn(settings)
        stubSearch(List(10) { i -> searchResult(i + 1, 2045, cached = true) })

        mvc
            .perform(movieSearch(0))
            .andExpect(status().isOk)
            .andExpect(xpath("/rss/channel/item[1]/title").string("Release 1 2026 [AIOStreams / Torrentio] 01"))
    }

    private fun movieSearch(offset: Int) =
        get(ArrRoutes.NEWZNAB_PATH)
            .param("t", "movie")
            .param("tmdbid", "1280115")
            .param("cat", "2045")
            .param("offset", offset.toString())
            .param("limit", "2")
            .param("apikey", KEY)

    private fun stubSearch(results: List<ArrSearchResult>) {
        val query = ArrSearchQuery(ArrCategory.MOVIES, null, "tmdb:1280115", null, null, null)
        `when`(search.search(query)).thenReturn(results)
        `when`(store.issueTickets(anyList(), any(Instant::class.java) ?: Instant.EPOCH)).thenAnswer { call ->
            call.getArgument<List<ArrRelease>>(0).map { UUID.randomUUID() }
        }
    }

    private fun searchResult(
        number: Int,
        categoryCode: Int,
        cached: Boolean,
    ): ArrSearchResult {
        val title = "Release $number 2026"
        val release =
            ArrRelease(
                ContentSnapshot(ContentIdentity(UUID.randomUUID(), 1, "movie", "tmdb:1280115"), MediaCategory.MOVIE, "Release", 2026),
                UUID.randomUUID(),
                1,
                "hash-$number",
                null,
                title,
                ArrCategory.MOVIES,
                100,
            )
        return ArrSearchResult(
            release,
            Instant.EPOCH,
            categoryCode,
            ArrTitleContext(title, "AIOStreams", "Torrentio", "Torbox", 27, cached),
        )
    }

    @Test
    fun `caps and validation feed use supported categories and configured origin`() {
        mvc
            .perform(get(ArrRoutes.NEWZNAB_PATH).param("t", "caps").param("apikey", KEY))
            .andExpect(status().isOk)
            .andExpect(xpath("/caps/searching/tv-search/@supportedParams").string("q,imdbid,tvdbid,season,ep"))
            .andExpect(xpath("/caps/categories/category[@id='2000']/subcat[@id='2040']").exists())
        mvc
            .perform(
                get(ArrRoutes.NEWZNAB_PATH)
                    .param("t", "tvsearch")
                    .param("cat", "5030,5040")
                    .param("apikey", KEY)
                    .header("X-Forwarded-Host", "wrong.example.test"),
            ).andExpect(status().isOk)
            .andExpect(xpath("/rss/channel/item").nodeCount(1))
            .andExpect(
                xpath("/rss/channel/item/enclosure/@url").string("https://media.example.test/dmdl/api/arr/newznab/api?t=get&id=validation"),
            )
        mvc.perform(get(ArrRoutes.NEWZNAB_PATH).param("t", "get").param("id", "validation")).andExpect(status().isNotFound)
        mvc
            .perform(get(ArrRoutes.NEWZNAB_PATH).param("t", "movie").param("cat", "2000").param("apikey", KEY))
            .andExpect(status().isOk)
            .andExpect(xpath("/rss/channel/item/title").string("DMDL-Indexer-Validation-Entry-movies"))
        verifyNoInteractions(search, store, downloads)
    }

    @Test
    fun `SABnzbd verifies the NZB and returns the same accepted ID after expiry`() {
        val id = UUID.randomUUID()
        val job = UUID.randomUUID()
        val release =
            ArrRelease(
                ContentSnapshot(ContentIdentity(UUID.randomUUID(), 1, "movie", "tt1254207"), MediaCategory.MOVIE, "Big Buck Bunny"),
                UUID.randomUUID(),
                1,
                "hash",
                null,
                "Big Buck Bunny 2008",
                ArrCategory.MOVIES,
                100,
            )
        `when`(store.submission(id)).thenReturn(ArrSubmission(release, 0, job))

        fun send(
            data: String,
            category: String,
        ) = mvc.perform(
            multipart(ArrRoutes.SABNZBD_PATH)
                .file(MockMultipartFile("name", "release.nzb", "application/x-nzb", data.toByteArray()))
                .param("mode", "addfile")
                .param("cat", category)
                .param("apikey", KEY),
        )
        send(ArrNzb.create(id), "movies").andExpect(status().isOk).andExpect(jsonPath("$.nzo_ids[0]").value(job.toString()))
        send(ArrNzb.create(id), "tv").andExpect(status().isBadRequest)
        send(ArrNzb.create(id).replace("DMDL HTTP release", "external NZB"), "movies").andExpect(status().isBadRequest)
        send("<!DOCTYPE nzb SYSTEM 'http://example.test/foreign.dtd'><nzb/>", "movies").andExpect(status().isBadRequest)
        verifyNoInteractions(search, downloads)
    }

    @ParameterizedTest
    @CsvSource(
        "TV, Breaking Bad, #038 ⚡Meteor (AllDebrid) - Breaking Bad S05E16 FiNAL MULTi 1080p BluRay x264-AiRTV, " +
            "Breaking Bad S05E16 1080p BLURAY x264",
        "MOVIES, Way of the Warrior Kid, #001 ⚡Torrentio (Torbox) - Way of the Warrior Kid 2026 2160p WEB-DL H265, " +
            "Way of the Warrior Kid 2026 2160p WEB-DL h265",
    )
    fun `SABnzbd history exposes the delivery name for automatic import after a cancelled grab`(
        category: ArrCategory,
        contentTitle: String,
        title: String,
        deliveryName: String,
    ) {
        val root = Path.of("/media/.arr")
        val categoryRoot = "/media/.arr/${category.label}"
        val cancelled = ArrJob(UUID.randomUUID(), title, category, 100, false)
        val retry = cancelled.copy(id = UUID.randomUUID())
        val content =
            when (category) {
                ArrCategory.MOVIES -> {
                    ContentSnapshot(ContentIdentity(UUID.randomUUID(), 1, "movie", "tmdb:1280115"), MediaCategory.MOVIE, contentTitle, 2026)
                }

                ArrCategory.TV -> {
                    ContentSnapshot(
                        ContentIdentity(UUID.randomUUID(), 1, "series", "tvdb:81189", "tvdb:81189:5:16"),
                        MediaCategory.SERIES,
                        contentTitle,
                        season = 5,
                        episode = 16,
                    )
                }
            }
        val request =
            DownloadRequest(
                id = cancelled.id,
                content = content,
                release =
                    ReleaseSnapshot(
                        title,
                        ReleaseProvenance(UUID.randomUUID(), 1, "AIOStreams", 0, 0),
                        ReleaseReference(ReleaseReferenceType.PROVIDER_HTTP, "https://fixture.example/video.mkv"),
                    ),
                provider = null,
                organization = OrganizationSnapshot(1, categoryRoot, CategoryOrganization(""), deliveryFilename = deliveryName),
                state = DownloadState.CANCELLED,
                createdAt = Instant.EPOCH,
                updatedAt = Instant.EPOCH,
            )
        val finalPath = "$categoryRoot/${retry.id}/$deliveryName.mkv"
        `when`(delivery.root).thenReturn(root)
        `when`(store.jobs(true, category, 0, 1000)).thenReturn(2 to listOf(retry, cancelled))
        `when`(downloads.find(cancelled.id)).thenReturn(request)
        `when`(downloads.find(retry.id)).thenReturn(
            request.copy(id = retry.id, state = DownloadState.COMPLETED, execution = DownloadExecution(finalPath = finalPath)),
        )
        mvc
            .perform(get(ArrRoutes.SABNZBD_PATH).param("mode", "history").param("category", category.label).param("apikey", KEY))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.history.slots[0].nzo_id").value(retry.id.toString()))
            .andExpect(jsonPath("$.history.slots[0].status").value("Completed"))
            .andExpect(jsonPath("$.history.slots[0].name").value(deliveryName))
            .andExpect(jsonPath("$.history.slots[0].nzb_name").value("$title.nzb"))
            .andExpect(jsonPath("$.history.slots[0].storage").value(finalPath))
            .andExpect(jsonPath("$.history.slots[1].nzo_id").value(cancelled.id.toString()))
            .andExpect(jsonPath("$.history.slots[1].status").value("Failed"))
            .andExpect(jsonPath("$.history.slots[1].name").value(title))
            .andExpect(jsonPath("$.history.slots[1].fail_message").value("Download cancelled"))
    }

    companion object {
        private const val KEY = "fixture-key-123456789"
    }
}
