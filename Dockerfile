# 仅供已获授权的部署环境使用。本地共创在仓库根目录运行 node tools/dev.mjs。
FROM node:24-bookworm-slim AS web
WORKDIR /app/liquid-glass
COPY liquid-glass/package.json liquid-glass/pnpm-lock.yaml liquid-glass/pnpm-workspace.yaml ./
RUN corepack enable pnpm && pnpm install --frozen-lockfile
COPY liquid-glass/ ./
COPY prototype/src/ /app/prototype/src/
ARG SWAN_PUBLIC_ORIGIN
ENV SWAN_PUBLIC_ORIGIN=${SWAN_PUBLIC_ORIGIN}
RUN node -e "const u=new URL(process.env.SWAN_PUBLIC_ORIGIN); if(u.protocol!=='https:' || u.origin!==process.env.SWAN_PUBLIC_ORIGIN) process.exit(1)" \
    && pnpm build && pnpm exec tsc --noEmit && node scripts/file-build.mjs

FROM node:24-bookworm-slim AS runtime
WORKDIR /app/prototype
RUN apt-get update && apt-get install -y --no-install-recommends python3 ca-certificates fonts-dejavu-core fonts-noto-cjk \
    && rm -rf /var/lib/apt/lists/* && install -d -o node -g node -m 0700 .data
COPY prototype/package.json prototype/package-lock.json ./
# Preview compilation uses esbuild and Tailwind at request time.
RUN npm ci --include=dev --no-audit --no-fund && npm cache clean --force
COPY prototype/server.mjs prototype/roadmap.json ./
COPY prototype/src/ ./src/
COPY --from=web /app/prototype/dist/dashboard.html ./dist/dashboard.html
COPY --from=web /app/liquid-glass/.output/public/ /app/liquid-glass/.output/public/
COPY liquid-glass/package.json liquid-glass/LICENSE liquid-glass/upstream.json /app/liquid-glass/
# Node loads the shared TypeScript catalogue directly, including translations.
COPY liquid-glass/src/ /app/liquid-glass/src/
ENV NODE_ENV=production
USER node
ARG SWAN_PUBLIC_ORIGIN
# 以非特权用户和临时数据库检查最终镜像，不连接运行中的站点。
RUN SWAN_PUBLIC_ORIGIN="${SWAN_PUBLIC_ORIGIN}" node src/launch-check.mjs
CMD ["node", "server.mjs"]
