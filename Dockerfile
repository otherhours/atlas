FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY index.html ./
COPY src ./src
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app
ENV ATLAS_MODE=demo NODE_ENV=production ATLAS_HOST=0.0.0.0 ATLAS_PORT=4173
COPY --from=build /app/dist ./dist
COPY src/server ./src/server
COPY src/modules/*.mjs ./src/modules/
COPY examples ./examples
COPY scripts/check-config.mjs ./scripts/
COPY package.json LICENSE THIRD-PARTY-NOTICES.txt ./
USER node
EXPOSE 4173
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD node -e "fetch('http://127.0.0.1:'+(process.env.ATLAS_PORT||4173)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "src/server/main.mjs"]
