package com.fintech.account.service;

import com.fintech.account.dto.request.CreateBranchRequest;
import com.fintech.account.dto.request.UpdateBranchRequest;
import com.fintech.account.dto.response.BranchResponse;
import com.fintech.account.dto.response.IfscVerificationResponse;
import com.fintech.account.entity.Branch;
import com.fintech.account.enums.BranchStatus;
import com.fintech.account.exception.AccountException;
import com.fintech.account.repository.AccountApplicationRepository;
import com.fintech.account.repository.AccountRepository;
import com.fintech.account.repository.BranchRepository;
import com.fintech.account.util.AuditLogger;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class BranchServiceTest {

    @Mock
    private BranchRepository branchRepository;
    @Mock
    private AccountRepository accountRepository;
    @Mock
    private AccountApplicationRepository applicationRepository;
    @Mock
    private AuditLogger auditLogger;

    private BranchService branchService;

    @BeforeEach
    void setUp() {
        branchService = new BranchService(branchRepository, accountRepository, applicationRepository, auditLogger);
    }

    @Test
    void createBranch_validRequest_savesActiveBranch() {
        CreateBranchRequest req = new CreateBranchRequest(
                "BR-9001", "Indiranagar Branch", "fedg0009001",
                "Bengaluru", "Karnataka", "100 Feet Road", "560038", "08048901122"
        );
        when(branchRepository.existsByBranchCodeIgnoreCase("BR-9001")).thenReturn(false);
        when(branchRepository.existsByIfscCodeIgnoreCase("FEDG0009001")).thenReturn(false);
        when(branchRepository.save(any(Branch.class))).thenAnswer(inv -> {
            Branch b = inv.getArgument(0);
            b.setId(UUID.randomUUID());
            return b;
        });

        BranchResponse res = branchService.createBranch(req, "admin");
        assertEquals("BR-9001", res.branchCode());
        assertEquals("FEDG0009001", res.ifscCode());
        assertEquals(BranchStatus.ACTIVE, res.status());
    }

    @Test
    void updateBranch_editsNameAndIfsc() {
        UUID id = UUID.randomUUID();
        Branch existing = new Branch();
        existing.setId(id);
        existing.setBranchCode("BR-1021");
        existing.setBranchName("Old Branch");
        existing.setIfscCode("FEDG0001021");
        existing.setCity("Mumbai");
        existing.setState("Maharashtra");
        existing.setStatus(BranchStatus.ACTIVE);

        when(branchRepository.findById(id)).thenReturn(Optional.of(existing));
        when(branchRepository.existsByIfscCodeIgnoreCaseAndIdNot("FEDG0001099", id)).thenReturn(false);
        when(branchRepository.save(any(Branch.class))).thenAnswer(inv -> inv.getArgument(0));
        when(accountRepository.countByBranchId(id)).thenReturn(3L);

        BranchResponse updated = branchService.updateBranch(
                id,
                new UpdateBranchRequest(null, "Updated Branch", "FEDG0001099", null, null, null, null, null),
                "admin"
        );
        assertEquals("Updated Branch", updated.branchName());
        assertEquals("FEDG0001099", updated.ifscCode());
        assertEquals(3L, updated.accountCount());
    }

    @Test
    void deleteBranch_whenAccountsExist_throwsConflict() {
        UUID id = UUID.randomUUID();
        Branch existing = new Branch();
        existing.setId(id);
        existing.setBranchName("Andheri West");
        existing.setIfscCode("FEDG0001021");

        when(branchRepository.findById(id)).thenReturn(Optional.of(existing));
        when(accountRepository.countByBranchId(id)).thenReturn(2L);

        AccountException ex = assertThrows(AccountException.class, () -> branchService.deleteBranch(id, "admin"));
        assertEquals("BRANCH_HAS_ACCOUNTS", ex.getCode());
        verify(branchRepository, never()).delete(any());
    }

    @Test
    void deleteBranch_whenNoAccountsExist_deletesBranch() {
        UUID id = UUID.randomUUID();
        Branch existing = new Branch();
        existing.setId(id);
        existing.setBranchName("Empty Branch");
        existing.setIfscCode("FEDG0009999");

        when(branchRepository.findById(id)).thenReturn(Optional.of(existing));
        when(accountRepository.countByBranchId(id)).thenReturn(0L);
        when(applicationRepository.countByBranchId(id)).thenReturn(0L);

        branchService.deleteBranch(id, "admin");
        verify(branchRepository).delete(existing);
    }

    @Test
    void blockAndUnblockBranch_togglesStatusAndPreventsNewAccountsWhenBlocked() {
        UUID id = UUID.randomUUID();
        Branch existing = new Branch();
        existing.setId(id);
        existing.setBranchCode("BR-1021");
        existing.setBranchName("Andheri West");
        existing.setIfscCode("FEDG0001021");
        existing.setStatus(BranchStatus.ACTIVE);

        when(branchRepository.findById(id)).thenReturn(Optional.of(existing));
        when(branchRepository.findByIfscCodeIgnoreCase("FEDG0001021")).thenReturn(Optional.of(existing));
        when(branchRepository.save(any(Branch.class))).thenAnswer(inv -> inv.getArgument(0));
        when(accountRepository.countByBranchId(id)).thenReturn(0L);

        BranchResponse blocked = branchService.blockBranch(id, "admin");
        assertEquals(BranchStatus.BLOCKED, blocked.status());

        AccountException ex = assertThrows(AccountException.class, () -> branchService.resolveActiveBranch(id, null));
        assertEquals("BRANCH_BLOCKED", ex.getCode());

        BranchResponse unblocked = branchService.unblockBranch(id, "admin");
        assertEquals(BranchStatus.ACTIVE, unblocked.status());
        assertEquals(id, branchService.resolveActiveBranch(id, "FEDG0001021").getId());
    }

    @Test
    void verifyIfsc_checksFormatAndBranchRegistry() {
        Branch b = new Branch();
        b.setId(UUID.randomUUID());
        b.setBranchCode("BR-1021");
        b.setBranchName("Andheri West Branch");
        b.setIfscCode("FEDG0001021");
        b.setCity("Mumbai");
        b.setState("Maharashtra");
        b.setStatus(BranchStatus.ACTIVE);

        when(branchRepository.findByIfscCodeIgnoreCase("FEDG0001021")).thenReturn(Optional.of(b));
        when(branchRepository.findByIfscCodeIgnoreCase("FEDG0009998")).thenReturn(Optional.empty());
        when(branchRepository.findByIfscCodeIgnoreCase("HDFC0001234")).thenReturn(Optional.empty());

        IfscVerificationResponse validFinEdge = branchService.verifyIfsc("fedg0001021");
        assertTrue(validFinEdge.valid());
        assertTrue(validFinEdge.finEdgeBranch());
        assertTrue(validFinEdge.active());

        IfscVerificationResponse unknownFinEdge = branchService.verifyIfsc("FEDG0009998");
        assertFalse(unknownFinEdge.valid());
        assertTrue(unknownFinEdge.finEdgeBranch());

        IfscVerificationResponse external = branchService.verifyIfsc("HDFC0001234");
        assertTrue(external.valid());
        assertFalse(external.finEdgeBranch());

        IfscVerificationResponse badFormat = branchService.verifyIfsc("INVALID");
        assertFalse(badFormat.valid());
    }
}
