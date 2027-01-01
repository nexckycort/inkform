#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
"${JAVA_HOME:+$JAVA_HOME/bin/}javac" --release 24 -d "$stage" InkformColors.java
cd "$stage"
printf 'Premain-Class: InkformColors\nBoot-Class-Path: inkform.jar\n' > manifest
"${JAVA_HOME:+$JAVA_HOME/bin/}jar" cfm inkform.jar manifest InkformColors.class
docker build -t inkform-apksim:local -f - . <<'DOCKER'
FROM ghcr.io/aglose/apksim:0.112.0@sha256:ea954acb05647648e8313190542f0e57f2f61b7f4ef0f182a8a5dde2cf61b107
COPY inkform.jar /opt/inkform.jar
ENV JAVA_TOOL_OPTIONS="-javaagent:/opt/inkform.jar"
DOCKER
