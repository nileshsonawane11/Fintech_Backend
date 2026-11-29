package com.fintech.payment.controller;

import com.fintech.payment.dto.request.AddBeneficiaryRequest;
import com.fintech.payment.dto.request.UpdateBeneficiaryRequest;
import com.fintech.payment.dto.response.BeneficiaryResponse;
import com.fintech.payment.security.SecurityUtils;
import com.fintech.payment.service.BeneficiaryService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/beneficiaries")
@Tag(name = "Beneficiaries", description = "Beneficiary management with inter-service customer KYC and account validation")
@SecurityRequirement(name = "BearerAuth")
public class BeneficiaryController {

    private final BeneficiaryService beneficiaryService;

    public BeneficiaryController(BeneficiaryService beneficiaryService) {
        this.beneficiaryService = beneficiaryService;
    }

    @PostMapping
    @Operation(summary = "Add Beneficiary", description = "Validate authenticated customer KYC and beneficiary FinBank account, then save beneficiary")
    @ApiResponses({
            @ApiResponse(responseCode = "201", description = "Beneficiary added"),
            @ApiResponse(responseCode = "403", description = "Customer KYC not approved"),
            @ApiResponse(responseCode = "404", description = "Beneficiary account not found"),
            @ApiResponse(responseCode = "409", description = "Duplicate beneficiary"),
            @ApiResponse(responseCode = "422", description = "Self-beneficiary or inactive beneficiary account")
    })
    public ResponseEntity<BeneficiaryResponse> addBeneficiary(
            @Parameter(hidden = true) @AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody AddBeneficiaryRequest request) {
        String identitySubject = SecurityUtils.getAuthenticatedSubject(jwt);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(beneficiaryService.addBeneficiary(identitySubject, request));
    }

    @GetMapping
    @Operation(summary = "List Beneficiaries", description = "List all beneficiaries owned by the authenticated customer")
    public ResponseEntity<List<BeneficiaryResponse>> listBeneficiaries(
            @Parameter(hidden = true) @AuthenticationPrincipal Jwt jwt) {
        String identitySubject = SecurityUtils.getAuthenticatedSubject(jwt);
        return ResponseEntity.ok(beneficiaryService.listBeneficiaries(identitySubject));
    }

    @GetMapping("/{beneficiaryId}")
    @Operation(summary = "Get Beneficiary", description = "Fetch a single beneficiary owned by the authenticated customer")
    public ResponseEntity<BeneficiaryResponse> getBeneficiary(
            @Parameter(hidden = true) @AuthenticationPrincipal Jwt jwt,
            @PathVariable String beneficiaryId) {
        String identitySubject = SecurityUtils.getAuthenticatedSubject(jwt);
        return ResponseEntity.ok(beneficiaryService.getBeneficiary(identitySubject, beneficiaryId));
    }

    @PutMapping("/{beneficiaryId}")
    @Operation(summary = "Update Beneficiary", description = "Edit beneficiary details and re-validate account if changed")
    public ResponseEntity<BeneficiaryResponse> updateBeneficiary(
            @Parameter(hidden = true) @AuthenticationPrincipal Jwt jwt,
            @PathVariable String beneficiaryId,
            @Valid @RequestBody UpdateBeneficiaryRequest request) {
        String identitySubject = SecurityUtils.getAuthenticatedSubject(jwt);
        return ResponseEntity.ok(beneficiaryService.updateBeneficiary(identitySubject, beneficiaryId, request));
    }

    @PatchMapping("/{beneficiaryId}")
    @Operation(summary = "Patch Beneficiary", description = "Partially update beneficiary details and re-validate account if changed")
    public ResponseEntity<BeneficiaryResponse> patchBeneficiary(
            @Parameter(hidden = true) @AuthenticationPrincipal Jwt jwt,
            @PathVariable String beneficiaryId,
            @Valid @RequestBody UpdateBeneficiaryRequest request) {
        String identitySubject = SecurityUtils.getAuthenticatedSubject(jwt);
        return ResponseEntity.ok(beneficiaryService.updateBeneficiary(identitySubject, beneficiaryId, request));
    }

    @PostMapping("/{beneficiaryId}/validate")
    @Operation(summary = "Re-validate Beneficiary Account", description = "Validate beneficiary account status against Account Service")
    public ResponseEntity<BeneficiaryResponse> revalidateBeneficiary(
            @Parameter(hidden = true) @AuthenticationPrincipal Jwt jwt,
            @PathVariable String beneficiaryId) {
        String identitySubject = SecurityUtils.getAuthenticatedSubject(jwt);
        return ResponseEntity.ok(beneficiaryService.revalidateBeneficiary(identitySubject, beneficiaryId));
    }

    @DeleteMapping("/{beneficiaryId}")
    @Operation(summary = "Delete Beneficiary", description = "Delete a beneficiary owned by the authenticated customer")
    public ResponseEntity<Void> deleteBeneficiary(
            @Parameter(hidden = true) @AuthenticationPrincipal Jwt jwt,
            @PathVariable String beneficiaryId) {
        String identitySubject = SecurityUtils.getAuthenticatedSubject(jwt);
        beneficiaryService.deleteBeneficiary(identitySubject, beneficiaryId);
        return ResponseEntity.noContent().build();
    }
}
