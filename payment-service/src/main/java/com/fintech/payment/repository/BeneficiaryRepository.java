package com.fintech.payment.repository;

import com.fintech.payment.entity.Beneficiary;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface BeneficiaryRepository extends JpaRepository<Beneficiary, UUID> {

    List<Beneficiary> findByIdentitySubjectOrderByCreatedAtDesc(String identitySubject);

    Optional<Beneficiary> findByBeneficiaryId(String beneficiaryId);

    boolean existsByIdentitySubjectAndAccountNumberAndIfscIgnoreCase(
            String identitySubject, String accountNumber, String ifsc);
}
