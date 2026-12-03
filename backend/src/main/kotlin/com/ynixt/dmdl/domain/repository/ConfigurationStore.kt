package com.ynixt.dmdl.domain.repository

import com.ynixt.dmdl.domain.model.AddonConfiguration
import com.ynixt.dmdl.domain.model.AddonManifest
import com.ynixt.dmdl.domain.model.ApplicationSettings
import com.ynixt.dmdl.domain.model.ArrSettings
import com.ynixt.dmdl.domain.model.PreparedSetup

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

    fun metadata(): AddonConfiguration?

    fun saveMetadata(configuration: AddonConfiguration)

    fun replaceMetadataManifest(
        id: java.util.UUID,
        revision: Long,
        manifest: AddonManifest,
    ): Boolean

    fun searchAddons(): List<AddonConfiguration>

    fun replaceSearchAddons(configurations: List<AddonConfiguration>)
}
