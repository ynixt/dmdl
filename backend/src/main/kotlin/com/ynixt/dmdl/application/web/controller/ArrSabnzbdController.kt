package com.ynixt.dmdl.application.web.controller

import com.ynixt.dmdl.application.config.ArrRoutes
import com.ynixt.dmdl.domain.gateway.ArrDeliveryGateway
import com.ynixt.dmdl.domain.model.ArrCategory
import com.ynixt.dmdl.domain.model.ArrJob
import com.ynixt.dmdl.domain.model.DownloadControl
import com.ynixt.dmdl.domain.model.DownloadRequest
import com.ynixt.dmdl.domain.model.DownloadState
import com.ynixt.dmdl.domain.repository.ArrStore
import com.ynixt.dmdl.domain.repository.ConfigurationStore
import com.ynixt.dmdl.domain.service.DownloadService
import jakarta.servlet.http.HttpServletRequest
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.multipart.MultipartException
import org.springframework.web.multipart.MultipartHttpServletRequest
import java.time.Duration
import java.time.Instant
import kotlin.math.roundToInt

@RestController
class ArrSabnzbdController(
    private val configuration: ConfigurationStore,
    private val downloads: DownloadService,
    private val store: ArrStore,
    private val delivery: ArrDeliveryGateway,
) {
    @GetMapping(ArrRoutes.SABNZBD_PATH)
    fun api(request: HttpServletRequest): ResponseEntity<Map<String, Any?>> =
        authorized(request) {
            when (request.getParameter("mode")) {
                "version" -> {
                    ok("version" to "4.5.0")
                }

                "get_config" -> {
                    config()
                }

                "fullstatus" -> {
                    ok("status" to mapOf("completedir" to delivery.root.toString()))
                }

                "queue", "history" -> {
                    val history = request.getParameter("mode") == "history"
                    when (request.getParameter("name")) {
                        "delete" -> delete(request, history)
                        null -> list(request, history)
                        else -> error(400, "Unsupported queue or history operation")
                    }
                }

                else -> {
                    error(400, "Unsupported SABnzbd mode")
                }
            }
        }

    @PostMapping(ArrRoutes.SABNZBD_PATH, consumes = [MediaType.MULTIPART_FORM_DATA_VALUE])
    fun add(request: MultipartHttpServletRequest): ResponseEntity<Map<String, Any?>> =
        authorized(request) {
            if (request.getParameter("mode") != "addfile") return@authorized error(400, "Unsupported SABnzbd mode")
            val category = category(request.getParameter("cat")) ?: return@authorized error(400, "Unknown category")
            val file = request.multiFileMap["name"]?.singleOrNull()
            if (file == null || file.isEmpty || file.size > ArrNzb.MAX_BYTES) return@authorized error(400, "Invalid DMDL NZB")
            val reference = ArrNzb.reference(file.bytes) ?: return@authorized error(400, "Invalid DMDL NZB")
            val submission = store.submission(reference) ?: return@authorized error(400, "Unknown or expired DMDL NZB")
            if (submission.release.category != category) return@authorized error(400, "Incorrect category for this release")
            if (submission.jobId == null && submission.expiresAt <= Instant.now().epochSecond) {
                return@authorized error(400, "Unknown or expired DMDL NZB")
            }
            val id =
                submission.jobId ?: try {
                    downloads.submitArr(reference, submission.release)
                } catch (_: Exception) {
                    store.submission(reference)?.jobId
                        ?: return@authorized error(409, "Release could not be queued. Search again and check the delivery directory.")
                }
            ok("status" to true, "nzo_ids" to listOf(id.toString()))
        }

    @ExceptionHandler(MultipartException::class)
    fun malformedUpload(): ResponseEntity<Map<String, Any?>> = error(400, "Invalid DMDL NZB upload")

    private fun config(): ResponseEntity<Map<String, Any?>> {
        ArrCategory.entries.forEach(delivery::prepare)
        val misc =
            mapOf(
                "complete_dir" to delivery.root.toString(),
                "tv_categories" to emptyList<String>(),
                "movie_categories" to emptyList<String>(),
                "date_categories" to emptyList<String>(),
                "enable_tv_sorting" to false,
                "enable_movie_sorting" to false,
                "enable_date_sorting" to false,
                "pre_check" to false,
                "history_retention" to "",
                "history_retention_option" to "",
                "history_retention_number" to 0,
            )
        return ok(
            "config" to
                mapOf(
                    "misc" to misc,
                    "categories" to
                        ArrCategory.entries.map {
                            mapOf(
                                "name" to it.label,
                                "dir" to it.label,
                                "priority" to 0,
                                "pp" to "",
                                "script" to "",
                            )
                        },
                    "servers" to emptyList<String>(),
                    "sorters" to emptyList<String>(),
                ),
        )
    }

    private fun list(
        request: HttpServletRequest,
        history: Boolean,
    ): ResponseEntity<Map<String, Any?>> {
        val name = request.getParameter("category")?.takeIf(String::isNotBlank)
        val category = category(name)
        if (name != null && category == null) return error(400, "Unknown category")
        val start = (request.getParameter("start")?.toIntOrNull() ?: 0).coerceAtLeast(0)
        val limit = (request.getParameter("limit")?.toIntOrNull() ?: 0).takeIf { it > 0 }?.coerceAtMost(1000) ?: 1000
        val (count, jobs) = store.jobs(history, category, start, limit)
        val slots =
            jobs.mapNotNull { job ->
                val download = downloads.find(job.id) ?: return@mapNotNull null
                if (download.state.isHistory() != history) return@mapNotNull null
                if (history) historySlot(job, download) else queueSlot(job, download)
            }
        val key = if (history) "history" else "queue"
        return ok(key to mapOf("paused" to false, "noofslots" to count, "slots" to slots, "my_home" to delivery.root.toString()))
    }

    private fun queueSlot(
        job: ArrJob,
        request: DownloadRequest,
    ): Map<String, Any> {
        val size = request.progress.totalBytes?.takeIf { it > 0 } ?: job.bytes
        val left = (size - request.progress.completedBytes).coerceIn(0, size)
        val speed = request.progress.speedBytesPerSecond
        val seconds = if (speed > 0) left / speed else 0
        val status =
            when (request.state) {
                DownloadState.PAUSED -> "Paused"
                DownloadState.TRANSFERRING, DownloadState.FINALIZING -> "Downloading"
                else -> "Queued"
            }
        return mapOf(
            "nzo_id" to job.id.toString(),
            "filename" to job.title,
            "cat" to job.category.label,
            "status" to status,
            "mb" to size / BYTES_PER_MEBIBYTE,
            "mbleft" to left / BYTES_PER_MEBIBYTE,
            "percentage" to ((size - left).toDouble() * 100 / size).roundToInt(),
            "timeleft" to "%d:%02d:%02d".format(seconds / 3600, seconds / 60 % 60, seconds % 60),
            "index" to 0,
            "priority" to "Normal",
        )
    }

    private fun historySlot(
        job: ArrJob,
        request: DownloadRequest,
    ): Map<String, Any> {
        val completed = request.state == DownloadState.COMPLETED && request.execution.finalPath != null
        // Arr clients match the history name before checking the delivered file.
        val importName = request.organization.deliveryFilename?.takeIf { completed }
        val seconds =
            request.startedAt
                ?.let { Duration.between(it, request.completedAt ?: request.updatedAt).seconds }
                ?.coerceIn(0, Int.MAX_VALUE.toLong()) ?: 0
        return mapOf(
            "nzo_id" to job.id.toString(),
            "name" to (importName ?: job.title),
            "nzb_name" to "${job.title}.nzb",
            "category" to job.category.label,
            "status" to if (completed) "Completed" else "Failed",
            "bytes" to (request.execution.outputSize ?: request.progress.totalBytes ?: job.bytes),
            "storage" to if (completed) requireNotNull(request.execution.finalPath) else "",
            "download_time" to seconds,
            "fail_message" to
                when {
                    completed -> ""
                    request.state == DownloadState.CANCELLED -> "Download cancelled"
                    else -> "DMDL could not complete the transfer or placement"
                },
        )
    }

    private fun delete(
        request: HttpServletRequest,
        history: Boolean,
    ): ResponseEntity<Map<String, Any?>> {
        val id = arrUuid(request.getParameter("value")) ?: return error(400, "Unknown Arr job")
        val job = store.job(id) ?: return error(404, "Unknown Arr job")
        if (job.removed) return ok("status" to true)
        val download = downloads.find(id) ?: return error(404, "Unknown Arr job")
        if (history) {
            if (!download.state.isHistory()) return error(409, "Download is active")
            if (request.getParameter("del_files") == "1" && download.state == DownloadState.COMPLETED) {
                delivery.delete(download, job.category)
            }
        } else if (download.state != DownloadState.CANCELLED) {
            if (download.state.isHistory()) return error(409, "Download is already in history")
            downloads.control(id, download.execution.generation, DownloadControl.CANCEL)
        }
        store.removeJob(id)
        return ok("status" to true)
    }

    private fun authorized(
        request: HttpServletRequest,
        action: () -> ResponseEntity<Map<String, Any?>>,
    ): ResponseEntity<Map<String, Any?>> {
        return try {
            val settings = configuration.arrSettings()
            if (!settings.enabled) return error(404, "Download client unavailable")
            if (!settings.authorizes(request.getParameter("apikey"))) return error(401, "API Key Incorrect")
            action()
        } catch (_: Exception) {
            error(409, "The download client could not complete the request")
        }
    }

    private fun category(value: String?): ArrCategory? = ArrCategory.entries.singleOrNull { it.label == value }

    private fun DownloadState.isHistory(): Boolean = this in setOf(DownloadState.COMPLETED, DownloadState.FAILED, DownloadState.CANCELLED)

    private fun ok(vararg fields: Pair<String, Any?>): ResponseEntity<Map<String, Any?>> = response(200, fields.toMap())

    private fun error(
        status: Int,
        message: String,
    ): ResponseEntity<Map<String, Any?>> = response(status, mapOf("status" to false, "error" to message))

    private fun response(
        status: Int,
        fields: Map<String, Any?>,
    ): ResponseEntity<Map<String, Any?>> =
        ResponseEntity
            .status(status)
            .header("Cache-Control", "no-store")
            .contentType(MediaType.APPLICATION_JSON)
            .body(fields)

    companion object {
        private const val BYTES_PER_MEBIBYTE = 1024.0 * 1024
    }
}
