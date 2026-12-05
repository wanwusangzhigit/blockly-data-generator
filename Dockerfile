# 仅用于本地 / 可信内网起服务，不是安全沙箱。
# std 源码、可执行文件与 validator 仍由本进程直接执行，无任何隔离。
# 详见 README「安全警示：本地可信模式」——禁止暴露公网。
FROM node:24-slim

# better-sqlite3 缺少预编译二进制时需要本地编译工具兜底。
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY . .
RUN npm ci --no-audit --no-fund && npm run build

ENV NODE_ENV=production \
    PORT=3000 \
    GEN_DATA_DIR=/app/data
VOLUME ["/app/data"]
EXPOSE 3000

CMD ["npm", "start"]
