# 数独编辑与解题台 —— 一键构建镜像（多阶段）
FROM node:22-bookworm-slim AS build
WORKDIR /app

# 容器内使用国内镜像源安装依赖
RUN npm config set registry https://registry.npmmirror.com

COPY package.json package-lock.json* ./
# 有 lock 文件时走 ci（可复现），否则回退 install
RUN if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi

COPY tsconfig.json vite.config.ts index.html ./
COPY src ./src
RUN npm run build

# 生产镜像：nginx 托管静态资源
FROM nginx:1.27-alpine AS runtime
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=10s --timeout=3s CMD wget -qO- http://127.0.0.1/ >/dev/null 2>&1 || exit 1
CMD ["nginx", "-g", "daemon off;"]
