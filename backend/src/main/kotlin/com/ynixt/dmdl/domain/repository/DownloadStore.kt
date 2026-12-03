package com.ynixt.dmdl.domain.repository

import com.ynixt.dmdl.domain.model.DownloadEvent
import com.ynixt.dmdl.domain.model.DownloadRequest
import com.ynixt.dmdl.domain.model.DownloadState
import java.time.Instant
import java.util.UUID

interface DownloadStore {
    data class ReconciliationCandidate(
        val id: UUID,
        val generation: Long,
    )

    fun insert(request: DownloadRequest)

    /** Atomically consumes an Arr submission and inserts its download, or returns the job already bound to it. */
    fun insertForArr(
        submission: UUID,
        request: DownloadRequest,
        now: Instant,
    ): UUID?

    fun find(id: UUID): DownloadRequest?

    fun history(visibleOnly: Boolean = false): List<DownloadRequest>

    fun reconciliationCandidates(
        state: DownloadState,
        after: UUID?,
    ): List<ReconciliationCandidate>

    fun pausedTransfer(
        id: UUID,
        generation: Long,
    ): String?

    fun cleanupCandidates(after: UUID?): List<ReconciliationCandidate>

    fun findPendingCleanup(
        id: UUID,
        generation: Long,
    ): DownloadRequest?

    fun markCancelledCleanupPending(id: UUID)

    fun clearCompletedCleanup(
        id: UUID,
        generation: Long,
    )

    fun removeFinishedFromHistory(id: UUID?): Int

    fun events(id: UUID): List<DownloadEvent>

    fun reserveNext(owner: UUID): DownloadRequest?

    fun startOnce(
        id: UUID,
        generation: Long,
    ): Boolean

    fun checkpoint(request: DownloadRequest): Boolean

    fun changeState(
        id: UUID,
        generation: Long,
        state: DownloadState,
    ): DownloadRequest?

    fun recordCancellationCleanup(
        id: UUID,
        generation: Long,
        error: String?,
    ): Boolean

    fun recoverOwnership(
        id: UUID,
        generation: Long,
    ): Boolean
}
