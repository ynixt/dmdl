package com.ynixt.dmdl.domain.service

import com.ynixt.dmdl.domain.model.ArrSearchQuery
import com.ynixt.dmdl.domain.model.ArrSearchResult

interface ArrSearchService {
    fun search(query: ArrSearchQuery): List<ArrSearchResult>
}
