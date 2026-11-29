package com.fintech.payment.service;

import com.fintech.payment.client.AccountServiceClient;
import com.fintech.payment.client.CustomerServiceClient;
import com.fintech.payment.client.dto.CustomerProfileDto;
import com.fintech.payment.client.dto.InternalAccountDto;
import com.fintech.payment.dto.request.AddBeneficiaryRequest;
import com.fintech.payment.dto.request.UpdateBeneficiaryRequest;
import com.fintech.payment.dto.response.BeneficiaryResponse;
import com.fintech.payment.entity.Beneficiary;
import com.fintech.payment.exception.ApiException;
import com.fintech.payment.repository.BeneficiaryRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

import java.time.Instant;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class BeneficiaryServiceTest {

    @Mock private BeneficiaryRepository beneficiaryRepository;
    @Mock private CustomerServiceClient customerServiceClient;
    @Mock private AccountServiceClient accountServiceClient;
    @Mock private PaymentAuditService auditService;

    private BeneficiaryService beneficiaryService;

    @BeforeEach
    void setUp() {
        beneficiaryService = new BeneficiaryService(
                beneficiaryRepository, customerServiceClient, accountServiceClient, auditService);
    }

    @Test
    void addBeneficiary_validatesUserAndAccount_success() {
        when(customerServiceClient.verifyKycApproved("sub-1"))
                .thenReturn(new CustomerProfileDto("CUST-1", "Owner", null, "9999999999", "o@f.in", null, "APPROVED", "LOW", Instant.now(), "M"));
        when(beneficiaryRepository.existsByIdentitySubjectAndAccountNumberAndIfscIgnoreCase(
                "sub-1", "100020003001", "FEDG0004521")).thenReturn(false);
        when(accountServiceClient.getAccountByAccountNumber("100020003001"))
                .thenReturn(new InternalAccountDto("ACC-200", "XXXX3001", "CUST-2", "sub-2",
                        "SAVINGS", "SAV_REG", "ACTIVE", "INR", Instant.now()));
        when(beneficiaryRepository.save(any(Beneficiary.class))).thenAnswer(inv -> inv.getArgument(0));

        BeneficiaryResponse res = beneficiaryService.addBeneficiary("sub-1",
                new AddBeneficiaryRequest("Aarav", "100020003001", "fedg0004521", "FinEdge Bank", "Aarav"));

        assertEquals("Aarav", res.name());
        assertEquals("ACC-200", res.beneficiaryAccountId());
        assertEquals("FEDG0004521", res.ifsc());
        assertTrue(res.verified());
    }

    @Test
    void addBeneficiary_selfAccountRejected() {
        when(customerServiceClient.verifyKycApproved("sub-1"))
                .thenReturn(new CustomerProfileDto("CUST-1", "Owner", null, "9999999999", "o@f.in", null, "APPROVED", "LOW", Instant.now(), "M"));
        when(accountServiceClient.getAccountByAccountNumber("100020003001"))
                .thenReturn(new InternalAccountDto("ACC-100", "XXXX3001", "CUST-1", "sub-1",
                        "SAVINGS", "SAV_REG", "ACTIVE", "INR", Instant.now()));

        ApiException ex = assertThrows(ApiException.class, () -> beneficiaryService.addBeneficiary("sub-1",
                new AddBeneficiaryRequest("Self", "100020003001", "FEDG0004521", "FinEdge Bank", null)));
        assertEquals(HttpStatus.UNPROCESSABLE_ENTITY, ex.getStatus());
        assertEquals("SELF_BENEFICIARY_NOT_ALLOWED", ex.getCode());
    }

    @Test
    void updateBeneficiary_crossCustomerForbidden() {
        Beneficiary existing = new Beneficiary();
        existing.setBeneficiaryId("BEN-1");
        existing.setIdentitySubject("sub-owner");
        when(customerServiceClient.verifyKycApproved("sub-other"))
                .thenReturn(new CustomerProfileDto("CUST-2", "Other", null, "8888888888", "x@f.in", null, "APPROVED", "LOW", Instant.now(), "F"));
        when(beneficiaryRepository.findByBeneficiaryId("BEN-1")).thenReturn(Optional.of(existing));

        ApiException ex = assertThrows(ApiException.class, () -> beneficiaryService.updateBeneficiary(
                "sub-other", "BEN-1", new UpdateBeneficiaryRequest("New Name", null, null, null, null)));
        assertEquals(HttpStatus.FORBIDDEN, ex.getStatus());
        assertEquals("BENEFICIARY_OWNERSHIP_MISMATCH", ex.getCode());
    }

    @Test
    void deleteBeneficiary_success() {
        Beneficiary existing = new Beneficiary();
        existing.setBeneficiaryId("BEN-1");
        existing.setIdentitySubject("sub-1");
        existing.setAccountNumber("100020003001");
        when(beneficiaryRepository.findByBeneficiaryId("BEN-1")).thenReturn(Optional.of(existing));

        beneficiaryService.deleteBeneficiary("sub-1", "BEN-1");
        verify(beneficiaryRepository).delete(existing);
    }
}
