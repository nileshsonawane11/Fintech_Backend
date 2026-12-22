# syntax=docker/dockerfile:1
FROM maven:3.9.9-eclipse-temurin-21-alpine AS builder
WORKDIR /build

COPY pom.xml .
COPY customer-service/pom.xml customer-service/pom.xml
RUN mvn -B -f customer-service/pom.xml dependency:go-offline

COPY customer-service/src customer-service/src
RUN mvn -B -f customer-service/pom.xml clean package -Dmaven.test.skip=true

FROM eclipse-temurin:21-jre-alpine AS runtime
RUN addgroup -S finbank && adduser -S finbank -G finbank \
    && mkdir -p /app/data/kyc-documents && chown -R finbank:finbank /app
WORKDIR /app

COPY --from=builder --chown=finbank:finbank /build/customer-service/target/*.jar /app/app.jar
USER finbank:finbank

EXPOSE 8084
ENV SPRING_PROFILES_ACTIVE="local" \
    SERVER_PORT="8084" \
    CUSTOMER_DB_URL="jdbc:postgresql://host.docker.internal:5432/fintech_customer" \
    KAFKA_BOOTSTRAP_SERVERS="host.docker.internal:9092" \
    APP_KAFKA_ENABLED="true" \
    EUREKA_SERVER_URL="http://host.docker.internal:8761/eureka/" \
    JWT_PUBLIC_KEY_PATH="classpath:keys/public.pem" \
    FINBANK_KYC_STORAGE_PATH="/app/data/kyc-documents" \
    JAVA_OPTS="-XX:+UseContainerSupport -XX:MaxRAMPercentage=75.0 -XX:InitialRAMPercentage=50.0 -XX:+ExitOnOutOfMemoryError -Djava.security.egd=file:/dev/./urandom"

HEALTHCHECK --interval=20s --timeout=5s --start-period=180s --retries=5 \
  CMD wget -qO- http://127.0.0.1:8084/actuator/health | grep -q '"status":"UP"' || exit 1

ENTRYPOINT ["sh", "-c", "exec java $JAVA_OPTS -jar /app/app.jar"]
