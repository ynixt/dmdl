package com.ynixt.dmdl.domain.model

import java.security.MessageDigest
import java.time.Instant
import java.util.HexFormat
import java.util.UUID

enum class ArrCategory(
    val label: String,
    val code: Int,
) {
    MOVIES("movies", 2000),
    TV("tv", 5000),
    ;

    fun includes(code: Int): Boolean = code in this.code until this.code + 1000
}

data class StreamFileHints(
    val filename: String? = null,
    val bytes: Long? = null,
    val requiresPlaybackSupport: Boolean = false,
    val publishedAt: String? = null,
    val releaseName: String? = null,
    val seeders: Long? = null,
    val upstreamAddonName: String? = null,
)

data class ArrRelease(
    val content: ContentSnapshot,
    val addonId: UUID,
    val addonRevision: Long,
    val referenceHash: String,
    val stableStreamKey: String?,
    val title: String,
    val category: ArrCategory,
    val bytes: Long,
    val deliveryTitle: String = title,
) {
    fun matchesAddon(release: ReleaseSnapshot): Boolean =
        addonId == release.provenance.addonId && addonRevision == release.provenance.addonRevision

    fun guid(): String =
        arrHash(
            listOf(
                content.identity.sourceId,
                content.identity.contentId,
                content.identity.videoId,
                addonId,
                stableStreamKey ?: referenceHash,
            ).joinToString("|"),
        )
}

data class ArrSubmission(
    val release: ArrRelease,
    val expiresAt: Long,
    val jobId: UUID?,
)

data class ArrJob(
    val id: UUID,
    val title: String,
    val category: ArrCategory,
    val bytes: Long,
    val removed: Boolean,
)

fun arrHash(value: String): String =
    HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.toByteArray(Charsets.UTF_8)))

fun ReleaseSnapshot.arrStreamKey(): String? =
    fileHints.filename?.takeIf(String::isNotBlank)?.let { filename ->
        arrHash(listOf(filename, title, fileHints.bytes, provenance.boundProvider).joinToString("|"))
    }

fun ReleaseSnapshot.isArrDownloadable(): Boolean =
    reference.type == ReleaseReferenceType.PROVIDER_HTTP && !fileHints.requiresPlaybackSupport

data class ArrSearchQuery(
    val category: ArrCategory,
    val imdbId: String?,
    val providerId: String?,
    val title: String?,
    val season: Int?,
    val episode: Int?,
)

data class ArrSearchResult(
    val release: ArrRelease,
    val publishedAt: Instant,
    val categoryCode: Int,
    val titleContext: ArrTitleContext,
)
