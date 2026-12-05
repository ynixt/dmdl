package com.ynixt.dmdl.resource.persistence.repository

import com.ynixt.dmdl.resource.persistence.entity.ApplicationSettingsEntity
import com.ynixt.dmdl.resource.persistence.entity.CatalogLayoutEntity
import com.ynixt.dmdl.resource.persistence.entity.DownloadEventEntity
import com.ynixt.dmdl.resource.persistence.entity.DownloadRequestEntity
import com.ynixt.dmdl.resource.persistence.entity.MetadataAddonEntity
import com.ynixt.dmdl.resource.persistence.entity.SearchAddonEntity
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Modifying
import org.springframework.data.jpa.repository.Query

interface DownloadRequestRepository : JpaRepository<DownloadRequestEntity, String> {
    fun findAllByOrderByCreatedAtDesc(): List<DownloadRequestEntity>

    fun existsByProviderAndStateNotIn(
        provider: String,
        states: Collection<String>,
    ): Boolean
}

interface DownloadEventRepository : JpaRepository<DownloadEventEntity, String> {
    fun findAllByRequestIdOrderByOccurredAtAsc(requestId: String): List<DownloadEventEntity>
}

interface MetadataAddonRepository : JpaRepository<MetadataAddonEntity, String> {
    fun findAllByOrderByDisplayOrderAscIdAsc(): List<MetadataAddonEntity>

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("update MetadataAddonEntity m set m.manifestJson = :manifestJson where m.id = :id and m.revision = :revision")
    fun replaceManifest(
        id: String,
        revision: Long,
        manifestJson: String,
    ): Int
}

interface SearchAddonRepository : JpaRepository<SearchAddonEntity, String> {
    fun findAllByOrderByDisplayOrderAscIdAsc(): List<SearchAddonEntity>

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("update SearchAddonEntity a set a.manifestJson = :manifestJson where a.id = :id and a.revision = :revision")
    fun replaceManifest(
        id: String,
        revision: Long,
        manifestJson: String,
    ): Int
}

interface CatalogLayoutRepository : JpaRepository<CatalogLayoutEntity, Int>

interface ApplicationSettingsRepository : JpaRepository<ApplicationSettingsEntity, Int> {
    @Modifying(flushAutomatically = true)
    @Query(
        value = "UPDATE application_settings SET password_hash = :newHash WHERE id = 1 AND password_hash = :expectedHash",
        nativeQuery = true,
    )
    fun replacePasswordHash(
        expectedHash: String,
        newHash: String,
    ): Int

    @Query(value = "SELECT arr_settings_json FROM application_settings WHERE id = 1", nativeQuery = true)
    fun arrSettingsJson(): String?

    @Modifying(flushAutomatically = true)
    @Query(value = "UPDATE application_settings SET arr_settings_json = :settings WHERE id = 1", nativeQuery = true)
    fun saveArrSettingsJson(settings: String): Int
}
