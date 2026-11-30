package com.fintech.account.service;

import com.fintech.account.client.LedgerServiceClient;
import com.fintech.account.dto.response.*;
import com.fintech.account.entity.Account;
import com.fintech.account.entity.Branch;
import com.fintech.account.enums.AccountStatus;
import com.fintech.account.enums.AccountType;
import com.fintech.account.exception.AccountException;
import com.fintech.account.repository.AccountRepository;
import com.fintech.account.repository.BranchRepository;
import com.fintech.account.security.SecurityUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Slice;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.List;

@Service
public class AccountService {

    private final AccountRepository accountRepository;
    private final LedgerServiceClient ledgerServiceClient;
    private final BranchRepository branchRepository;

    public AccountService(AccountRepository accountRepository, LedgerServiceClient ledgerServiceClient) {
        this(accountRepository, ledgerServiceClient, null);
    }

    @Autowired
    public AccountService(AccountRepository accountRepository,
                          LedgerServiceClient ledgerServiceClient,
                          BranchRepository branchRepository) {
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

        List<AccountResponse> items = slice.getContent().stream()
                .map(account -> {
                    AccountResponse acc = toResponse(account);

                    BalanceResponse balance = ledgerServiceClient
                            .getAccountBalance(acc.accountId());

                    Branch branchResponse = branchRepository.findById(acc.branchId()).get();

                    return new AccountResponse(
                            acc.accountId(),
                            acc.accountNumber(),
                            acc.accountType(),
                            acc.productCode(),
                            acc.status(),
                            acc.currency(),
                            acc.openedAt(),
                            balance.availableBalance(),
                            branchResponse.getId(),
                            branchResponse.getBranchName(),
                            branchResponse.getBranchCode(),
                            branchResponse.getIfscCode()
                    );
                })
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

        if (!isOps && !account.getIdentitySubject().equals(identitySubject)) {
            // Ownership-safe: resource not found or forbidden
            throw AccountException.forbidden("ACCESS_DENIED", "You do not own this account.");
        }

        BalanceResponse balance = ledgerServiceClient.getAccountBalance(account.getAccountId());
        Branch branch = resolveBranch(account.getBranchId());

        return new AccountDetailResponse(
                account.getAccountId(),
                account.getAccountNumber(),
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

        if (!isOps && !account.getIdentitySubject().equals(identitySubject)) {
            throw AccountException.forbidden("ACCESS_DENIED", "You do not own this account.");
        }

        return new AccountStatusResponse(
                account.getAccountId(),
                account.getAccountStatus(),
                account.getUpdatedAt()
        );
    }

    private Branch resolveBranch(java.util.UUID branchId) {
        if (branchId == null || branchRepository == null) {
            return null;
        }
        return branchRepository.findById(branchId).orElse(null);
    }

    private AccountResponse toResponse(Account account) {
        BigDecimal balanceAmount = BigDecimal.ZERO;
        try {
            BalanceResponse bal = ledgerServiceClient.getAccountBalance(account.getAccountId());
            if (bal != null) {
                balanceAmount = bal.availableBalance() != null ? bal.availableBalance()
                        : (bal.ledgerBalance() != null ? bal.ledgerBalance() : BigDecimal.ZERO);
            }
        } catch (Exception ignored) {
            // Fallback to zero if ledger is temporarily unreachable during list
        }
        Branch branch = resolveBranch(account.getBranchId());

        return new AccountResponse(
                account.getAccountId(),
                account.getAccountNumber(),
                account.getAccountType(),
                account.getProductCode(),
                account.getAccountStatus(),
                account.getCurrency(),
                account.getOpenedAt(),
                balanceAmount,
                branch != null ? branch.getId() : null,
                branch != null ? branch.getBranchName() : null,
                branch != null ? branch.getBranchName() : null,
                branch != null ? branch.getIfscCode() : null,
                branch != null ? branch.getIfscCode() : null
        );
    }
}
