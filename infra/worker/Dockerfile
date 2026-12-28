# The check worker's image: a browser (Chromium, from Microsoft's Playwright image), ffmpeg, Tesseract and yt-dlp, and the worker bundle.
# Built in AWS CodeBuild by `npm run infra -- build`; nothing is built on the owner's machine.
# The image tag must match the playwright version in packages/probes (1.66.0).
FROM mcr.microsoft.com/playwright:v1.66.0-noble
ARG BGUTIL_VERSION=2.0.2
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg tesseract-ocr tesseract-ocr-eng python3-pip git \
 && pip3 install --no-cache-dir --break-system-packages yt-dlp "bgutil-ytdlp-pot-provider==${BGUTIL_VERSION}" \
 && rm -rf /var/lib/apt/lists/*
# YouTube's proof-of-origin token provider (github.com/Brainicism/bgutil-ytdlp-pot-provider): a small HTTP server that yt-dlp's plugin
# asks for tokens, for addresses YouTube serves only images to. It listens on 127.0.0.1:4416 inside the task only; the site check's
# address guard blocks loopback, so a page under test cannot reach it.
RUN git clone --depth 1 --single-branch --branch ${BGUTIL_VERSION} https://github.com/Brainicism/bgutil-ytdlp-pot-provider.git /opt/bgutil \
 && cd /opt/bgutil/server && npm ci --no-audit --no-fund && npx tsc && rm -rf /opt/bgutil/.git
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY worker.mjs start.sh ./
# Fail the build, not a job, if the tools or Node's SQLite full-text search (the video index) are missing.
RUN node -e "const {DatabaseSync}=require('node:sqlite');new DatabaseSync(':memory:').exec('create virtual table t using fts5(x)')" \
 && ffmpeg -version >/dev/null && tesseract --version >/dev/null && yt-dlp --version >/dev/null && test -f /opt/bgutil/server/build/main.js \
 && chmod +x start.sh
USER pwuser
ENV NODE_OPTIONS=--no-warnings
CMD ["./start.sh"]
