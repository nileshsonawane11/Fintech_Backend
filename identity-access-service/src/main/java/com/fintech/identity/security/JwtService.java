package com.fintech.identity.security;

import com.fintech.identity.model.Customer;
import com.fintech.identity.service.AuthorizationService;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.source.ImmutableJWKSet;
import com.nimbusds.jose.jwk.source.JWKSource;
import com.nimbusds.jose.proc.SecurityContext;
import jakarta.annotation.PostConstruct;
import org.hibernate.validator.internal.util.stereotypes.Lazy;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.core.io.ResourceLoader;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.stereotype.Service;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyFactory;
import java.security.interfaces.RSAPrivateKey;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Optional;

@Service
public class JwtService {

    private final ResourceLoader resourceLoader;
    @Value("${identity.jwt.issuer}")
    private String issuer;

    @Value("${identity.jwt.access-token-minutes:15}")
    private long accessTokenMinutes;

    @Value("${identity.jwt.mfa-token-minutes:5}")
    private long mfaTokenMinutes;

    @Value("${identity.jwt.private-key-path}")
    private String privateKeyPath;

    @Value("${identity.jwt.public-key-path}")
    private String publicKeyPath;

    private RSAPrivateKey privateKey;
    private RSAPublicKey publicKey;
    private JwtEncoder encoder;
    private JwtDecoder decoder;

    @Lazy
    @Autowired(required = false)
    private AuthorizationService authorizationService;

    public JwtService(ResourceLoader resourceLoader) {
        this.resourceLoader = resourceLoader;
    }

    @PostConstruct
    public void initialize() {
        try {
            privateKey = readPrivateKey(privateKeyPath);
            publicKey = readPublicKey(publicKeyPath);

            // Build RSA key pair for JWT signing
            RSAKey rsaKey = new RSAKey.Builder(publicKey)
                    .privateKey(privateKey)
                    .keyID("fintech-rsa-1")
                    .build();

            JWKSource<SecurityContext> jwkSource =
                    new ImmutableJWKSet<>(new JWKSet(rsaKey));

            // Initialize JWT encoder
            encoder = new NimbusJwtEncoder(jwkSource);

            // Initialize JWT decoder
            NimbusJwtDecoder nimbusDecoder = NimbusJwtDecoder
                    .withPublicKey(publicKey)
                    .signatureAlgorithm(SignatureAlgorithm.RS256)
                    .build();

            // Validate issuer, expiration and standard JWT claims
            nimbusDecoder.setJwtValidator(
                    JwtValidators.createDefaultWithIssuer(issuer)
            );

            decoder = nimbusDecoder;

        } catch (Exception ex) {
            throw new IllegalStateException(
                    "Unable to initialize RSA JWT keys. Check key paths and formats.",
                    ex
            );
        }
    }

    public String createMfaToken(Customer customer, String referenceId) {
        Instant now = Instant.now();

        JwtClaimsSet claims = JwtClaimsSet.builder()
                .issuer(issuer)
                .subject(customer.getId().toString())
                .issuedAt(now)
                .expiresAt(now.plusSeconds(mfaTokenMinutes * 60))
                .claim("token_use", "MFA")
                .claim("mfa_reference_id", referenceId)
                .build();

        return encode(claims);
    }

    public String createAccessToken(Customer customer) {
        List<String> roles = null;
        List<String> permissions = null;

        if (authorizationService != null) {
            try {
                AuthorizationService.RolesAndPermissions rp =
                        authorizationService.getRolesAndEffectivePermissions(customer.getId());
                if (rp != null) {
                    roles = rp.roles();
                    permissions = rp.permissions();
                }
            } catch (Exception ignored) {
            }
        }

        if (roles == null || roles.isEmpty()) {
            roles = customer.getRole() != null
                    ? List.of(customer.getRole().name())
                    : List.of("CUSTOMER");
        }

        if (permissions == null) {
            permissions = List.of();
        }

        return createAccessToken(customer, roles, permissions);
    }

    public String createAccessToken(
            Customer customer,
            java.util.Collection<String> roles,
            java.util.Collection<String> permissions
    ) {
        Instant now = Instant.now();

        JwtClaimsSet claims = JwtClaimsSet.builder()
                .issuer(issuer)
                .subject(customer.getId().toString())
                .issuedAt(now)
                .expiresAt(now.plusSeconds(accessTokenMinutes * 60))
                .claim("token_use", "ACCESS")
                .claim("roles", roles != null ? List.copyOf(roles) : List.of())
                .claim("permissions", permissions != null ? List.copyOf(permissions) : List.of())
                .build();

        return encode(claims);
    }

    private String encode(JwtClaimsSet claims) {
        JwsHeader header = JwsHeader.with(SignatureAlgorithm.RS256)
                .keyId("fintech-rsa-1")
                .build();

        return encoder.encode(
                JwtEncoderParameters.from(header, claims)
        ).getTokenValue();
    }

    public JwtDecoder jwtDecoder() {
        return decoder;
    }

    public long getAccessTokenSeconds() {
        return accessTokenMinutes * 60;
    }

    private RSAPrivateKey readPrivateKey(String location)
            throws Exception {

        Resource resource = resourceLoader.getResource(location);

        try (InputStream inputStream = resource.getInputStream()) {

            String pem = new String(
                    inputStream.readAllBytes(),
                    StandardCharsets.UTF_8
            );

            pem = pem
                    .replace("-----BEGIN PRIVATE KEY-----", "")
                    .replace("-----END PRIVATE KEY-----", "")
                    .replaceAll("\\s", "");

            byte[] bytes = Base64.getDecoder().decode(pem);

            return (RSAPrivateKey) KeyFactory.getInstance("RSA")
                    .generatePrivate(new PKCS8EncodedKeySpec(bytes));
        }
    }

    private RSAPublicKey readPublicKey(String location)
            throws Exception {

        Resource resource = resourceLoader.getResource(location);

        try (InputStream inputStream = resource.getInputStream()) {

            String pem = new String(
                    inputStream.readAllBytes(),
                    StandardCharsets.UTF_8
            );

            pem = pem
                    .replace("-----BEGIN PUBLIC KEY-----", "")
                    .replace("-----END PUBLIC KEY-----", "")
                    .replaceAll("\\s", "");

            byte[] bytes = Base64.getDecoder().decode(pem);

            return (RSAPublicKey) KeyFactory.getInstance("RSA")
                    .generatePublic(new X509EncodedKeySpec(bytes));
        }
    }
}