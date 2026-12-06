FROM cgr.dev/chainguard/minio@sha256:3afa53f93cbc0f3301d3d0fb455a66462b0195f0010d587c2f589dcec0a6627e AS distribution

FROM alpine:3.24
RUN apk upgrade --no-cache && apk add --no-cache ca-certificates \
    && install -d -o 65532 -g 65532 /data /home/minio
COPY --from=distribution /usr/bin/minio /usr/local/bin/minio
COPY LICENSE.minio /usr/share/licenses/minio/LICENSE
ENV HOME=/home/minio
USER 65532:65532
EXPOSE 9000 9001
ENTRYPOINT ["/usr/local/bin/minio"]
