package com.ynixt.dmdl.resource.gateway.arr

import com.samskivert.mustache.BasicCollector
import com.samskivert.mustache.Escapers
import com.samskivert.mustache.Mustache
import com.samskivert.mustache.MustacheException
import com.ynixt.dmdl.domain.gateway.ArrTitleRenderer
import com.ynixt.dmdl.domain.model.ArrTitleContext
import org.springframework.stereotype.Component
import java.util.concurrent.ConcurrentHashMap

@Component
class MustacheArrTitleRenderer : ArrTitleRenderer {
    private val collector =
        object : BasicCollector() {
            override fun <K, V> createFetcherCache(): MutableMap<K, V> = ConcurrentHashMap()
        }

    private val compiler =
        Mustache
            .compiler()
            .withCollector(collector)
            .withEscaper(Escapers.NONE)
            .emptyStringIsFalse(true)

    override fun compile(template: String): ((ArrTitleContext, String) -> String)? {
        if (template.length > MAX_TEMPLATE_LENGTH) return null
        val compiled =
            try {
                compiler.compile(template)
            } catch (_: MustacheException) {
                return null
            }
        val validator = TitleTemplateValidator()
        compiled.visit(validator)
        if (!validator.valid || !validator.includesRelease) return null

        return { context, releasePosition ->
            val title =
                compiled.execute(
                    mapOf(
                        "release" to context.release,
                        "releasePosition" to releasePosition,
                        "addon" to context.addon,
                        "upstreamAddon" to (context.upstreamAddon ?: context.addon),
                        "debrid" to context.debrid.orEmpty(),
                        "source" to (context.debrid ?: context.upstreamAddon ?: context.addon),
                        "seeds" to context.seeds?.toString().orEmpty(),
                        "hasSeeds" to (context.seeds != null),
                        "cached" to context.cached,
                    ),
                )
            // Newznab titles are plain text on one line.
            title
                .replace(WHITESPACE, " ")
                .trim()
                .take(MAX_TITLE_LENGTH)
                .trimEnd(Char::isHighSurrogate)
                .ifBlank { context.release }
        }
    }

    private class TitleTemplateValidator : Mustache.Visitor {
        var valid = true
            private set
        var includesRelease = false
            private set

        override fun visitText(text: String) = Unit

        override fun visitVariable(name: String) {
            if (name == "release") includesRelease = true
            if (name !in FIELDS) valid = false
        }

        override fun visitSection(name: String): Boolean {
            if (name !in FIELDS) valid = false
            return valid
        }

        override fun visitInvertedSection(name: String): Boolean = visitSection(name)

        override fun visitInclude(name: String): Boolean = rejectPartial()

        override fun visitParent(name: String): Boolean = rejectPartial()

        private fun rejectPartial(): Boolean {
            valid = false
            return false
        }
    }

    private companion object {
        const val MAX_TEMPLATE_LENGTH = 4000
        const val MAX_TITLE_LENGTH = 1024
        val WHITESPACE = Regex("[\\p{Z}\\p{Cc}]+")
        val FIELDS = setOf("release", "releasePosition", "addon", "upstreamAddon", "debrid", "source", "seeds", "hasSeeds", "cached", ".")
    }
}
