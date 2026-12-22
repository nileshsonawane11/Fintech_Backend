FROM maven:3.9.9-eclipse-temurin-21-alpine AS builder
WORKDIR /build

COPY pom.xml .
COPY api-gateway/pom.xml api-gateway/pom.xml
RUN mvn -B -f api-gateway/pom.xml dependency:go-offline

COPY api-gateway/src api-gateway/src
RUN mvn -B -f api-gateway/pom.xml clean package -Dmaven.test.skip=true

FROM eclipse-temurin:21-jre-alpine AS runtime
RUN addgroup -S finbank && adduser -S finbank -G finbank
WORKDIR /app

COPY --from=builder --chown=finbank:finbank /build/api-gateway/target/*.jar /app/app.jar
USER finbank:finbank

EXPOSE 8080
ENV SPRING_PROFILES_ACTIVE="local" \
    SERVER_PORT="8080" \
    EUREKA_SERVER_URL="http://host.docker.internal:8761/eureka/" \
    JWT_PUBLIC_KEY_PATH="classpath:/keys/public.pem" \
    JWT_ISSUER="identity-service" \
    CORS_ALLOWED_ORIGINS="http://localhost:5173,http://localhost:5174,http://localhost" \
    JAVA_OPTS="-XX:+UseContainerSupport -XX:MaxRAMPercentage=75.0 -XX:InitialRAMPercentage=50.0 -XX:+ExitOnOutOfMemoryError -Djava.security.egd=file:/dev/./urandom"

HEALTHCHECK --interval=20s --timeout=5s --start-period=300s --retries=10 \
  CMD wget -qO- http://127.0.0.1:8080/actuator/health | grep -q '"status":"UP"' || exit 1

ENTRYPOINT ["sh", "-c", "exec java $JAVA_OPTS -jar /app/app.jar"]
