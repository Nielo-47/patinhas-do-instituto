# PocketBase v0.40.6 — last release hosted on GitHub, checksum-verified.
# Same binary the repo pins in infra docs; keep this ARG in sync with
# docker-compose.yml health expectations and the README.
FROM alpine:3.20

ARG PB_VERSION=0.40.6
ARG PB_ARCH=linux_amd64

RUN apk add --no-cache ca-certificates curl unzip \
    && curl -fsSL \
      "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_${PB_ARCH}.zip" \
      -o /tmp/pb.zip \
    && echo "0e1f609158ed945f809f8a02ae012aa0427129c66ebb63c1aee76f2c0309373f  /tmp/pb.zip" | sha256sum -c - \
    && unzip -o /tmp/pb.zip pocketbase -d /usr/local/bin/ \
    && chmod +x /usr/local/bin/pocketbase \
    && rm /tmp/pb.zip \
    && adduser -D -u 1000 pbuser \
    && mkdir -p /pb_data /pb_migrations /pb_hooks \
    && chown -R pbuser:pbuser /pb_data /pb_migrations /pb_hooks /usr/local/bin/pocketbase

USER pbuser

EXPOSE 8090

ENTRYPOINT ["/usr/local/bin/pocketbase"]
CMD ["serve", \
     "--http=0.0.0.0:8090", \
     "--dir=/pb_data", \
     "--migrationsDir=/pb_migrations", \
     "--hooksDir=/pb_hooks", \
     "--hooksWatch=false"]
