# The check worker's image: a browser (Chromium, from Microsoft's Playwright image), ffmpeg, Tesseract and yt-dlp, and the worker bundle.
# Built in AWS CodeBuild by `npm run infra -- build`; nothing is built on the owner's machine.
# The image tag must match the playwright version in packages/probes (1.66.0).
FROM mcr.microsoft.com/playwright:v1.66.0-noble
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg tesseract-ocr tesseract-ocr-eng python3-pip \
 && pip3 install --no-cache-dir --break-system-packages yt-dlp \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY worker.mjs ./
# Fail the build, not a job, if the tools or Node's SQLite full-text search (the video index) are missing.
RUN node -e "const {DatabaseSync}=require('node:sqlite');new DatabaseSync(':memory:').exec('create virtual table t using fts5(x)')" \
 && ffmpeg -version >/dev/null && tesseract --version >/dev/null && yt-dlp --version >/dev/null
USER pwuser
ENV NODE_OPTIONS=--no-warnings
CMD ["node", "worker.mjs"]
