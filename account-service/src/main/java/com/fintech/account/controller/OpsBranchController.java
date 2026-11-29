package com.fintech.account.controller;

import com.fintech.account.dto.request.CreateBranchRequest;
import com.fintech.account.dto.request.UpdateBranchRequest;
import com.fintech.account.dto.response.BranchResponse;
import com.fintech.account.security.SecurityUtils;
import com.fintech.account.service.BranchService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping({"/ops/api/v1/branches", "/admin/api/v1/branches"})
@Tag(name = "Admin - Branch Management", description = "Admin endpoints to create, edit, block, unblock, and delete bank branches and IFSC codes")
@SecurityRequirement(name = "BearerAuth")
public class OpsBranchController {

    private final BranchService branchService;

    public OpsBranchController(BranchService branchService) {
        this.branchService = branchService;
    }

    @GetMapping
    @Operation(summary = "List All Branches", description = "Lists all active and blocked branches with account counts")
    @PreAuthorize("hasRole('ADMIN') or hasRole('MANAGER') or hasRole('OPERATIONS') or hasAuthority('BRANCH_READ')")
    public ResponseEntity<List<BranchResponse>> listAllBranches() {
        return ResponseEntity.ok(branchService.listAllBranches());
    }

    @GetMapping("/{id}")
    @Operation(summary = "Get Branch Details", description = "Get details of a specific branch by ID")
    @PreAuthorize("hasRole('ADMIN') or hasRole('MANAGER') or hasRole('OPERATIONS') or hasAuthority('BRANCH_READ')")
    public ResponseEntity<BranchResponse> getBranch(@PathVariable UUID id) {
        return ResponseEntity.ok(branchService.getBranch(id));
    }

    @PostMapping
    @Operation(summary = "Create Branch", description = "Add a new bank branch and IFSC code")
    @PreAuthorize("hasRole('ADMIN') or hasAuthority('BRANCH_MANAGE')")
    public ResponseEntity<BranchResponse> createBranch(@Valid @RequestBody CreateBranchRequest request) {
        String actor = SecurityUtils.getAuthenticatedSubject();
        return ResponseEntity.status(HttpStatus.CREATED).body(branchService.createBranch(request, actor));
    }

    @PutMapping("/{id}")
    @Operation(summary = "Edit Branch", description = "Update branch details or IFSC code; changes propagate everywhere the branch is referenced")
    @PreAuthorize("hasRole('ADMIN') or hasAuthority('BRANCH_MANAGE')")
    public ResponseEntity<BranchResponse> updateBranch(
            @PathVariable UUID id,
            @Valid @RequestBody UpdateBranchRequest request) {
        String actor = SecurityUtils.getAuthenticatedSubject();
        return ResponseEntity.ok(branchService.updateBranch(id, request, actor));
    }

    @PostMapping("/{id}/block")
    @Operation(summary = "Block Branch", description = "Block a branch from accepting new account applications")
    @PreAuthorize("hasRole('ADMIN') or hasAuthority('BRANCH_MANAGE')")
    public ResponseEntity<BranchResponse> blockBranch(@PathVariable UUID id) {
        String actor = SecurityUtils.getAuthenticatedSubject();
        return ResponseEntity.ok(branchService.blockBranch(id, actor));
    }

    @PostMapping("/{id}/unblock")
    @Operation(summary = "Unblock Branch", description = "Unblock a previously blocked branch")
    @PreAuthorize("hasRole('ADMIN') or hasAuthority('BRANCH_MANAGE')")
    public ResponseEntity<BranchResponse> unblockBranch(@PathVariable UUID id) {
        String actor = SecurityUtils.getAuthenticatedSubject();
        return ResponseEntity.ok(branchService.unblockBranch(id, actor));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Delete Branch", description = "Delete a branch if no accounts or applications exist for it")
    @PreAuthorize("hasRole('ADMIN') or hasAuthority('BRANCH_MANAGE')")
    public ResponseEntity<Void> deleteBranch(@PathVariable UUID id) {
        String actor = SecurityUtils.getAuthenticatedSubject();
        branchService.deleteBranch(id, actor);
        return ResponseEntity.noContent().build();
    }
}
