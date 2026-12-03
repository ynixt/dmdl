package com.ynixt.dmdl.resource.persistence.service

import com.ynixt.dmdl.domain.model.ArrCategory
import com.ynixt.dmdl.domain.model.ArrJob
import com.ynixt.dmdl.domain.model.ArrRelease
import com.ynixt.dmdl.domain.model.ArrSubmission
import com.ynixt.dmdl.domain.repository.ArrStore
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Repository
import org.springframework.transaction.support.TransactionTemplate
import tools.jackson.databind.ObjectMapper
import java.sql.ResultSet
import java.time.Duration
import java.time.Instant
import java.util.UUID

@Repository
class SqliteArrStore(
    private val jdbc: JdbcTemplate,
    transaction: TransactionTemplate,
    private val json: ObjectMapper,
) : ArrStore {
    private val writes = BoundedSqliteWrites(transaction)

    override fun issueTickets(
        releases: List<ArrRelease>,
        now: Instant,
    ): List<UUID> {
        if (releases.isEmpty()) return emptyList()
        val expiresAt = now.plus(TICKET_LIFETIME).epochSecond
        val tickets = releases.map { UUID.randomUUID() to json.writeValueAsString(it) }
        writes.run {
            jdbc.update("DELETE FROM arr_release_ticket WHERE expires_at <= ?", now.epochSecond)
            jdbc.update("DELETE FROM arr_submission WHERE request_id IS NULL AND expires_at <= ?", now.epochSecond)
            jdbc.batchUpdate(
                "INSERT INTO arr_release_ticket (id, release_json, expires_at) VALUES (?, ?, ?)",
                tickets.map { (id, release) -> arrayOf<Any>(id.toString(), release, expiresAt) },
            )
        }
        return tickets.map { it.first }
    }

    override fun issueSubmission(
        ticket: UUID,
        now: Instant,
    ): UUID? {
        val id = UUID.randomUUID()
        return writes.run {
            val inserted =
                jdbc.update(
                    """
                    INSERT INTO arr_submission (id, release_json, expires_at)
                    SELECT ?, release_json, ? FROM arr_release_ticket WHERE id = ? AND expires_at > ?
                    """.trimIndent(),
                    id.toString(),
                    now.plus(SUBMISSION_LIFETIME).epochSecond,
                    ticket.toString(),
                    now.epochSecond,
                )
            id.takeIf { inserted == 1 }
        }
    }

    override fun submission(id: UUID): ArrSubmission? =
        jdbc
            .query(
                "SELECT release_json, expires_at, request_id FROM arr_submission WHERE id = ?",
                { row, _ ->
                    ArrSubmission(
                        json.readValue(row.getString("release_json"), ArrRelease::class.java),
                        row.getLong("expires_at"),
                        row.getString("request_id")?.let(UUID::fromString),
                    )
                },
                id.toString(),
            ).singleOrNull()

    override fun job(id: UUID): ArrJob? =
        jdbc
            .query(
                "SELECT $JOB_COLUMNS FROM arr_submission s WHERE s.request_id = ?",
                { row, _ -> job(row) },
                id.toString(),
            ).singleOrNull()

    override fun jobs(
        history: Boolean,
        category: ArrCategory?,
        start: Int,
        limit: Int,
    ): Pair<Int, List<ArrJob>> {
        val states = if (history) "IN" else "NOT IN"
        val scope =
            """
            FROM arr_submission s JOIN download_request d ON d.id = s.request_id
            WHERE s.removed = 0 AND d.state $states ('COMPLETED', 'FAILED', 'CANCELLED')
              AND (? IS NULL OR json_extract(s.release_json, '$.category') = ?)
            """.trimIndent()
        val count = jdbc.queryForObject("SELECT count(*) $scope", Int::class.java, category?.name, category?.name) ?: 0
        val jobs =
            jdbc.query(
                "SELECT $JOB_COLUMNS $scope ORDER BY d.updated_at DESC, d.id LIMIT ? OFFSET ?",
                { row, _ -> job(row) },
                category?.name,
                category?.name,
                limit,
                start,
            )
        return count to jobs
    }

    override fun removeJob(id: UUID) {
        writes.run {
            jdbc.update("UPDATE arr_submission SET removed = 1 WHERE request_id = ?", id.toString())
        }
    }

    private fun job(row: ResultSet): ArrJob =
        ArrJob(
            UUID.fromString(row.getString("request_id")),
            row.getString("title"),
            ArrCategory.valueOf(row.getString("category")),
            row.getLong("bytes"),
            row.getBoolean("removed"),
        )

    companion object {
        private val TICKET_LIFETIME = Duration.ofHours(4)
        private val SUBMISSION_LIFETIME = Duration.ofHours(1)
        private const val JOB_COLUMNS = """
            s.request_id, s.removed, json_extract(s.release_json, '$.title') AS title,
            json_extract(s.release_json, '$.category') AS category, json_extract(s.release_json, '$.bytes') AS bytes
        """
    }
}
