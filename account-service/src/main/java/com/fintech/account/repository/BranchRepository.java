package com.fintech.account.repository;

import com.fintech.account.entity.Branch;
import com.fintech.account.enums.BranchStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface BranchRepository extends JpaRepository<Branch, UUID> {

    Optional<Branch> findByIfscCodeIgnoreCase(String ifscCode);

    Optional<Branch> findByBranchCodeIgnoreCase(String branchCode);

    boolean existsByIfscCodeIgnoreCase(String ifscCode);

    boolean existsByIfscCodeIgnoreCaseAndIdNot(String ifscCode, UUID id);

    boolean existsByBranchCodeIgnoreCase(String branchCode);

    boolean existsByBranchCodeIgnoreCaseAndIdNot(String branchCode, UUID id);

    List<Branch> findByStatusOrderByBranchNameAsc(BranchStatus status);

    List<Branch> findAllByOrderByBranchNameAsc();
}
