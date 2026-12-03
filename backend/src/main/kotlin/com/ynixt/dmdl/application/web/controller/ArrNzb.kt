package com.ynixt.dmdl.application.web.controller

import java.util.UUID

internal object ArrNzb {
    const val MAX_BYTES = 4096L
    private val reference = Regex("""<meta type="dmdl-submission">([0-9a-f-]{36})</meta>""")

    fun create(id: UUID): String =
        """
        <?xml version="1.0" encoding="UTF-8"?>
        <nzb xmlns="http://www.newzbin.com/DTD/2003/nzb">
          <head><meta type="dmdl-submission">$id</meta></head>
          <file poster="DMDL" date="0" subject="DMDL HTTP release">
            <groups><group>alt.binaries.misc</group></groups>
            <segments><segment bytes="1" number="1">$id@dmdl.invalid</segment></segments>
          </file>
        </nzb>
        """.trimIndent()

    // Only the byte-for-byte envelope we issued is accepted. No XML from the client is evaluated.
    fun reference(upload: ByteArray): UUID? {
        if (upload.size > MAX_BYTES) return null
        val body = upload.toString(Charsets.UTF_8)
        val id = arrUuid(reference.find(body)?.groupValues?.get(1)) ?: return null
        return id.takeIf { create(id).toByteArray(Charsets.UTF_8).contentEquals(upload) }
    }
}
