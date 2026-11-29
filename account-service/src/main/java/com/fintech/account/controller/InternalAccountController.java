package com.fintech.account.controller;

import com.fintech.account.dto.response.AccountDetailsDto;
import com.fintech.account.dto.response.AccountHoldResponse;
import com.fintech.account.dto.response.CursorPagedResponse;
import com.fintech.account.dto.response.InternalAccountResponse;
import com.fintech.account.entity.Account;
import com.fintech.account.entity.Branch;
import com.fintech.account.enums.HoldStatus;
import com.fintech.account.exception.AccountException;
import com.fintech.account.repository.AccountRepository;
import com.fintech.account.repository.BranchRepository;
import com.fintech.account.security.SecurityUtils;
import com.fintech.account.service.AccountHoldService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/internal/api/v1/accounts")
@Tag(name = "Internal Account Verification", description = "Internal service APIs for inter-service account validation and eligibility verification")
public class InternalAccountController {

    private final AccountRepository accountRepository;
    private final AccountHoldService holdService;
    private final BranchRepository branchRepository;

    public InternalAccountController(AccountRepository accountRepository, AccountHoldService holdService) {
        this(accountRepository, holdService, null);
    }

    @Autowired
    public InternalAccountController(AccountRepository accountRepository,
                                     AccountHoldService holdService,
                                     BranchRepository branchRepository) {
        this.accountRepository = accountRepository;
        this.holdService = holdService;
        this.branchRepository = branchRepository;
    }

    @GetMapping("/{accountId}")
    @Transactional(readOnly = true)
    @Operation(summary = "Get Account Verification Info (Internal)",
            description = "Retrieves customer ownership, account type, and active status for an account ID")
    public ResponseEntity<InternalAccountResponse> getAccountById(@PathVariable String accountId) {
        Account account = accountRepository.findByAccountId(accountId)
                .or(() -> accountRepository.findByAccountNumber(accountId))
                .orElseThrow(() -> AccountException.notFound("Account not found: " + accountId));

        return ResponseEntity.ok(toInternalAccountResponse(account));
    }

    @GetMapping("/by-account-number/{accountNumber}")
    @Transactional(readOnly = true)
    @Operation(summary = "Get Account Verification Info by Account Number (Internal)",
            description = "Retrieves customer ownership, account type, IFSC, and active status strictly by account_number")
    public ResponseEntity<InternalAccountResponse> getAccountByAccountNumber(@PathVariable String accountNumber) {
        Account account = accountRepository.findByAccountNumber(accountNumber)
                .orElseThrow(() -> AccountException.notFound("Account not found for account number: " + accountNumber));
        return ResponseEntity.ok(toInternalAccountResponse(account));
    }

    private InternalAccountResponse toInternalAccountResponse(Account account) {
        Branch branch = (account.getBranchId() != null && branchRepository != null)
                ? branchRepository.findById(account.getBranchId()).orElse(null)
                : null;

        return new InternalAccountResponse(
                account.getAccountId(),
                SecurityUtils.maskAccountNumber(account.getAccountNumber()),
                account.getCustomerId(),
                account.getIdentitySubject(),
                account.getAccountType(),
                account.getProductCode(),
                account.getAccountStatus(),
                account.getCurrency(),
                account.getOpenedAt(),
                branch != null ? branch.getId() : null,
                branch != null ? branch.getBranchName() : null,
                branch != null ? branch.getIfscCode() : null
        );
    }

    @GetMapping("/{accountId}/holds")
    @Transactional(readOnly = true)
    @Operation(summary = "Get Account Holds (Internal)",
            description = "Retrieves active or all holds placed on a specific account for internal service processing")
    public ResponseEntity<CursorPagedResponse<AccountHoldResponse>> getAccountHolds(
            @Parameter(description = "Public Account ID") @PathVariable String accountId,
            @Parameter(description = "Filter by hold status") @RequestParam(required = false) HoldStatus status,
            @Parameter(description = "Pagination limit") @RequestParam(defaultValue = "100") int limit,
            @Parameter(description = "Cursor for pagination") @RequestParam(required = false) String cursor) {

        CursorPagedResponse<AccountHoldResponse> response = holdService.listAccountHolds(accountId, status, cursor, limit);
        return ResponseEntity.ok(response);
    }

    @GetMapping("/customer/{identitySubject}")
    @Transactional(readOnly = true)
    public ResponseEntity<List<String>> getCustomerAccounts(
            @PathVariable String identitySubject,
            @RequestParam(defaultValue = "100")
            @Min(1) @Max(100) int limit,
            @RequestParam(required = false) String cursor
    ) {
        List<String> accounts = accountRepository.findAllAccountIdByIdentitySubject(identitySubject);
        return ResponseEntity.ok(accounts);
    }
}
