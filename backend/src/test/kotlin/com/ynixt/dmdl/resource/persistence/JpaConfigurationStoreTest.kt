package com.ynixt.dmdl.resource.persistence

import com.ynixt.dmdl.application.config.SqliteDatabaseConfig
import com.ynixt.dmdl.application.config.TransactionConfig
import com.ynixt.dmdl.domain.model.AddonCatalog
import com.ynixt.dmdl.domain.model.AddonConfiguration
import com.ynixt.dmdl.domain.model.AddonManifest
import com.ynixt.dmdl.domain.model.AddonResource
import com.ynixt.dmdl.domain.model.ApplicationSettings
import com.ynixt.dmdl.domain.model.ArrSettings
import com.ynixt.dmdl.domain.model.ArrTitleContext
import com.ynixt.dmdl.domain.model.CatalogKey
import com.ynixt.dmdl.domain.model.CatalogPreference
import com.ynixt.dmdl.domain.model.DEFAULT_ARR_TITLE_TEMPLATE
import com.ynixt.dmdl.domain.model.FinalizationChecks
import com.ynixt.dmdl.domain.model.PreparedSetup
import com.ynixt.dmdl.domain.model.SearchCatalogPreference
import com.ynixt.dmdl.resource.gateway.arr.MustacheArrTitleRenderer
import com.ynixt.dmdl.resource.persistence.service.JpaConfigurationStore
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.transaction.annotation.Propagation
import org.springframework.transaction.annotation.Transactional
import tools.jackson.databind.ObjectMapper
import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.KotlinModule
import java.nio.file.Files
import java.util.UUID
import javax.sql.DataSource
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import(SqliteDatabaseConfig::class, TransactionConfig::class, JpaConfigurationStore::class, JpaConfigurationStoreTest.JsonConfig::class)
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class JpaConfigurationStoreTest {
    @Autowired lateinit var store: JpaConfigurationStore

    @TestConfiguration
    class JsonConfig {
        @Bean fun json(): ObjectMapper = JsonMapper.builder().addModule(KotlinModule.Builder().build()).build()
    }

    @Autowired lateinit var dataSource: DataSource

    @Test
    fun `password changes preserve settings and stale settings cannot restore an old password`() {
        val jdbc = JdbcTemplate(dataSource)
        assertTrue(store.createAccount(ApplicationSettings("fixture", "original-hash")))
        try {
            val staleSettings = requireNotNull(store.settings())
            assertTrue(store.replacePasswordHash("original-hash", "new-hash"))
            assertEquals(staleSettings.copy(passwordHash = "new-hash"), store.settings())
            assertEquals(false, store.replacePasswordHash("original-hash", "other-hash"))

            store.saveSettings(staleSettings.copy(locale = "es-ES"))

            val saved = requireNotNull(store.settings())
            assertEquals("new-hash", saved.passwordHash)
            assertEquals("es-ES", saved.locale)
        } finally {
            jdbc.update("DELETE FROM application_settings")
        }
    }

    @Test
    fun `finalization checks default to the downloaded-file hash, round trip, and old rows read the defaults`() {
        // The database is shared by this class; another test may already have created the account with defaults.
        if (store.settings() == null) assertTrue(store.createAccount(ApplicationSettings("fixture", "hash")))
        val jdbc = JdbcTemplate(dataSource)
        assertEquals(
            FinalizationChecks(hashDownloadedFile = true, verifyCopy = false, verifyPlacedFile = false),
            store.settings()!!.finalization,
        )
        val changed = FinalizationChecks(hashDownloadedFile = false, verifyCopy = true, verifyPlacedFile = true)
        store.saveSettings(store.settings()!!.copy(finalization = changed))
        assertEquals(changed, store.settings()!!.finalization)
        // A row saved before the column existed.
        jdbc.update("UPDATE application_settings SET finalization_json = NULL")
        assertEquals(FinalizationChecks(), store.settings()!!.finalization)
        // Leave no account behind for tests that create one.
        jdbc.update("DELETE FROM application_settings")
    }

    @Test
    fun `onboarding stores Arr settings atomically and other saves leave them alone`() {
        val jdbc = JdbcTemplate(dataSource)
        if (store.settings() == null) assertTrue(store.createAccount(ApplicationSettings("fixture", "hash")))
        val settings = requireNotNull(store.settings())
        val manifest = AddonManifest("fixture", "Fixture", emptyList(), emptyList(), emptyList())
        val metadata = AddonConfiguration(UUID.randomUUID(), 1, "https://metadata.example/manifest.json", manifest)
        val arr = ArrSettings(true, "fixture-key-123456789", "http://dmdl:8080")
        try {
            assertEquals(ArrSettings(), store.arrSettings())
            store.completeSetup(
                PreparedSetup(settings, listOf(metadata), emptyList(), settings.configurationRevision, UUID.randomUUID(), "hash", arr),
            )
            assertTrue(requireNotNull(store.settings()).onboardingCompleted)
            assertEquals(arr, store.arrSettings())
            store.saveSettings(settings.copy(locale = "pt-BR"))
            assertEquals(arr, store.arrSettings())
            store.saveArrSettings(arr.copy(enabled = false))
            assertEquals(arr.copy(enabled = false), store.arrSettings())
            assertEquals("pt-BR", store.settings()?.locale)
            jdbc.update(
                "UPDATE application_settings SET arr_settings_json = ?",
                """{"enabled":true,"apiKey":"fixture-key-123456789","baseUrl":"http://dmdl:8080","titles":{
                    "cached":"{{title}} [{{provider}}]","uncached":"{{provider}}{{peers}} - {{title}}"
                }}""",
            )
            val migrated = store.arrSettings()
            val render = requireNotNull(MustacheArrTitleRenderer().compile(migrated.titleTemplate))
            val example = ArrTitleContext("Film", "AIOStreams", "Torrentio", "Torbox", 0, true)
            assertEquals("Film [Torrentio (Torbox)]", render(example, "1"))
            assertEquals("#1 Torrentio (Torbox) 👤 0 - Film", render(example.copy(cached = false), "1"))
            assertEquals("#1 Torrentio - Film", render(example.copy(debrid = null, seeds = null, cached = false), "1"))
            store.saveArrSettings(migrated)
            assertEquals(migrated, store.arrSettings())
            jdbc.update("UPDATE application_settings SET arr_settings_json = ?", """{"titles":{}}""")
            assertEquals(DEFAULT_ARR_TITLE_TEMPLATE, store.arrSettings().titleTemplate)
            val previousDefault = DEFAULT_ARR_TITLE_TEMPLATE.replace("#{{releasePosition}} ", "")
            store.saveArrSettings(arr.copy(titleTemplate = previousDefault))
            assertEquals(arr, store.arrSettings())
        } finally {
            jdbc.update("DELETE FROM metadata_addon")
            jdbc.update("DELETE FROM application_settings")
        }
    }

    @Test
    fun `replace creates reorders removes and preserves explicitly supplied revisions`() {
        assertTrue(store.createAccount(ApplicationSettings("fixture", "hash")))
        val manifest = AddonManifest("fixture", "Fixture", emptyList(), emptyList(), emptyList())
        val first = AddonConfiguration(UUID.randomUUID(), 7, "https://first/manifest.json", manifest)
        val second = first.copy(id = UUID.randomUUID(), manifestUrl = "https://second/manifest.json", revision = 3)
        val removed = first.copy(id = UUID.randomUUID(), manifestUrl = "https://removed/manifest.json")
        store.replaceSearchAddons(listOf(first, second, removed))
        assertEquals(listOf(0, 1, 2), store.searchAddons().map { it.position })
        val created = first.copy(id = UUID.randomUUID(), revision = 1, manifestUrl = "https://new/manifest.json")
        store.replaceSearchAddons(listOf(second.copy(enabled = false), created, first.copy(name = "Renamed")))
        val saved = store.searchAddons()
        assertEquals(listOf(second.id, created.id, first.id), saved.map { it.id })
        assertEquals(listOf(3L, 1L, 7L), saved.map { it.revision })
        assertEquals(listOf(0, 1, 2), saved.map { it.position })
        assertEquals(false, saved.first().enabled)
        store.replaceMetadataAddons(listOf(first))
        store.replaceMetadataAddons(listOf(first.copy(name = "Renamed metadata")))
        assertEquals(7L, store.metadataAddons().single().revision)
        store.replaceSearchAddons(emptyList())
        assertTrue(store.searchAddons().isEmpty())
        val revision = store.settings()!!.configurationRevision
        val updatedManifest = manifest.copy(name = "Backfilled")
        assertTrue(store.replaceAddonManifest(first.id, 7, updatedManifest))
        assertEquals(updatedManifest, store.metadataAddons().single().manifest)
        assertEquals(7L, store.metadataAddons().single().revision)
        assertEquals(revision, store.settings()?.configurationRevision)
        assertEquals(false, store.replaceAddonManifest(UUID.randomUUID(), 7, manifest))
        assertEquals(false, store.replaceAddonManifest(first.id, 6, manifest))
        assertEquals(updatedManifest, store.metadataAddons().single().manifest)
        assertEquals(revision, store.settings()?.configurationRevision)
    }

    @Test
    fun `search catalog preferences merge by key, reject non-searchable catalogs and are pruned with their source`() {
        val manifest =
            AddonManifest(
                "fixture",
                "Fixture",
                listOf("movie"),
                listOf(AddonResource("catalog", listOf("movie"), emptyList())),
                listOf(
                    AddonCatalog("search", "movie", "Search", true, emptyList()),
                    AddonCatalog("popular", "movie", "Popular", false, emptyList()),
                ),
            )
        val search = AddonConfiguration(UUID.randomUUID(), 2, "https://search/manifest.json", manifest)
        val preference = SearchCatalogPreference(CatalogKey(search.id, "movie", "search"), listed = false, global = true)
        val previousSearch = store.searchAddons()

        try {
            store.replaceSearchAddons(previousSearch + search)
            store.saveCatalogLayout(emptyList(), listOf(preference))
            assertEquals(preference, store.searchCatalogLayout().single { it.key.addonId == search.id })

            store.saveCatalogLayout(emptyList(), listOf(preference.copy(global = false)))
            assertEquals(preference.copy(global = false), store.searchCatalogLayout().single { it.key.addonId == search.id })
            assertFailsWith<IllegalArgumentException> {
                store.saveCatalogLayout(emptyList(), listOf(preference.copy(key = CatalogKey(search.id, "movie", "popular"))))
            }

            store.replaceSearchAddons(previousSearch)
            assertTrue(store.searchCatalogLayout().none { it.key.addonId == search.id })
        } finally {
            store.replaceSearchAddons(previousSearch)
        }
    }

    @Test
    fun `catalog layout survives disabling a source and removes hidden preferences on deletion`() {
        val manifest =
            AddonManifest(
                "fixture",
                "Fixture",
                listOf("movie"),
                listOf(AddonResource("catalog", listOf("movie"), emptyList())),
                listOf(AddonCatalog("popular", "movie", "Popular", false, emptyList())),
            )
        val metadata = AddonConfiguration(UUID.randomUUID(), 7, "https://metadata/manifest.json", manifest)
        val search = AddonConfiguration(UUID.randomUUID(), 2, "https://search/manifest.json", manifest)
        val hidden = CatalogPreference(CatalogKey(search.id, "movie", "popular"), false)
        val visible = CatalogPreference(CatalogKey(metadata.id, "movie", "popular"), true)
        val previousMetadata = store.metadataAddons()
        val previousSearch = store.searchAddons()

        try {
            store.replaceMetadataAddons(listOf(metadata))
            store.replaceSearchAddons(listOf(search))
            store.saveCatalogLayout(listOf(hidden, visible))
            assertEquals(listOf(hidden, visible), store.catalogLayout())

            store.replaceSearchAddons(listOf(search.copy(enabled = false)))
            store.saveCatalogLayout(listOf(visible.copy(visible = false)))
            assertEquals(listOf(hidden, visible.copy(visible = false)), store.catalogLayout())
            store.replaceSearchAddons(listOf(search))
            assertEquals(hidden, store.catalogLayout().first())

            store.replaceSearchAddons(emptyList())
            assertEquals(listOf(visible.copy(visible = false)), store.catalogLayout())
            assertFailsWith<IllegalArgumentException> { store.saveCatalogLayout(listOf(hidden, visible)) }
            assertEquals(listOf(visible.copy(visible = false)), store.catalogLayout())
        } finally {
            store.replaceSearchAddons(previousSearch)
            store.replaceMetadataAddons(previousMetadata)
        }
    }

    companion object {
        private val database = Files.createTempDirectory("settings-tabs-").resolve("configuration.db")

        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("application.database.path") { database.toString() }
        }
    }
}
