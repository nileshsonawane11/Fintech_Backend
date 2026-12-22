package com.fintech.gateway.config;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyFactory;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.X509EncodedKeySpec;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.Resource;
import org.springframework.core.io.ResourceLoader;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.reactive.EnableWebFluxSecurity;
import org.springframework.security.config.web.server.ServerHttpSecurity;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusReactiveJwtDecoder;
import org.springframework.security.oauth2.jwt.ReactiveJwtDecoder;
import org.springframework.security.web.server.SecurityWebFilterChain;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.reactive.CorsConfigurationSource;
import org.springframework.web.cors.reactive.UrlBasedCorsConfigurationSource;

@Configuration
@EnableWebFluxSecurity
public class JwtSecurityConfig {

    private final ResourceLoader resourceLoader;
    @Value("${jwt.public-key-path:./keys/public.pem}")
    private String publicKeyPath;

    @Value("${jwt.issuer}")
    private String issuer;

    @Value("${app.cors.allowed-origins:http://localhost:5173,http://localhost:5174}")
    private String corsAllowedOrigins;

    public JwtSecurityConfig(ResourceLoader resourceLoader) {
        this.resourceLoader = resourceLoader;
    }


    @Bean
    public SecurityWebFilterChain securityWebFilterChain(
            ServerHttpSecurity http) {

        return http
                .cors(Customizer.withDefaults())
                .csrf(ServerHttpSecurity.CsrfSpec::disable)
                .httpBasic(ServerHttpSecurity.HttpBasicSpec::disable)
                .formLogin(ServerHttpSecurity.FormLoginSpec::disable)

                .authorizeExchange(exchanges -> exchanges
                        // Centralized Swagger UI and OpenAPI documentation resources
                        .pathMatchers(
                                "/swagger-ui.html",
                                "/swagger-ui/**",
                                "/v3/api-docs",
                                "/v3/api-docs/**",
                                "/webjars/**",
                                "/identity/v3/api-docs",
                                "/identity/v3/api-docs/**",
                                "/customer/v3/api-docs",
                                "/customer/v3/api-docs/**",
                                "/ledger/v3/api-docs",
                                "/ledger/v3/api-docs/**",
                                "/account/v3/api-docs",
                                "/account/v3/api-docs/**",
                                "/payment/v3/api-docs",
                                "/payment/v3/api-docs/**",
                                "/card/v3/api-docs",
                                "/card/v3/api-docs/**",
                                "/public/api/v1/card-products",
                                "/public/api/v1/card-products/**",
                                "/loan/v3/api-docs",
                                "/loan/v3/api-docs/**",
                                "/investment/v3/api-docs",
                                "/investment/v3/api-docs/**",
                                "/notification/v3/api-docs",
                                "/notification/v3/api-docs/**"
                        ).permitAll()

                        // Registration, login, MFA and refresh endpoints
                        .pathMatchers(
                                "/api/v1/auth/**",
                                "/api/v1/account-products",
                                "/api/v1/accounts/unregistered",
                                "/api/v1/accounts/apply-unregistered",
                                "/api/v1/customers/",
                                "/api/v1/loans/products",
                                "/api/v1/loans/products/**",
                                "/api/v1/loans/webhooks/**",
                                "/api/v1/payments/webhooks/**",
                                "/api/v1/investments/products",
                                "/api/v1/investments/products/**",
                                "/api/v1/investments/calculators/**"
                        ).permitAll()

                        // Health endpoint
                        .pathMatchers(
                                "/actuator/health",
                                "/actuator/health/**"
                        ).permitAll()

                        // All remaining routes require a valid JWT
                        .anyExchange().authenticated()
                )

                .oauth2ResourceServer(oauth2 ->
                        oauth2.jwt(Customizer.withDefaults())
                )

                .build();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration configuration = new CorsConfiguration();
        List<String> origins = Arrays.stream(corsAllowedOrigins.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .toList();
        configuration.setAllowedOrigins(origins);
        configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        configuration.setAllowedHeaders(List.of("*"));
        configuration.setAllowCredentials(true);
        // Reuse successful browser preflights. Each API call still requires authorization.
        configuration.setMaxAge(600L);

        // This is now utilizing org.springframework.web.cors.reactive.UrlBasedCorsConfigurationSource
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }

    @Bean
    public ReactiveJwtDecoder jwtDecoder() throws Exception {

        RSAPublicKey publicKey = readPublicKey(publicKeyPath);

        NimbusReactiveJwtDecoder decoder =
                NimbusReactiveJwtDecoder
                        .withPublicKey(publicKey)
                        .build();

        // Validate issuer, expiration and not-before timestamps.
        OAuth2TokenValidator<Jwt> issuerValidator =
                JwtValidators.createDefaultWithIssuer(issuer);

        // Reject MFA tokens and any token that isn't an ACCESS token.
        OAuth2TokenValidator<Jwt> accessTokenValidator = jwt -> {

            String tokenUse = jwt.getClaimAsString("token_use");

            if ("ACCESS".equals(tokenUse)) {
                return OAuth2TokenValidatorResult.success();
            }

            OAuth2Error error = new OAuth2Error(
                    "invalid_token",
                    "A valid access token is required.",
                    null
            );

            return OAuth2TokenValidatorResult.failure(error);
        };

        decoder.setJwtValidator(
                new DelegatingOAuth2TokenValidator<>(
                        issuerValidator,
                        accessTokenValidator
                )
        );

        return decoder;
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
