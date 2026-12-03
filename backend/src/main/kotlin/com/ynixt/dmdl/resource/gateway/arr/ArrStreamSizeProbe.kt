package com.ynixt.dmdl.resource.gateway.arr

import com.ynixt.dmdl.domain.gateway.ArrStreamSizeGateway
import org.springframework.stereotype.Component
import java.io.BufferedInputStream
import java.net.IDN
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.net.URI
import java.util.concurrent.TimeUnit
import javax.net.ssl.SSLSocket
import javax.net.ssl.SSLSocketFactory

@Component
class ArrStreamSizeProbe : ArrStreamSizeGateway {
    override fun size(url: String): Long? =
        runCatching {
            val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(4)
            var uri = URI(url)
            repeat(4) {
                val response = head(uri, deadline) ?: return null
                if (response.status in 200..299) return response.length
                val location = response.location?.takeIf { response.status in REDIRECTS } ?: return null
                uri = uri.resolve(location)
            }
            null
        }.getOrNull()

    private fun head(
        uri: URI,
        deadline: Long,
    ): HeadResponse? {
        if (uri.scheme !in setOf("http", "https") || uri.userInfo != null || uri.host.isNullOrBlank()) return null
        val tls = uri.scheme == "https"
        val port = if (tls) 443 else 80
        if (uri.port != -1 && uri.port != port) return null
        val host = uri.host.removeSurrounding("[", "]")
        val addresses = InetAddress.getAllByName(host)
        if (addresses.isEmpty() || addresses.any { !isPublic(it) }) return null
        val ascii = URI(uri.toASCIIString())
        val path = ascii.rawPath.orEmpty().ifEmpty { "/" } + ascii.rawQuery?.let { "?$it" }.orEmpty()
        if (!path.startsWith('/') || path.length > 8192) return null
        val hostHeader = if (':' in host) "[$host]" else IDN.toASCII(host)
        // Connect to the exact validated address. TLS still verifies the certificate against the original host.
        Socket().use { socket ->
            socket.connect(InetSocketAddress(addresses.first(), port), timeout(deadline))
            socket.soTimeout = timeout(deadline)
            if (!tls) return request(socket, hostHeader, path, deadline)
            val factory = SSLSocketFactory.getDefault() as SSLSocketFactory
            (factory.createSocket(socket, host, port, false) as SSLSocket).use { secured ->
                secured.sslParameters = secured.sslParameters.apply { endpointIdentificationAlgorithm = "HTTPS" }
                secured.startHandshake()
                return request(secured, hostHeader, path, deadline)
            }
        }
    }

    private fun request(
        socket: Socket,
        host: String,
        path: String,
        deadline: Long,
    ): HeadResponse? {
        socket.soTimeout = timeout(deadline)
        socket.getOutputStream().apply {
            write(
                "HEAD $path HTTP/1.1\r\nHost: $host\r\nConnection: close\r\nAccept-Encoding: identity\r\n\r\n".toByteArray(
                    Charsets.US_ASCII,
                ),
            )
            flush()
        }
        val input = socket.getInputStream().buffered()
        val statusLine = line(input, deadline) ?: return null
        if (!statusLine.startsWith("HTTP/1.")) return null
        val status = statusLine.split(' ').getOrNull(1)?.toIntOrNull() ?: return null
        var location: String? = null
        var length: Long? = null
        repeat(64) {
            val header = line(input, deadline) ?: return null
            if (header.isEmpty()) return HeadResponse(status, length, location)
            val value = header.substringAfter(':', "").trim()
            when (header.substringBefore(':').lowercase()) {
                "location" -> location = value
                "content-length" -> length = value.toLongOrNull()?.takeIf { it > 0 }
            }
        }
        return null
    }

    private fun line(
        input: BufferedInputStream,
        deadline: Long,
    ): String? {
        val result = StringBuilder()
        repeat(8192) {
            if (System.nanoTime() >= deadline) return null
            when (val byte = input.read()) {
                -1 -> return null
                10 -> return result.toString().trimEnd('\r')
                else -> result.append(byte.toChar())
            }
        }
        return null
    }

    private fun timeout(deadline: Long): Int =
        TimeUnit.NANOSECONDS
            .toMillis(deadline - System.nanoTime())
            .also { require(it > 0) }
            .toInt()

    private data class HeadResponse(
        val status: Int,
        val length: Long?,
        val location: String?,
    )

    companion object {
        private val REDIRECTS = setOf(301, 302, 303, 307, 308)

        internal fun isPublic(address: InetAddress): Boolean {
            val bytes = address.address.map { it.toInt() and 255 }
            val (first, second, third) = bytes
            if (bytes.size == 4) {
                return when (first) {
                    0, 10, 127 -> false
                    100 -> second !in 64..127
                    169 -> second != 254
                    172 -> second !in 16..31
                    192 -> second !in setOf(0, 168) && !(second == 88 && third == 99)
                    198 -> second !in 18..19 && !(second == 51 && third == 100)
                    203 -> second != 0 || third != 113
                    else -> first < 224
                }
            }
            // Global unicast only. Exclude special assignments, transition and documentation prefixes.
            return first in 0x20..0x3f &&
                !(first == 0x20 && second == 0x02) &&
                !(first == 0x20 && second == 0x01 && (third < 2 || (third == 0x0d && bytes[3] == 0xb8))) &&
                !(first == 0x3f && second == 0xff && third < 0x10)
        }
    }
}
