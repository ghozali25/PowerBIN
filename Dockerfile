# PowerBIN web (portfolio demo): Svelte frontend + Rust HTTP server.
# Multi-arch friendly: build on/for the target arch (e.g. linux/arm64 on an
# ARM VPS) — no cross-compilation hacks, just `docker build` there or
# `docker buildx build --platform linux/arm64` elsewhere.
#
#   docker build -t powerbin-web .
#   docker run -d --name powerbin-web --memory=1g -p 8080:8080 \
#     -v powerbin-data:/data powerbin-web
#
# Then open http://<host>:8080/ (gallery) or /d/acme-outfitters (sample).
# Publish a dashboard:
#   curl -F slug=my-report -F title="My Report" -F file=@report.pbix \
#     http://<host>:8080/api/dashboards

FROM node:24-bookworm-slim AS frontend
WORKDIR /build/app
COPY app/package.json app/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts
COPY app ./
RUN npm run build

FROM rust:1-bookworm AS server
WORKDIR /build
COPY . .
# Stamp the source commit into the binary so /api/version identifies the
# exact deploy: docker build --build-arg POWERBIN_COMMIT=$(git rev-parse --short HEAD) .
ARG POWERBIN_COMMIT=unknown
ENV POWERBIN_COMMIT=$POWERBIN_COMMIT
# BuildKit cache mounts keep the cargo registry + incremental target dir on
# the builder between builds, so a redeploy after a small change recompiles
# only the touched crates instead of the whole workspace (first ARM build
# took ~38 min; cached rebuilds are minutes). The binary is copied out of
# the cache mount in the same step.
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/build/target \
    cargo build --release -p powerbin-web --locked \
    && cp /build/target/release/powerbin-web /usr/local/bin/powerbin-web

FROM debian:bookworm-slim
RUN useradd --system --create-home powerbin \
    && mkdir -p /data /srv/powerbin/static /srv/powerbin/sample \
    && chown -R powerbin /data /srv/powerbin
COPY --from=server /usr/local/bin/powerbin-web /usr/local/bin/powerbin-web
COPY --from=frontend /build/app/dist /srv/powerbin/static
# Bundled sample dashboard (Acme Outfitters), published at /d/acme-outfitters.
COPY reference/examples/acme-outfitters /srv/powerbin/sample
USER powerbin
ENV POWERBIN_BIND=0.0.0.0:8080 \
    POWERBIN_DATA_DIR=/data \
    POWERBIN_STATIC_DIR=/srv/powerbin/static \
    POWERBIN_SAMPLE_DIR=/srv/powerbin/sample
EXPOSE 8080
VOLUME ["/data"]
CMD ["powerbin-web"]
