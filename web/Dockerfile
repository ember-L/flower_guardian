# 基础镜像与 npm 源均可通过 --build-arg 覆盖；默认国内加速源。
ARG NODE_IMAGE=node:22-bookworm-slim
ARG NGINX_IMAGE=nginx:stable-alpine
FROM ${NODE_IMAGE} AS build

ARG NPM_REGISTRY=https://registry.npmmirror.com

WORKDIR /web
COPY web/package.json web/package-lock.json web/.npmrc ./
# package-lock.json 里的 resolved 指向 npmmirror；replace-registry-host=always
# 让 NPM_REGISTRY 真正生效（否则 npm 只替换官方 registry 主机）。
RUN PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm ci --registry="${NPM_REGISTRY}" \
        --replace-registry-host=always --no-audit --no-fund
COPY web/index.html web/tsconfig*.json web/vite.config.ts ./
COPY web/admin ./admin
COPY web/public ./public
COPY web/scripts ./scripts
COPY web/src ./src
RUN npm run build

FROM ${NGINX_IMAGE}
COPY web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /web/dist /usr/share/nginx/html
