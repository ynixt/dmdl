package com.ynixt.dmdl.application.web.controller

import com.ynixt.dmdl.application.config.SecurityConfig
import com.ynixt.dmdl.domain.model.LogPage
import com.ynixt.dmdl.domain.model.LogSource
import com.ynixt.dmdl.domain.repository.ConfigurationStore
import com.ynixt.dmdl.domain.repository.WebhookDeliveryStore
import com.ynixt.dmdl.domain.service.ApplicationLogs
import com.ynixt.dmdl.domain.service.DownloadService
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpSession
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity
import org.springframework.security.core.authority.SimpleGrantedAuthority
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.web.context.HttpSessionSecurityContextRepository
import org.springframework.session.MapSession
import org.springframework.session.MapSessionRepository
import org.springframework.session.events.SessionDeletedEvent
import org.springframework.test.context.bean.override.mockito.MockitoBean
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.MvcResult
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.header
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.request
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import kotlin.test.assertFalse
import kotlin.test.assertTrue

@WebMvcTest(LiveEventsController::class)
@Import(SecurityConfig::class, LogsSecurityTest.Sessions::class)
@EnableWebSecurity
class LiveEventsSecurityTest {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var controller: LiveEventsController

    @Autowired lateinit var sessions: MapSessionRepository

    @MockitoBean lateinit var store: ConfigurationStore

    @MockitoBean lateinit var downloads: DownloadService

    @MockitoBean lateinit var deliveries: WebhookDeliveryStore

    @MockitoBean lateinit var logs: ApplicationLogs

    @Test
    fun `stream requires authentication and another session cannot replace subscriptions`() {
        mvc.perform(get("/api/events")).andExpect(status().isUnauthorized)
        val owner = session()
        val result = open(owner)
        val endpoint = subscriptionEndpoint(result)

        mvc.perform(update(endpoint, """{"revision":1}""")).andExpect(status().isUnauthorized)
        mvc.perform(update(endpoint, """{"revision":1}""").session(session())).andExpect(status().isNotFound)
        mvc.perform(update(endpoint, """{"revision":1}""").session(owner)).andExpect(status().isNoContent)

        val persisted = sessions.findById(owner.id)!!
        sessions.deleteById(owner.id)
        controller.sessionDestroyed(SessionDeletedEvent(this, persisted))
        result.getAsyncResult(3000)
        mvc.perform(asyncDispatch(result)).andExpect(status().isOk)
        mvc.perform(update(endpoint, """{"revision":2}""").session(owner)).andExpect(status().isNotFound)
    }

    @Test
    fun `downloads and addressed bounded log replay use one stream and ignore an older update`() {
        val owner = session()
        val result = open(owner)
        val endpoint = subscriptionEndpoint(result)
        val filter =
            com.ynixt.dmdl.domain.model
                .LogFilter(source = LogSource.aria2)
        given(logs.replay(filter, "old", 50)).willReturn(LogPage(emptyList(), "next", "older", true, emptyList(), "retention"))
        given(logs.replay(filter, "next", 50)).willReturn(LogPage(emptyList(), "head", null, false, emptyList()))
        given(logs.replay(filter, "head", 50)).willReturn(LogPage(emptyList(), "head", null, false, emptyList()))

        mvc
            .perform(
                update(
                    endpoint,
                    """{"revision":2,"downloads":1,"logs":[{"id":"one","source":"aria2","cursor":"old"},{"id":"bad","source":"invalid"}]}""",
                ).session(owner),
            ).andExpect(status().isNoContent)
        mvc.perform(update(endpoint, """{"revision":1}""").session(owner)).andExpect(status().isNoContent)
        val body = awaitBody(result) { "event:downloads" in it && "\"cursor\":\"head\"" in it && "event:log-subscription-error" in it }
        assertTrue("\"gap\":\"retention\"" in body)
        assertTrue("\"subscriptionId\":\"one\"" in body)
        assertTrue("\"subscriptionId\":\"bad\"" in body)
        assertFalse("\"subscriptionId\":\"absent\"" in body)

        sessions.deleteById(owner.id)
        result.getAsyncResult(3000)
        mvc.perform(asyncDispatch(result)).andExpect(status().isOk)
        assertTrue("event:session-ended" in result.response.contentAsString)
    }

    private fun session(): MockHttpSession {
        val session = MockHttpSession()
        val context = SecurityContextHolder.createEmptyContext()
        context.authentication =
            UsernamePasswordAuthenticationToken.authenticated("fixture", "hash", listOf(SimpleGrantedAuthority("ROLE_ADMIN")))
        session.setAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY, context)
        sessions.save(MapSession(session.id))
        return session
    }

    private fun open(session: MockHttpSession): MvcResult =
        mvc
            .perform(get("/api/events").session(session))
            .andExpect(request().asyncStarted())
            .andExpect(header().string("Cache-Control", "no-store"))
            .andExpect(header().string("X-Accel-Buffering", "no"))
            .andReturn()

    private fun subscriptionEndpoint(result: MvcResult): String {
        val pattern = Regex("\"id\":\"([a-f0-9-]{36})\"")
        val body = awaitBody(result) { pattern.containsMatchIn(it) }
        return "/api/events/${pattern.find(body)!!.groupValues[1]}/subscriptions"
    }

    private fun update(
        endpoint: String,
        json: String,
    ) = put(endpoint).contentType(MediaType.APPLICATION_JSON).content(json)

    private fun awaitBody(
        result: MvcResult,
        matches: (String) -> Boolean,
    ): String {
        val deadline = System.nanoTime() + 5_000_000_000
        while (System.nanoTime() < deadline) {
            val body = result.response.contentAsString
            if (matches(body)) return body
            Thread.sleep(20)
        }
        error("Expected events did not arrive: ${result.response.contentAsString}")
    }
}
