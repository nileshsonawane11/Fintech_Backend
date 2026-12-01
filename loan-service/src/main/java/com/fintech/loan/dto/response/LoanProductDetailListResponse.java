package com.fintech.loan.dto.response;
import com.fintech.loan.dto.response.LoanProductResponses.*;

import java.util.List;

public record LoanProductDetailListResponse(
        List<PublicLoanProductDetailResponse> data
) {}
