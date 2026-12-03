package com.ynixt.dmdl.domain.repository

import com.ynixt.dmdl.domain.model.ArrCategory
import com.ynixt.dmdl.domain.model.ArrJob
import com.ynixt.dmdl.domain.model.ArrRelease
import com.ynixt.dmdl.domain.model.ArrSubmission
import java.time.Instant
import java.util.UUID

interface ArrStore {
    fun issueTickets(
        releases: List<ArrRelease>,
        now: Instant,
    ): List<UUID>

    fun issueSubmission(
        ticket: UUID,
        now: Instant,
    ): UUID?

    fun submission(id: UUID): ArrSubmission?

    fun job(id: UUID): ArrJob?

    fun jobs(
        history: Boolean,
        category: ArrCategory?,
        start: Int,
        limit: Int,
    ): Pair<Int, List<ArrJob>>

    fun removeJob(id: UUID)
}
