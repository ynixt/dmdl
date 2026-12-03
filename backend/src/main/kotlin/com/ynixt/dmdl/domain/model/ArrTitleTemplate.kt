package com.ynixt.dmdl.domain.model

private const val RELEASE_SOURCE = "{{upstreamAddon}}{{#debrid}} ({{debrid}}){{/debrid}}"
internal const val ARR_TITLE_POSITION_PREFIX = "#{{releasePosition}} "
internal const val DEFAULT_CACHED_ARR_TITLE = "${ARR_TITLE_POSITION_PREFIX}⚡$RELEASE_SOURCE - {{release}}"
internal const val DEFAULT_UNCACHED_ARR_TITLE =
    "$ARR_TITLE_POSITION_PREFIX$RELEASE_SOURCE{{#hasSeeds}} 👤 {{seeds}}{{/hasSeeds}} - {{release}}"
const val DEFAULT_ARR_TITLE_TEMPLATE =
    "{{#cached}}\n$DEFAULT_CACHED_ARR_TITLE\n{{/cached}}\n{{^cached}}\n$DEFAULT_UNCACHED_ARR_TITLE\n{{/cached}}"

data class ArrTitleContext(
    val release: String,
    val addon: String,
    val upstreamAddon: String?,
    val debrid: String?,
    val seeds: Long?,
    val cached: Boolean,
)
