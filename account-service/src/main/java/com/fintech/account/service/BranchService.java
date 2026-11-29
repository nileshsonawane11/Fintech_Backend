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
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;

@Service
public class BranchService {

    private static final Pattern IFSC_PATTERN = Pattern.compile("^[A-Z]{4}0[A-Z0-9]{6}$");
    private static final String FINEDGE_IFSC_PREFIX = "FEDG";

    private final BranchRepository branchRepository;
    private final AccountRepository accountRepository;
    private final AccountApplicationRepository applicationRepository;
    private final AuditLogger auditLogger;

    public BranchService(BranchRepository branchRepository,
                         AccountRepository accountRepository,
                         AccountApplicationRepository applicationRepository,
                         AuditLogger auditLogger) {
        this.branchRepository = branchRepository;
        this.accountRepository = accountRepository;
        this.applicationRepository = applicationRepository;
        this.auditLogger = auditLogger;
    }

    @Transactional(readOnly = true)
    public List<BranchResponse> listActiveBranches() {
        return branchRepository.findByStatusOrderByBranchNameAsc(BranchStatus.ACTIVE)
                .stream()
                .map(b -> toResponse(b, 0L))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<BranchResponse> listAllBranches() {
        return branchRepository.findAllByOrderByBranchNameAsc()
                .stream()
                .map(b -> toResponse(b, accountRepository.countByBranchId(b.getId())))
                .toList();
    }

    @Transactional(readOnly = true)
    public BranchResponse getBranch(UUID id) {
        Branch branch = branchRepository.findById(id)
                .orElseThrow(() -> AccountException.notFound("Branch not found: " + id));
        return toResponse(branch, accountRepository.countByBranchId(branch.getId()));
    }

    @Transactional(readOnly = true)
    public IfscVerificationResponse verifyIfsc(String rawIfsc) {
        if (rawIfsc == null || rawIfsc.isBlank()) {
            return new IfscVerificationResponse(
                    false, false, false, null, null, null, null, null, null, null,
                    "IFSC code is required."
            );
        }

        String ifsc = rawIfsc.trim().toUpperCase();
        if (!IFSC_PATTERN.matcher(ifsc).matches()) {
            return new IfscVerificationResponse(
                    false, false, false, null, null, null, ifsc, null, null, null,
                    "Invalid IFSC format. Must be 11 characters: 4 letters, 0, then 6 alphanumeric characters (e.g. FEDG0001021)."
            );
        }

        Optional<Branch> branchOpt = branchRepository.findByIfscCodeIgnoreCase(ifsc);
        if (branchOpt.isPresent()) {
            Branch b = branchOpt.get();
            boolean isActive = b.getStatus() == BranchStatus.ACTIVE;
            String msg = isActive
                    ? "Verified FinEdge branch: " + b.getBranchName() + " (" + b.getCity() + ")"
                    : "This FinEdge branch (" + b.getBranchName() + ") is currently BLOCKED.";
            return new IfscVerificationResponse(
                    isActive,
                    true,
                    isActive,
                    b.getId(),
                    b.getBranchCode(),
                    b.getBranchName(),
                    b.getIfscCode(),
                    b.getCity(),
                    b.getState(),
                    b.getStatus(),
                    msg
            );
        }

        if (ifsc.startsWith(FINEDGE_IFSC_PREFIX)) {
            return new IfscVerificationResponse(
                    false, true, false, null, null, null, ifsc, null, null, null,
                    "Unknown FinEdge IFSC code. No branch matches " + ifsc + "."
            );
        }

        return new IfscVerificationResponse(
                true, false, true, null, null, null, ifsc, null, null, null,
                "Valid external bank IFSC format."
        );
    }

    @Transactional(readOnly = true)
    public Branch resolveActiveBranch(UUID branchId, String ifscCode) {
        Branch byId = null;
        if (branchId != null) {
            byId = branchRepository.findById(branchId)
                    .orElseThrow(() -> AccountException.notFound("Selected branch not found: " + branchId));
        }

        Branch byIfsc = null;
        if (ifscCode != null && !ifscCode.isBlank()) {
            String normalizedIfsc = ifscCode.trim().toUpperCase();
            if (!IFSC_PATTERN.matcher(normalizedIfsc).matches()) {
                throw AccountException.badRequest("Invalid IFSC code format: " + normalizedIfsc);
            }
            byIfsc = branchRepository.findByIfscCodeIgnoreCase(normalizedIfsc)
                    .orElseThrow(() -> AccountException.unprocessable("INVALID_IFSC",
                            "No FinEdge branch found for IFSC code: " + normalizedIfsc));
        }

        if (byId == null && byIfsc == null) {
            return null;
        }

        Branch resolved;
        if (byId != null && byIfsc != null) {
            if (!byId.getId().equals(byIfsc.getId())) {
                throw AccountException.unprocessable("BRANCH_IFSC_MISMATCH",
                        "Selected branch does not match the provided IFSC code.");
            }
            resolved = byId;
        } else {
            resolved = byId != null ? byId : byIfsc;
        }

        if (resolved.getStatus() != BranchStatus.ACTIVE) {
            throw AccountException.unprocessable("BRANCH_BLOCKED",
                    "Branch " + resolved.getBranchName() + " (" + resolved.getIfscCode() + ") is currently blocked and cannot accept new accounts.");
        }

        return resolved;
    }

    @Transactional
    public BranchResponse createBranch(CreateBranchRequest request, String actor) {
        String branchCode = request.branchCode().trim().toUpperCase();
        String ifscCode = request.ifscCode().trim().toUpperCase();

        if (!IFSC_PATTERN.matcher(ifscCode).matches()) {
            throw AccountException.badRequest("Invalid IFSC format. Must be 11 characters: 4 letters, 0, then 6 alphanumeric characters.");
        }
        if (branchRepository.existsByBranchCodeIgnoreCase(branchCode)) {
            throw AccountException.conflict("BRANCH_CODE_EXISTS", "Branch code already exists: " + branchCode);
        }
        if (branchRepository.existsByIfscCodeIgnoreCase(ifscCode)) {
            throw AccountException.conflict("IFSC_CODE_EXISTS", "IFSC code already exists: " + ifscCode);
        }

        Branch branch = new Branch();
        branch.setBranchCode(branchCode);
        branch.setBranchName(request.branchName().trim());
        branch.setIfscCode(ifscCode);
        branch.setCity(request.city().trim());
        branch.setState(request.state().trim());
        branch.setAddress(request.address() != null ? request.address().trim() : null);
        branch.setPincode(request.pincode() != null ? request.pincode().trim() : null);
        branch.setPhone(request.phone() != null ? request.phone().trim() : null);
        branch.setStatus(BranchStatus.ACTIVE);
        branch.setCreatedBy(actor != null ? actor : "ADMIN");
        branch.setUpdatedBy(actor != null ? actor : "ADMIN");

        Branch saved = branchRepository.save(branch);
        auditLogger.logAudit("CREATE_BRANCH", "Branch", saved.getId().toString(), actor,
                "Created branch " + saved.getBranchName() + " (" + saved.getIfscCode() + ")");

        return toResponse(saved, 0L);
    }

    @Transactional
    public BranchResponse updateBranch(UUID id, UpdateBranchRequest request, String actor) {
        Branch branch = branchRepository.findById(id)
                .orElseThrow(() -> AccountException.notFound("Branch not found: " + id));

        if (request.branchCode() != null && !request.branchCode().isBlank()) {
            String newCode = request.branchCode().trim().toUpperCase();
            if (branchRepository.existsByBranchCodeIgnoreCaseAndIdNot(newCode, id)) {
                throw AccountException.conflict("BRANCH_CODE_EXISTS", "Branch code already exists: " + newCode);
            }
            branch.setBranchCode(newCode);
        }

        if (request.ifscCode() != null && !request.ifscCode().isBlank()) {
            String newIfsc = request.ifscCode().trim().toUpperCase();
            if (!IFSC_PATTERN.matcher(newIfsc).matches()) {
                throw AccountException.badRequest("Invalid IFSC format.");
            }
            if (branchRepository.existsByIfscCodeIgnoreCaseAndIdNot(newIfsc, id)) {
                throw AccountException.conflict("IFSC_CODE_EXISTS", "IFSC code already exists: " + newIfsc);
            }
            branch.setIfscCode(newIfsc);
        }

        if (request.branchName() != null && !request.branchName().isBlank()) {
            branch.setBranchName(request.branchName().trim());
        }
        if (request.city() != null && !request.city().isBlank()) {
            branch.setCity(request.city().trim());
        }
        if (request.state() != null && !request.state().isBlank()) {
            branch.setState(request.state().trim());
        }
        if (request.address() != null) {
            branch.setAddress(request.address().trim());
        }
        if (request.pincode() != null) {
            branch.setPincode(request.pincode().trim());
        }
        if (request.phone() != null) {
            branch.setPhone(request.phone().trim());
        }

        branch.setUpdatedBy(actor != null ? actor : "ADMIN");
        Branch saved = branchRepository.save(branch);

        auditLogger.logAudit("UPDATE_BRANCH", "Branch", saved.getId().toString(), actor,
                "Updated branch " + saved.getBranchName() + " (" + saved.getIfscCode() + ")");

        return toResponse(saved, accountRepository.countByBranchId(saved.getId()));
    }

    @Transactional
    public BranchResponse blockBranch(UUID id, String actor) {
        Branch branch = branchRepository.findById(id)
                .orElseThrow(() -> AccountException.notFound("Branch not found: " + id));
        branch.setStatus(BranchStatus.BLOCKED);
        branch.setUpdatedBy(actor != null ? actor : "ADMIN");
        Branch saved = branchRepository.save(branch);

        auditLogger.logAudit("BLOCK_BRANCH", "Branch", saved.getId().toString(), actor,
                "Blocked branch " + saved.getBranchName() + " (" + saved.getIfscCode() + ")");

        return toResponse(saved, accountRepository.countByBranchId(saved.getId()));
    }

    @Transactional
    public BranchResponse unblockBranch(UUID id, String actor) {
        Branch branch = branchRepository.findById(id)
                .orElseThrow(() -> AccountException.notFound("Branch not found: " + id));
        branch.setStatus(BranchStatus.ACTIVE);
        branch.setUpdatedBy(actor != null ? actor : "ADMIN");
        Branch saved = branchRepository.save(branch);

        auditLogger.logAudit("UNBLOCK_BRANCH", "Branch", saved.getId().toString(), actor,
                "Unblocked branch " + saved.getBranchName() + " (" + saved.getIfscCode() + ")");

        return toResponse(saved, accountRepository.countByBranchId(saved.getId()));
    }

    @Transactional
    public void deleteBranch(UUID id, String actor) {
        Branch branch = branchRepository.findById(id)
                .orElseThrow(() -> AccountException.notFound("Branch not found: " + id));

        long accountCount = accountRepository.countByBranchId(id);
        if (accountCount > 0) {
            throw AccountException.conflict("BRANCH_HAS_ACCOUNTS",
                    "Cannot delete branch because " + accountCount + " account(s) exist for this branch. Block the branch instead.");
        }

        long appCount = applicationRepository.countByBranchId(id);
        if (appCount > 0) {
            throw AccountException.conflict("BRANCH_HAS_APPLICATIONS",
                    "Cannot delete branch because " + appCount + " account application(s) reference this branch. Block the branch instead.");
        }

        branchRepository.delete(branch);
        auditLogger.logAudit("DELETE_BRANCH", "Branch", id.toString(), actor,
                "Deleted branch " + branch.getBranchName() + " (" + branch.getIfscCode() + ")");
    }

    private BranchResponse toResponse(Branch b, long accountCount) {
        return new BranchResponse(
                b.getId(),
                b.getBranchCode(),
                b.getBranchName(),
                b.getIfscCode(),
                b.getCity(),
                b.getState(),
                b.getAddress(),
                b.getPincode(),
                b.getPhone(),
                b.getStatus(),
                accountCount,
                b.getCreatedAt(),
                b.getUpdatedAt()
        );
    }
}
