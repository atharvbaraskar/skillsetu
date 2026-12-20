# PostgreSQL 16 with PostGIS for the public server (ARM and x86). Built from the official
# postgres image and the PostgreSQL project's own PostGIS package, because postgis/postgis
# publishes x86 images only. Local development keeps postgis/postgis.
FROM postgres:16-bookworm@sha256:13549a9e842d6c688c77087e518976f54fa998fb961eeb642e9f86ff0af27caa
RUN apt-get update \
    && apt-get install -y --no-install-recommends postgresql-16-postgis-3 postgresql-16-postgis-3-scripts \
    && rm -rf /var/lib/apt/lists/*
# Like postgis/postgis: the extension exists in the application database from the first start.
COPY 10-postgis.sql /docker-entrypoint-initdb.d/
