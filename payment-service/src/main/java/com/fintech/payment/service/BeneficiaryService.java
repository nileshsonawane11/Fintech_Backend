package com.fintech.payment.service;

import com.fintech.payment.client.AccountServiceClient;
import com.fintech.payment.client.CustomerServiceClient;
import com.fintech.payment.client.dto.CustomerProfileDto;
import com.fintech.payment.client.dto.InternalAccountDto;
import com.fintech.payment.constants.PaymentConstants;
import com.fintech.payment.dto.request.AddBeneficiaryRequest;
import com.fintech.payment.dto.request.UpdateBeneficiaryRequest;
import com.fintech.payment.dto.response.BeneficiaryResponse;
import com.fintech.payment.entity.Beneficiary;
import com.fintech.payment.exception.ApiException;
import com.fintech.payment.repository.BeneficiaryRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
public class BeneficiaryService {

    private final BeneficiaryRepository beneficiaryRepository;
    private final CustomerServiceClient customerServiceClient;
    private final AccountServiceClient accountServiceClient;
    private final PaymentAuditService auditService;

    public BeneficiaryService(
            BeneficiaryRepository beneficiaryRepository,
            CustomerServiceClient customerServiceClient,
            AccountServiceClient accountServiceClient,
            PaymentAuditService auditService) {
        this.beneficiaryRepository = beneficiaryRepository;
        this.customerServiceClient = customerServiceClient;
        this.accountServiceClient = accountServiceClient;
        this.auditService = auditService;
    }

    @Transactional
    public BeneficiaryResponse addBeneficiary(String identitySubject, AddBeneficiaryRequest request) {
        CustomerProfileDto ownerProfile = customerServiceClient.verifyKycApproved(identitySubject);

        String accountNumber = request.accountNumber().replaceAll("\\s+", "");
        String ifsc = request.ifsc().trim().toUpperCase();

        if (beneficiaryRepository.existsByIdentitySubjectAndAccountNumberAndIfscIgnoreCase(
                identitySubject, accountNumber, ifsc)) {
            throw new ApiException(HttpStatus.CONFLICT, "BENEFICIARY_ALREADY_EXISTS",
                    "A beneficiary with this account number and IFSC already exists");
        }

        InternalAccountDto beneficiaryAccount = validateBeneficiaryAccount(identitySubject, accountNumber);

        String beneficiaryId = "BEN-" + UUID.randomUUID().toString().replace("-", "").substring(0, 12).toUpperCase();
        Beneficiary beneficiary = new Beneficiary();
        beneficiary.setBeneficiaryId(beneficiaryId);
        beneficiary.setIdentitySubject(identitySubject);
        beneficiary.setCustomerId(ownerProfile.customerId());
        beneficiary.setName(request.name().trim());
        beneficiary.setNickname(normalizeOptional(request.nickname()));
        beneficiary.setAccountNumber(accountNumber);
        beneficiary.setBeneficiaryAccountId(beneficiaryAccount.accountId());
        beneficiary.setBeneficiaryIdentitySubject(beneficiaryAccount.identitySubject());
        beneficiary.setIfsc(ifsc);
        beneficiary.setBankName(request.bankName().trim());
        beneficiary.setAccountType(beneficiaryAccount.accountType());
        beneficiary.setCurrency(beneficiaryAccount.currency() != null
                ? beneficiaryAccount.currency() : PaymentConstants.DEFAULT_CURRENCY);
        beneficiary.setStatus("ACTIVE");
        beneficiary.setVerified(true);

        beneficiary = beneficiaryRepository.save(beneficiary);
        auditService.record(identitySubject, "CUSTOMER", "BENEFICIARY_ADDED",
                "Beneficiary", beneficiaryId,
                "beneficiaryAccountId=" + beneficiary.getBeneficiaryAccountId());
        return toResponse(beneficiary);
    }

    @Transactional(readOnly = true)
    public List<BeneficiaryResponse> listBeneficiaries(String identitySubject) {
        return beneficiaryRepository.findByIdentitySubjectOrderByCreatedAtDesc(identitySubject)
                .stream()
                .map(this::toResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public BeneficiaryResponse getBeneficiary(String identitySubject, String beneficiaryId) {
        Beneficiary beneficiary = requireOwnedBeneficiary(identitySubject, beneficiaryId);
        return toResponse(beneficiary);
    }

    @Transactional
    public BeneficiaryResponse updateBeneficiary(
            String identitySubject, String beneficiaryId, UpdateBeneficiaryRequest request) {
        customerServiceClient.verifyKycApproved(identitySubject);
        Beneficiary beneficiary = requireOwnedBeneficiary(identitySubject, beneficiaryId);

        String targetAccountNumber = request.accountNumber() != null && !request.accountNumber().isBlank()
                ? request.accountNumber().replaceAll("\\s+", "")
                : beneficiary.getAccountNumber();
        String targetIfsc = request.ifsc() != null && !request.ifsc().isBlank()
                ? request.ifsc().trim().toUpperCase()
                : beneficiary.getIfsc();

        boolean accountChanged = !targetAccountNumber.equals(beneficiary.getAccountNumber())
                || !targetIfsc.equalsIgnoreCase(beneficiary.getIfsc());
        if (accountChanged && beneficiaryRepository.existsByIdentitySubjectAndAccountNumberAndIfscIgnoreCase(
                identitySubject, targetAccountNumber, targetIfsc)) {
            throw new ApiException(HttpStatus.CONFLICT, "BENEFICIARY_ALREADY_EXISTS",
                    "A beneficiary with this account number and IFSC already exists");
        }

        if (!targetAccountNumber.equals(beneficiary.getAccountNumber())) {
            InternalAccountDto validated = validateBeneficiaryAccount(identitySubject, targetAccountNumber);
            beneficiary.setAccountNumber(targetAccountNumber);
            beneficiary.setBeneficiaryAccountId(validated.accountId());
            beneficiary.setBeneficiaryIdentitySubject(validated.identitySubject());
            beneficiary.setAccountType(validated.accountType());
            beneficiary.setCurrency(validated.currency() != null
                    ? validated.currency() : PaymentConstants.DEFAULT_CURRENCY);
            beneficiary.setVerified(true);
        }

        beneficiary.setName(request.name().trim());
        if (request.nickname() != null) {
            beneficiary.setNickname(normalizeOptional(request.nickname()));
        }
        beneficiary.setIfsc(targetIfsc);
        if (request.bankName() != null && !request.bankName().isBlank()) {
            beneficiary.setBankName(request.bankName().trim());
        }

        beneficiary = beneficiaryRepository.save(beneficiary);
        auditService.record(identitySubject, "CUSTOMER", "BENEFICIARY_UPDATED",
                "Beneficiary", beneficiaryId,
                "beneficiaryAccountId=" + beneficiary.getBeneficiaryAccountId());
        return toResponse(beneficiary);
    }

    @Transactional
    public void deleteBeneficiary(String identitySubject, String beneficiaryId) {
        Beneficiary beneficiary = requireOwnedBeneficiary(identitySubject, beneficiaryId);
        beneficiaryRepository.delete(beneficiary);
        auditService.record(identitySubject, "CUSTOMER", "BENEFICIARY_DELETED",
                "Beneficiary", beneficiaryId,
                "accountNumber=" + beneficiary.getAccountNumber());
    }

    @Transactional
    public BeneficiaryResponse revalidateBeneficiary(String identitySubject, String beneficiaryId) {
        customerServiceClient.verifyKycApproved(identitySubject);
        Beneficiary beneficiary = requireOwnedBeneficiary(identitySubject, beneficiaryId);
        InternalAccountDto validated = validateBeneficiaryAccount(identitySubject, beneficiary.getAccountNumber());
        beneficiary.setBeneficiaryAccountId(validated.accountId());
        beneficiary.setBeneficiaryIdentitySubject(validated.identitySubject());
        beneficiary.setAccountType(validated.accountType());
        beneficiary.setVerified(true);
        beneficiary.setStatus("ACTIVE");
        beneficiary = beneficiaryRepository.save(beneficiary);
        return toResponse(beneficiary);
    }

    private InternalAccountDto validateBeneficiaryAccount(String ownerIdentitySubject, String accountNumber) {
        InternalAccountDto account = accountServiceClient.getAccountByAccountNumber(accountNumber);
        if (!PaymentConstants.ACCOUNT_STATUS_ACTIVE.equalsIgnoreCase(account.status())) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "BENEFICIARY_ACCOUNT_NOT_ACTIVE",
                    "Beneficiary account is not active. Current status: " + account.status());
        }
        if (ownerIdentitySubject.equals(account.identitySubject())) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "SELF_BENEFICIARY_NOT_ALLOWED",
                    "You cannot add your own account as a beneficiary");
        }
        return account;
    }

    private Beneficiary requireOwnedBeneficiary(String identitySubject, String beneficiaryId) {
        Beneficiary beneficiary = beneficiaryRepository.findByBeneficiaryId(beneficiaryId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "BENEFICIARY_NOT_FOUND",
                        "Beneficiary not found: " + beneficiaryId));
        if (!identitySubject.equals(beneficiary.getIdentitySubject())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "BENEFICIARY_OWNERSHIP_MISMATCH",
                    "You do not have access to this beneficiary");
        }
        return beneficiary;
    }

    private String normalizeOptional(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return value.trim();
    }

    private BeneficiaryResponse toResponse(Beneficiary b) {
        return new BeneficiaryResponse(
                b.getBeneficiaryId(),
                b.getBeneficiaryId(),
                b.getName(),
                b.getNickname(),
                b.getAccountNumber(),
                b.getBeneficiaryAccountId(),
                b.getIfsc(),
                b.getBankName(),
                b.getAccountType(),
                b.getCurrency(),
                b.getStatus(),
                b.isVerified(),
                b.getCreatedAt(),
                b.getUpdatedAt()
        );
    }
}
