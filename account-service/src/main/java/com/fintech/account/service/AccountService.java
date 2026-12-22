package com.fintech.account.service;

import com.fintech.account.client.LedgerServiceClient;
import com.fintech.account.dto.response.*;
import com.fintech.account.entity.Account;
import com.fintech.account.entity.Branch;
import com.fintech.account.enums.AccountStatus;
import com.fintech.account.enums.AccountType;
import com.fintech.account.exception.AccountException;
import com.fintech.account.repository.AccountRepository;
import com.fintech.account.repository.AccountHoldRepository;
import com.fintech.account.repository.BranchRepository;
import com.fintech.account.security.SecurityUtils;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Slice;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

@Service
public class AccountService {

    private final AccountRepository accountRepository;
    private final LedgerServiceClient ledgerServiceClient;
    private final BranchRepository branchRepository;
    private final AccountHoldRepository holdRepository;

    public AccountService(AccountRepository accountRepository,
                          LedgerServiceClient ledgerServiceClient,
                          BranchRepository branchRepository,
                          AccountHoldRepository holdRepository) {
        this.holdRepository = holdRepository;
        this.accountRepository = accountRepository;
        this.ledgerServiceClient = ledgerServiceClient;
        this.branchRepository = branchRepository;
    }

    @Transactional(readOnly = true)
    public CursorPagedResponse<AccountResponse> listMyAccounts(
            String identitySubject, AccountStatus status, AccountType accountType, String cursor, int limit) {
        int pageSize = (limit <= 0 || limit > 100) ? 20 : limit;
        Slice<Account> slice = accountRepository.findMyAccountsWithCursor(
                identitySubject, status, accountType, cursor, PageRequest.of(0, pageSize));

        Map<UUID, Branch> branches = new HashMap<>();
        List<UUID> branchIds = slice.getContent().stream().map(Account::getBranchId)
                .filter(Objects::nonNull).distinct().toList();
        if (!branchIds.isEmpty()) {
            branchRepository.findAllById(branchIds).forEach(branch -> branches.put(branch.getId(), branch));
        }

        List<String> ids = slice.getContent().stream().map(Account::getAccountId).toList();
        Map<String, BigDecimal> available = new HashMap<>();
        if (!ids.isEmpty()) {
            available.putAll(ledgerServiceClient.getLedgerBalances(ids));
            for (var hold : holdRepository.activeTotals(ids)) {
                available.computeIfPresent(hold.getAccountId(), (id, amount) -> amount.subtract(hold.getAmount()));
            }
        }
        List<AccountResponse> items = slice.getContent().stream()
                .map(account -> toResponse(account, branches.get(account.getBranchId()), available.get(account.getAccountId())))
                .toList();

        String nextCursor = null;
        if (slice.hasNext() && !items.isEmpty()) {
            nextCursor = items.get(items.size() - 1).accountId();
        }

        return CursorPagedResponse.of(items, nextCursor, slice.hasNext(), pageSize);
    }

    @Transactional(readOnly = true)
    public AccountDetailResponse getAccountDetails(String identitySubject, String accountId, boolean isOps) {
        Account account = accountRepository.findByAccountId(accountId)
                .orElseThrow(() -> AccountException.notFound("Account not found: " + accountId));

        if (!isOps && (identitySubject == null || identitySubject.isBlank() || !identitySubject.equals(account.getIdentitySubject()))) {
            // Ownership-safe: resource not found or forbidden
            throw AccountException.forbidden("ACCESS_DENIED", "You do not own this account.");
        }

        BalanceResponse balance = ledgerServiceClient.getAccountBalance(account.getAccountId());
        Branch branch = resolveBranch(account.getBranchId());

        return new AccountDetailResponse(
                account.getAccountId(),
                SecurityUtils.maskAccountNumber(account.getAccountNumber()),
                account.getAccountType(),
                account.getProductCode(),
                account.getAccountStatus(),
                account.getCurrency(),
                account.getOpenedAt(),
                balance,
                branch != null ? branch.getId() : null,
                branch != null ? branch.getBranchName() : null,
                branch != null ? branch.getBranchName() : null,
                branch != null ? branch.getIfscCode() : null,
                branch != null ? branch.getIfscCode() : null
        );
    }

    @Transactional(readOnly = true)
    public AccountStatusResponse getAccountStatus(String identitySubject, String accountId, boolean isOps) {
        Account account = accountRepository.findByAccountId(accountId)
                .orElseThrow(() -> AccountException.notFound("Account not found: " + accountId));

        if (!isOps && (identitySubject == null || identitySubject.isBlank() || !identitySubject.equals(account.getIdentitySubject()))) {
            throw AccountException.forbidden("ACCESS_DENIED", "You do not own this account.");
        }

        return new AccountStatusResponse(
                account.getAccountId(),
                account.getAccountStatus(),
                account.getUpdatedAt()
        );
    }

    private Branch resolveBranch(java.util.UUID branchId) {
        if (branchId == null) {
            return null;
        }
        return branchRepository.findById(branchId).orElse(null);
    }

    private AccountResponse toResponse(Account account, Branch branch, BigDecimal balanceAmount) {
        return new AccountResponse(
                account.getAccountId(),
                SecurityUtils.maskAccountNumber(account.getAccountNumber()),
                account.getAccountType(),
                account.getProductCode(),
                account.getAccountStatus(),
                account.getCurrency(),
                account.getOpenedAt(),
                balanceAmount,
                account.getBranchId(),
                branch != null ? branch.getBranchName() : null,
                branch != null ? branch.getBranchCode() : null,
                branch != null ? branch.getIfscCode() : null,
                branch != null ? branch.getIfscCode() : null
        );
    }
}
