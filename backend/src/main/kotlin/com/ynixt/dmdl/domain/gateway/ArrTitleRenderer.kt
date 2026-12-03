package com.ynixt.dmdl.domain.gateway

import com.ynixt.dmdl.domain.model.ArrTitleContext

interface ArrTitleRenderer {
    fun compile(template: String): ((context: ArrTitleContext, releasePosition: String) -> String)?
}
