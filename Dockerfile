FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN --mount=type=secret,id=build_ca if [ -f /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi; npm ci --fetch-retries=1 --no-audit --no-fund
COPY public ./public
COPY app.mjs atlas.mjs orbit.mjs build.mjs demo.json types.mjs ./
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/public ./public
COPY server.mjs provision.mjs reset.mjs seed.mjs ged.mjs types.mjs schema.sql ./
RUN mkdir private && chown node:node private && chmod 700 private && chmod -R a+rX public node_modules && chmod a+r *.mjs schema.sql
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --start-period=5s --timeout=5s CMD ["node","-e","fetch('http://127.0.0.1:3000/api/setup-status').then(r=>process.exit(r.ok?0:1))"]
CMD ["node","server.mjs"]
