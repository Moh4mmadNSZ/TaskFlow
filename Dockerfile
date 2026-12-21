# syntax=docker/dockerfile:1

FROM golang:1.26-alpine AS build

WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/taskflow .

FROM alpine:3.22

RUN apk add --no-cache ca-certificates \
    && addgroup -S taskflow \
    && adduser -S -G taskflow taskflow \
    && mkdir -p /app/data \
    && chown -R taskflow:taskflow /app

WORKDIR /app
COPY --from=build /out/taskflow /usr/local/bin/taskflow

USER taskflow
ENV PORT=8080 \
    DATABASE_PATH=/app/data/taskflow.db

EXPOSE 8080
VOLUME ["/app/data"]

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/health >/dev/null || exit 1

ENTRYPOINT ["taskflow"]
