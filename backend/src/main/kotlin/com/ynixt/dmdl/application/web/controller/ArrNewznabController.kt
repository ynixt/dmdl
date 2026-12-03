package com.ynixt.dmdl.application.web.controller

import com.ynixt.dmdl.application.config.ArrRoutes
import com.ynixt.dmdl.domain.gateway.ArrTitleRenderer
import com.ynixt.dmdl.domain.model.ArrCategory
import com.ynixt.dmdl.domain.model.ArrSearchQuery
import com.ynixt.dmdl.domain.model.ArrSettings
import com.ynixt.dmdl.domain.model.DEFAULT_ARR_TITLE_TEMPLATE
import com.ynixt.dmdl.domain.repository.ArrStore
import com.ynixt.dmdl.domain.repository.ConfigurationStore
import com.ynixt.dmdl.domain.service.ArrSearchService
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.util.MultiValueMap
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.io.StringWriter
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.UUID
import javax.xml.stream.XMLOutputFactory
import javax.xml.stream.XMLStreamWriter

@RestController
class ArrNewznabController(
    private val configuration: ConfigurationStore,
    private val search: ArrSearchService,
    private val store: ArrStore,
    private val titleRenderer: ArrTitleRenderer,
) {
    private val defaultTitle = checkNotNull(titleRenderer.compile(DEFAULT_ARR_TITLE_TEMPLATE))

    @GetMapping(ArrRoutes.NEWZNAB_PATH)
    fun index(
        @RequestParam params: MultiValueMap<String, String>,
    ): ResponseEntity<String> {
        return try {
            val settings = configuration.arrSettings()
            if (!settings.enabled) return error(404, 106, "Indexer unavailable")
            val operation = params.getFirst("t").orEmpty().lowercase()
            when {
                operation == "get" -> enclosure(params.getFirst("id"))
                !settings.authorizes(params.getFirst("apikey")) -> error(401, 100, "Incorrect user credentials")
                operation == "caps" -> response(caps())
                operation in SEARCH_OPERATIONS -> search(operation, params, settings)
                else -> error(400, 202, "Unsupported function")
            }
        } catch (_: Exception) {
            error(500, 900, "The indexer could not complete the request")
        }
    }

    private fun enclosure(id: String?): ResponseEntity<String> {
        if (id == VALIDATION_ENTRY) return error(404, 300, "Validation entry cannot be downloaded")
        val ticket = arrUuid(id) ?: return error(401, 100, "Invalid or expired NZB ticket")
        val submission = store.issueSubmission(ticket, Instant.now()) ?: return error(401, 100, "Invalid or expired NZB ticket")
        return response(ArrNzb.create(submission), type = NZB)
    }

    private fun search(
        operation: String,
        params: MultiValueMap<String, String>,
        settings: ArrSettings,
    ): ResponseEntity<String> {
        val baseUrl = settings.baseUrl
        val rawOffset = params.getFirst("offset")
        val rawLimit = params.getFirst("limit")
        val offset = rawOffset?.toIntOrNull() ?: 0
        val limit = rawLimit?.toIntOrNull() ?: 100
        if (offset < 0 || limit !in 1..100 || (rawOffset != null && rawOffset.toIntOrNull() == null) ||
            (rawLimit != null && rawLimit.toIntOrNull() == null)
        ) {
            return error(400, 201, "Invalid paging parameter")
        }
        val requested =
            params
                .getFirst(
                    "cat",
                ).orEmpty()
                .split(',')
                .filter(String::isNotBlank)
                .mapNotNull { it.trim().toIntOrNull() }
                .toSet()
        val suppliedCategories = !params.getFirst("cat").isNullOrBlank()
        val selectedCategories =
            ArrCategory.entries.filter { category ->
                (!suppliedCategories || requested.any(category::includes)) &&
                    (operation == "search" || (operation == "movie") == (category == ArrCategory.MOVIES))
            }
        val q = params.getFirst("q")?.trim()?.takeIf(String::isNotEmpty)
        if (q != null && q.length > 250) return error(400, 201, "Invalid search query")
        if (q == null && SEARCH_FILTERS.none { !params.getFirst(it).isNullOrBlank() }) {
            val now = Instant.now()
            val validation =
                selectedCategories.map { category ->
                    val code = requested.firstOrNull(category::includes) ?: category.code
                    Item(
                        "dmdl-validation-${category.label}",
                        "DMDL-Indexer-Validation-Entry-${category.label}",
                        enclosureUrl(baseUrl, VALIDATION_ENTRY),
                        1,
                        code,
                        now,
                    )
                }
            return response(feed(offset, validation.size, validation.drop(offset).take(limit)))
        }
        val category = if (operation == "tvsearch") ArrCategory.TV else ArrCategory.MOVIES
        if (category !in selectedCategories) return response(feed(offset, 0, emptyList()))
        val season = params.getFirst("season")?.toIntOrNull()
        val rawEpisode = params.getFirst("ep")
        val episode = rawEpisode?.toIntOrNull()
        if (category == ArrCategory.TV &&
            (season == null || season !in 0..999 || (rawEpisode != null && (episode == null || episode !in 1..9999)))
        ) {
            return response(feed(offset, 0, emptyList()))
        }
        val imdb =
            params
                .getFirst("imdbid")
                ?.removePrefix("tt")
                ?.takeIf { it.matches(ID) }
                ?.let { "tt$it" }
        val namespace = if (category == ArrCategory.MOVIES) "tmdb" else "tvdb"
        val provider = params.getFirst("${namespace}id")?.takeIf { it.matches(ID) }?.let { "$namespace:$it" }
        if (imdb == null && provider == null && q == null) return response(feed(offset, 0, emptyList()))
        val matches =
            search.search(ArrSearchQuery(category, imdb, provider, q, season, episode)).filter {
                !suppliedCategories || category.code in requested || it.categoryCode in requested
            }
        val renderTitle =
            if (settings.titleTemplate ==
                DEFAULT_ARR_TITLE_TEMPLATE
            ) {
                defaultTitle
            } else {
                titleRenderer.compile(settings.titleTemplate) ?: defaultTitle
            }
        val positionWidth = matches.size.toString().length
        val page =
            matches.drop(offset).take(limit).mapIndexed { index, result ->
                val position = (offset + index + 1).toString().padStart(positionWidth, '0')
                result.copy(release = result.release.copy(title = renderTitle(result.titleContext, position)))
            }
        val tickets = store.issueTickets(page.map { it.release }, Instant.now())
        val items =
            page.zip(tickets).map { (result, ticket) ->
                val release = result.release
                Item(
                    release.guid(),
                    release.title,
                    enclosureUrl(baseUrl, ticket.toString()),
                    release.bytes,
                    result.categoryCode,
                    result.publishedAt,
                    release.content.identity.mappedIds,
                )
            }
        return response(feed(offset, matches.size, items))
    }

    private fun enclosureUrl(
        baseUrl: String,
        id: String,
    ): String = "$baseUrl${ArrRoutes.NEWZNAB_PATH}?t=get&id=$id"

    private fun caps(): String =
        arrXml {
            writeStartElement("caps")
            writeEmptyElement("server")
            writeAttribute("title", "DMDL")
            writeEmptyElement("limits")
            writeAttribute("max", "100")
            writeAttribute("default", "100")
            writeStartElement("searching")
            capability("search", "q")
            capability("tv-search", "q,imdbid,tvdbid,season,ep")
            capability("movie-search", "q,imdbid,tmdbid")
            writeEndElement()
            writeStartElement("categories")
            for (category in ArrCategory.entries) {
                writeStartElement("category")
                writeAttribute("id", category.code.toString())
                writeAttribute("name", if (category == ArrCategory.MOVIES) "Movies" else "TV")
                for ((suffix, name) in listOf(30 to "SD", 40 to "HD", 45 to "UHD")) {
                    writeEmptyElement("subcat")
                    writeAttribute("id", (category.code + suffix).toString())
                    writeAttribute("name", name)
                }
                writeEndElement()
            }
            writeEndElement()
            writeEndElement()
        }

    private fun feed(
        offset: Int,
        total: Int,
        items: List<Item>,
    ): String =
        arrXml {
            writeStartElement("rss")
            writeAttribute("version", "2.0")
            writeNamespace("newznab", NEWZNAB_NS)
            writeStartElement("channel")
            arrElement("title", "DMDL")
            arrElement("description", "DMDL HTTP releases")
            writeEmptyElement("newznab", "response", NEWZNAB_NS)
            writeAttribute("offset", offset.toString())
            writeAttribute("total", total.toString())
            for (item in items) {
                writeStartElement("item")
                arrElement("title", item.title)
                writeStartElement("guid")
                writeAttribute("isPermaLink", "false")
                writeCharacters(item.guid)
                writeEndElement()
                arrElement("link", item.enclosure)
                arrElement("pubDate", DateTimeFormatter.RFC_1123_DATE_TIME.format(item.publishedAt.atOffset(ZoneOffset.UTC)))
                writeEmptyElement("enclosure")
                writeAttribute("url", item.enclosure)
                writeAttribute("length", item.bytes.toString())
                writeAttribute("type", NZB.toString())
                newznabAttribute("size", item.bytes.toString())
                newznabAttribute("category", item.category.toString())
                item.ids["imdb"]?.removePrefix("tt")?.let { newznabAttribute("imdb", it) }
                item.ids["tmdb"]?.let { newznabAttribute("tmdbid", it) }
                item.ids["tvdb"]?.let { newznabAttribute("tvdbid", it) }
                writeEndElement()
            }
            writeEndElement()
            writeEndElement()
        }

    private fun error(
        status: Int,
        code: Int,
        message: String,
    ): ResponseEntity<String> =
        response(
            arrXml {
                writeEmptyElement("error")
                writeAttribute("code", code.toString())
                writeAttribute("description", message)
            },
            status,
        )

    private fun response(
        body: String,
        status: Int = 200,
        type: MediaType = MediaType.APPLICATION_XML,
    ): ResponseEntity<String> =
        ResponseEntity
            .status(status)
            .header("Cache-Control", "no-store")
            .contentType(MediaType(type, Charsets.UTF_8))
            .body(body)

    private fun XMLStreamWriter.capability(
        element: String,
        params: String,
    ) {
        writeEmptyElement(element)
        writeAttribute("available", "yes")
        writeAttribute("supportedParams", params)
    }

    private fun XMLStreamWriter.newznabAttribute(
        name: String,
        value: String,
    ) {
        writeEmptyElement("newznab", "attr", NEWZNAB_NS)
        writeAttribute("name", name)
        writeAttribute("value", value)
    }

    private data class Item(
        val guid: String,
        val title: String,
        val enclosure: String,
        val bytes: Long,
        val category: Int,
        val publishedAt: Instant,
        val ids: Map<String, String> = emptyMap(),
    )

    companion object {
        private val ID = Regex("[0-9]{1,20}")
        private val SEARCH_OPERATIONS = setOf("search", "movie", "tvsearch")
        private val SEARCH_FILTERS = setOf("imdbid", "tmdbid", "tvdbid", "season", "ep")
        private val NZB = MediaType.parseMediaType("application/x-nzb")
        private const val NEWZNAB_NS = "http://www.newznab.com/DTD/2010/feeds/attributes/"
        private const val VALIDATION_ENTRY = "validation"
    }
}

internal fun arrUuid(value: String?): UUID? = value?.takeIf { it.length == 36 }?.let { runCatching { UUID.fromString(it) }.getOrNull() }

internal fun arrXml(write: XMLStreamWriter.() -> Unit): String {
    val output = StringWriter()
    val xml = XMLOutputFactory.newDefaultFactory().createXMLStreamWriter(output)
    try {
        xml.writeStartDocument("UTF-8", "1.0")
        xml.write()
        xml.writeEndDocument()
    } finally {
        xml.close()
    }
    return output.toString()
}

internal fun XMLStreamWriter.arrElement(
    name: String,
    value: String,
) {
    writeStartElement(name)
    writeCharacters(value)
    writeEndElement()
}
