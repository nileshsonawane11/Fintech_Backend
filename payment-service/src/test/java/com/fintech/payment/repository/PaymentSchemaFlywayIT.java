package com.fintech.payment.repository;

import com.fintech.payment.entity.PaymentFeeConfig;
import com.fintech.payment.entity.PaymentLimitConfig;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:payment_flyway_test;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1;INIT=CREATE DOMAIN IF NOT EXISTS TIMESTAMPTZ AS TIMESTAMP WITH TIME ZONE",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.hibernate.ddl-auto=validate",
        "spring.flyway.enabled=true",
        "eureka.client.enabled=false",
        "spring.cloud.discovery.enabled=false",
        "spring.cloud.service-registry.auto-registration.enabled=false",
        "spring.kafka.admin.auto-create=false",
        "spring.kafka.listener.auto-startup=false",
        "payment.reconciliation.enabled=false"
})
@ActiveProfiles("test")
class PaymentSchemaFlywayIT {

    // H2's PostgreSQL mode lacks multi-column ALTER and targeted ON CONFLICT.
    // Translate only those dialect differences in an isolated copy. Production Flyway
    // resources and their checksums must remain unchanged.
    @DynamicPropertySource
    static void h2Migrations(DynamicPropertyRegistry properties) throws IOException {
        Path directory = Files.createTempDirectory("payment-migrations-");
        directory.toFile().deleteOnExit();
        var files = new PathMatchingResourcePatternResolver().getResources("classpath:db/migration/V*.sql");
        if (files.length == 0) throw new IOException("Payment migrations missing");
        for (var file : files) {
            String sql = file.getContentAsString(StandardCharsets.UTF_8);
            if (file.getFilename().startsWith("V2__")) {
                sql = sql.replaceAll(",\\s+ALTER COLUMN", "; ALTER TABLE payments ALTER COLUMN");
            }
            sql = sql.replace("BTRIM(currency)::VARCHAR(3)", "CAST(TRIM(currency) AS VARCHAR(3))")
                    .replace("ON CONFLICT (transfer_mode) DO NOTHING", "ON CONFLICT DO NOTHING");
            Files.writeString(directory.resolve(file.getFilename()), sql).toFile().deleteOnExit();
        }
        properties.add("spring.flyway.locations", () -> "filesystem:" + directory.toAbsolutePath());
    }

    @Autowired private PaymentFeeConfigRepository feeConfigRepository;
    @Autowired private PaymentLimitConfigRepository limitConfigRepository;

    @Test
    void runsAllFlywayMigrationsAndValidatesJpaSchema() {
        Optional<PaymentFeeConfig> impsFee = feeConfigRepository.findByTransferModeAndActiveTrue("IMPS");
        Optional<PaymentLimitConfig> rtgsLimit = limitConfigRepository.findByTransferModeAndActiveTrue("RTGS");

        assertTrue(impsFee.isPresent());
        assertEquals("INR", impsFee.get().getCurrency());
        assertTrue(rtgsLimit.isPresent());
    }
}
