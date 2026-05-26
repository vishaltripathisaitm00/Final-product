FROM rust:1.88-bookworm AS builder
WORKDIR /src

COPY Cargo.toml Cargo.lock build.rs ./
COPY crates ./crates
COPY config.example.yaml ./config.example.yaml

RUN cargo build --release -p indrajala-cli

FROM debian:bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*

RUN useradd --system --home /var/lib/indrajala --shell /usr/sbin/nologin indrajala \
    && mkdir -p /etc/indrajala /var/lib/indrajala /var/log/indrajala /var/backups/indrajala \
    && chown -R indrajala:indrajala /etc/indrajala /var/lib/indrajala /var/log/indrajala /var/backups/indrajala

COPY --from=builder /src/target/release/indrajala /usr/local/bin/indrajala
COPY config.example.yaml /etc/indrajala/config.yaml

USER indrajala
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/indrajala"]
CMD ["serve", "--config", "/etc/indrajala/config.yaml"]
