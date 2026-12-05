package com.ynixt.dmdl.domain.repository

import com.ynixt.dmdl.domain.model.AddonConfiguration
import com.ynixt.dmdl.domain.model.AddonManifest
import com.ynixt.dmdl.domain.model.ApplicationSettings
import com.ynixt.dmdl.domain.model.ArrSettings
import com.ynixt.dmdl.domain.model.CatalogPreference
import com.ynixt.dmdl.domain.model.PreparedSetup
import com.ynixt.dmdl.domain.model.SearchCatalogPreference
import java.util.UUID

interface ConfigurationStore {
    fun settings(): ApplicationSettings?

    fun createAccount(settings: ApplicationSettings): Boolean

    fun saveSettings(settings: ApplicationSettings)

    fun replacePasswordHash(
        expectedHash: String,
        newHash: String,
    ): Boolean

    fun arrSettings(): ArrSettings

    fun saveArrSettings(settings: ArrSettings)

    fun completeSetup(setup: PreparedSetup)

    fun metadataAddons(): List<AddonConfiguration>

    fun replaceMetadataAddons(configurations: List<AddonConfiguration>)

    fun replaceAddonManifest(
        id: UUID,
        revision: Long,
        manifest: AddonManifest,
    ): Boolean

    fun searchAddons(): List<AddonConfiguration>

    fun replaceSearchAddons(configurations: List<AddonConfiguration>)

    fun catalogLayout(): List<CatalogPreference>

    fun searchCatalogLayout(): List<SearchCatalogPreference>

    /** Saves browse order/visibility and merges [search] into the stored search preferences by key. */
    fun saveCatalogLayout(
        preferences: List<CatalogPreference>,
        search: List<SearchCatalogPreference> = emptyList(),
    )
}
