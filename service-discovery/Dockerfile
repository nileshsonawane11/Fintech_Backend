# syntax=docker/dockerfile:1
FROM maven:3.9.9-eclipse-temurin-21-alpine AS builder
WORKDIR /build

COPY service-discovery/pom.xml service-discovery/pom.xml
RUN mvn -B -f service-discovery/pom.xml dependency:go-offline

COPY service-discovery/src service-discovery/src
RUN mvn -B -f service-discovery/pom.xml clean package -Dmaven.test.skip=true

FROM eclipse-temurin:21-jre-alpine AS runtime
RUN addgroup -S finbank && adduser -S finbank -G finbank
WORKDIR /app

COPY --from=builder --chown=finbank:finbank /build/service-discovery/target/*.jar /app/app.jar
USER finbank:finbank

EXPOSE 8761
ENV SPRING_PROFILES_ACTIVE="local" \
    SERVER_PORT="8761" \
    EUREKA_HOSTNAME="service-discovery" \
    JAVA_OPTS="-XX:+UseContainerSupport -XX:MaxRAMPercentage=75.0 -XX:InitialRAMPercentage=50.0 -XX:+ExitOnOutOfMemoryError -Djava.security.egd=file:/dev/./urandom"

HEALTHCHECK --interval=30s --timeout=5s --start-period=45s --retries=3 \
  CMD wget -qO- http://localhost:8761/actuator/health | grep -q '"status":"UP"' || exit 1

ENTRYPOINT ["sh", "-c", "exec java $JAVA_OPTS -jar /app/app.jar"]
