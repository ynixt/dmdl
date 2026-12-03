package com.ynixt.dmdl.domain.service

import com.ynixt.dmdl.domain.model.ArrRelease
import com.ynixt.dmdl.domain.model.ContentSnapshot
import com.ynixt.dmdl.domain.model.DownloadControl
import com.ynixt.dmdl.domain.model.DownloadRequest
import com.ynixt.dmdl.domain.model.DownloadWakeUp
import com.ynixt.dmdl.domain.model.ReleaseSnapshot
import com.ynixt.dmdl.domain.model.SpeedSample
import java.util.UUID

interface DownloadService {
    fun history(): List<DownloadRequest>

    fun removeFinishedFromHistory(id: UUID? = null): Int

    fun find(id: UUID): DownloadRequest?

    /** Recorded speed samples oldest first, or null when the download does not exist. */
    fun speedHistory(id: UUID): List<SpeedSample>?

    fun submit(
        content: ContentSnapshot,
        release: ReleaseSnapshot,
        destinationId: UUID,
    ): DownloadRequest

    fun submitArr(
        submission: UUID,
        release: ArrRelease,
    ): UUID

    fun control(
        id: UUID,
        generation: Long,
        action: DownloadControl,
    ): DownloadRequest

    fun execute(message: DownloadWakeUp)

    fun reconcileStartup()

    fun drain()
}
