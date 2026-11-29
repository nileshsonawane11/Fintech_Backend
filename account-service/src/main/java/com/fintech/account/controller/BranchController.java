package com.fintech.account.controller;

import com.fintech.account.dto.response.BranchResponse;
import com.fintech.account.dto.response.IfscVerificationResponse;
import com.fintech.account.service.BranchService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/branches")
@Tag(name = "Branches & IFSC", description = "Public and customer endpoints to list active branches and verify IFSC codes")
public class BranchController {

    private final BranchService branchService;

    public BranchController(BranchService branchService) {
        this.branchService = branchService;
    }

    @GetMapping
    @Operation(summary = "List Active Branches", description = "Returns all active bank branches and their IFSC codes")
    public ResponseEntity<List<BranchResponse>> listActiveBranches() {
        return ResponseEntity.ok(branchService.listActiveBranches());
    }

    @GetMapping("/verify")
    @Operation(summary = "Verify IFSC Code", description = "Validates IFSC format and checks FinEdge branch registry")
    public ResponseEntity<IfscVerificationResponse> verifyIfsc(@RequestParam("ifsc") String ifsc) {
        return ResponseEntity.ok(branchService.verifyIfsc(ifsc));
    }
}
