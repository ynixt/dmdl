package com.ynixt.dmdl.domain.gateway

import com.ynixt.dmdl.domain.model.ArrCategory
import com.ynixt.dmdl.domain.model.DownloadRequest
import java.nio.file.Path

interface ArrDeliveryGateway {
    val root: Path

    fun prepare(category: ArrCategory): Path

    fun delete(
        request: DownloadRequest,
        category: ArrCategory,
    )
}
