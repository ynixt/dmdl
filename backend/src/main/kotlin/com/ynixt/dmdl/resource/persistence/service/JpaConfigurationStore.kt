package com.ynixt.dmdl.resource.persistence.service

import com.ynixt.dmdl.domain.model.ARR_TITLE_POSITION_PREFIX
import com.ynixt.dmdl.domain.model.AddonConfiguration
import com.ynixt.dmdl.domain.model.AddonManifest
import com.ynixt.dmdl.domain.model.ApplicationSettings
import com.ynixt.dmdl.domain.model.Aria2TransferOptions
import com.ynixt.dmdl.domain.model.ArrSettings
import com.ynixt.dmdl.domain.model.ConfigurationConflict
import com.ynixt.dmdl.domain.model.DEFAULT_ARR_TITLE_TEMPLATE
import com.ynixt.dmdl.domain.model.DEFAULT_CACHED_ARR_TITLE
import com.ynixt.dmdl.domain.model.DEFAULT_UNCACHED_ARR_TITLE
import com.ynixt.dmdl.domain.model.FinalizationChecks
import com.ynixt.dmdl.domain.model.OrganizationSettings
import com.ynixt.dmdl.domain.model.PreparedSetup
import com.ynixt.dmdl.domain.model.StreamBadgeRules
import com.ynixt.dmdl.domain.repository.ConfigurationStore
import com.ynixt.dmdl.resource.persistence.entity.ApplicationSettingsEntity
import com.ynixt.dmdl.resource.persistence.entity.MetadataAddonEntity
import com.ynixt.dmdl.resource.persistence.entity.SearchAddonEntity
import com.ynixt.dmdl.resource.persistence.repository.ApplicationSettingsRepository
import com.ynixt.dmdl.resource.persistence.repository.MetadataAddonRepository
import com.ynixt.dmdl.resource.persistence.repository.SearchAddonRepository
import org.springframework.stereotype.Repository
import org.springframework.transaction.support.TransactionTemplate
import tools.jackson.databind.ObjectMapper
import java.time.Instant
import java.util.UUID

private val unnumberedDefaultTitle = DEFAULT_ARR_TITLE_TEMPLATE.replace(ARR_TITLE_POSITION_PREFIX, "")

private data class StoredArrSettings(
    val enabled: Boolean = false,
    val apiKey: String = "",
    val baseUrl: String = "",
    val titleTemplate: String? = null,
    val titles: LegacyArrTitleFormats? = null,
)

private data class LegacyArrTitleFormats(
    val cached: String = "⚡{{source}} - {{release}}",
    val uncached: String = "{{source}}[[ 👤 {{seeds}}]] - {{release}}",
) {
    fun toMustache(): String {
        val cached = normalize(cached)
        val uncached = normalize(uncached)
        val cachedBranch =
            when (cached) {
                "⚡{{source}} - {{release}}", "⚡{{addon}} ({{debrid}}) - {{release}}" -> DEFAULT_CACHED_ARR_TITLE
                else -> convert(cached)
            }
        val uncachedBranch =
            when (uncached) {
                "{{source}}[[ 👤 {{seeds}}]] - {{release}}",
                "{{addon}} ({{debrid}})[[ 👤 {{seeds}}]] {{release}}",
                "{{addon}} ({{debrid}})[[ 👤 {{seeds}}]] - {{release}}",
                -> DEFAULT_UNCACHED_ARR_TITLE

                else -> convert(uncached)
            }
        return "{{#cached}}\n$cachedBranch\n{{/cached}}\n{{^cached}}\n$uncachedBranch\n{{/cached}}"
    }

    private fun normalize(template: String): String =
        template
            .replace("{{provider}}", "{{addon}} ({{debrid}})")
            .replace("{{title}}", "{{release}}")
            .replace("{{peers}}", "[[ 👤 {{seeds}}]]")

    private fun convert(template: String): String =
        template
            .replace("{{addon}}", "{{upstreamAddon}}")
            .replace(OPTIONAL_DEBRID) { "{{#debrid}}${it.value}{{/debrid}}" }
            .replace(OPTIONAL_SEEDS) { "{{#hasSeeds}}${it.groupValues[1]}{{/hasSeeds}}" }

    private companion object {
        val OPTIONAL_DEBRID = Regex(""" *\(\{\{debrid}}\)""")
        val OPTIONAL_SEEDS = Regex("""\[\[([^\[\]]*\{\{seeds}}[^\[\]]*)]]""")
    }
}

@Repository
class JpaConfigurationStore(
    private val settingsRepository: ApplicationSettingsRepository,
    private val metadataRepository: MetadataAddonRepository,
    private val addons: SearchAddonRepository,
    private val json: ObjectMapper,
    transaction: TransactionTemplate,
) : ConfigurationStore {
    private val writes = BoundedSqliteWrites(transaction)

    override fun settings(): ApplicationSettings? =
        settingsRepository.findById(1).orElse(null)?.let {
            ApplicationSettings(
                it.username,
                it.passwordHash,
                it.locale,
                it.maxConcurrentDownloads,
                json.readValue(it.organizationJson, OrganizationSettings::class.java),
                json.readValue(it.transferOptionsJson, Aria2TransferOptions::class.java),
                it.onboardingCompleted,
                it.configurationRevision,
                it.setupSubmissionId?.let(UUID::fromString),
                it.setupFingerprint,
                it.streamBadgeJson ?: StreamBadgeRules.defaultJson,
                // Rows saved before the finalization checks existed read the defaults.
                it.finalizationJson?.let { value -> json.readValue(value, FinalizationChecks::class.java) } ?: FinalizationChecks(),
            )
        }

    override fun createAccount(settings: ApplicationSettings): Boolean =
        writes.run {
            if (settingsRepository.existsById(1)) return@run false
            saveSettingsRow(settings)
            settingsRepository.flush()
            true
        }

    override fun saveSettings(settings: ApplicationSettings) {
        writes.run { saveSettingsRow(settings) }
    }

    override fun replacePasswordHash(
        expectedHash: String,
        newHash: String,
    ): Boolean = writes.run { settingsRepository.replacePasswordHash(expectedHash, newHash) == 1 }

    override fun arrSettings(): ArrSettings =
        settingsRepository.arrSettingsJson()?.let {
            val saved = json.readValue(it, StoredArrSettings::class.java)
            ArrSettings(
                saved.enabled,
                saved.apiKey,
                saved.baseUrl,
                saved.titleTemplate?.takeUnless {
                    it == unnumberedDefaultTitle
                } ?: saved.titles?.toMustache() ?: DEFAULT_ARR_TITLE_TEMPLATE,
            )
        } ?: ArrSettings()

    override fun saveArrSettings(settings: ArrSettings) {
        writes.run { saveArrSettingsRow(settings) }
    }

    override fun completeSetup(setup: PreparedSetup) {
        writes.run {
            val current = requireNotNull(settings())
            if (current.setupSubmissionId == setup.submissionId) {
                if (current.setupFingerprint !=
                    setup.fingerprint
                ) {
                    throw ConfigurationConflict("Submission identifier was already used for different configuration")
                }
                return@run
            }
            if (current.onboardingCompleted || current.configurationRevision != setup.expectedRevision) {
                throw ConfigurationConflict("Configuration changed. Reload setup before submitting again")
            }
            saveMetadata(setup.metadata.copy(revision = (metadata()?.revision ?: 0) + 1))
            replaceSearchAddons(setup.search.map { it.copy(revision = 1) })
            saveSettingsRow(
                setup.settings.copy(
                    onboardingCompleted = true,
                    setupSubmissionId = setup.submissionId,
                    setupFingerprint = setup.fingerprint,
                ),
            )
            setup.arrSettings?.let(::saveArrSettingsRow)
            settingsRepository.flush()
        }
    }

    private fun saveArrSettingsRow(settings: ArrSettings) {
        check(settingsRepository.saveArrSettingsJson(json.writeValueAsString(settings)) == 1) { "Complete account registration first" }
    }

    private fun saveSettingsRow(settings: ApplicationSettings) {
        val now = Instant.now().toString()
        val current = settingsRepository.findById(1).orElse(null)
        val created = current?.createdAt ?: now
        settingsRepository.save(
            ApplicationSettingsEntity(
                1,
                settings.username,
                current?.passwordHash ?: settings.passwordHash,
                settings.locale,
                settings.maxConcurrentDownloads,
                settings.organization.revision,
                json.writeValueAsString(settings.organization),
                json.writeValueAsString(settings.transfer),
                settings.onboardingCompleted,
                created,
                now,
                (current?.configurationRevision ?: -1) + 1,
                settings.setupSubmissionId?.toString(),
                settings.setupFingerprint,
                settings.streamBadgeJson,
                json.writeValueAsString(settings.finalization),
            ),
        )
    }

    override fun metadata(): AddonConfiguration? =
        metadataRepository.findById(1).orElse(null)?.let {
            AddonConfiguration(
                UUID.fromString(it.id),
                it.revision,
                it.manifestUrl,
                json.readValue(it.manifestJson, AddonManifest::class.java),
                name = it.name,
            )
        }

    override fun saveMetadata(configuration: AddonConfiguration) {
        writes.run {
            metadataRepository.save(
                MetadataAddonEntity(
                    1,
                    configuration.id.toString(),
                    configuration.revision,
                    configuration.name,
                    configuration.manifestUrl,
                    json.writeValueAsString(configuration.manifest),
                ),
            )
            settings()?.let(::saveSettingsRow)
        }
    }

    override fun replaceMetadataManifest(
        id: UUID,
        revision: Long,
        manifest: AddonManifest,
    ): Boolean = writes.run { metadataRepository.replaceManifest(id.toString(), revision, json.writeValueAsString(manifest)) == 1 }

    override fun searchAddons(): List<AddonConfiguration> =
        addons.findAllByOrderByDisplayOrderAscIdAsc().map {
            AddonConfiguration(
                UUID.fromString(it.id),
                it.revision,
                it.manifestUrl,
                json.readValue(it.manifestJson, AddonManifest::class.java),
                it.enabled,
                it.displayOrder,
                it.name,
            )
        }

    override fun replaceSearchAddons(configurations: List<AddonConfiguration>) {
        writes.run {
            val ids = configurations.map { it.id.toString() }.toSet()
            addons.findAll().filter { it.id !in ids }.forEach(addons::delete)
            configurations.forEachIndexed { position, configuration ->
                addons.save(
                    SearchAddonEntity(
                        configuration.id.toString(),
                        configuration.revision,
                        configuration.name,
                        configuration.manifestUrl,
                        json.writeValueAsString(configuration.manifest),
                        configuration.enabled,
                        position,
                    ),
                )
            }
            settings()?.let(::saveSettingsRow)
        }
    }
}
