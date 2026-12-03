package com.ynixt.dmdl.domain.gateway

interface ArrStreamSizeGateway {
    fun size(url: String): Long?
}
