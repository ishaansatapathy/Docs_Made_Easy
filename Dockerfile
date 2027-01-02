# The site in one image. It holds no keys: they come from outside when it starts, from docs/.env on our own server or from the variables at Railway.
FROM node:24-slim AS build
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npx next build && rm -rf .next/cache && npm prune --omit=dev

FROM node:24-slim
# Railway names another PORT.
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 ENGINE_DATA=/data PORT=5180 HOME=/home/node
WORKDIR /app
RUN mkdir /data && chown node:node /data
COPY --from=build --chown=node:node /app ./
EXPOSE 5180
HEALTHCHECK --interval=30s --start-period=60s --start-interval=2s --timeout=5s CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/api/health`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
# A disk that Railway puts at /data belongs to root. We take it over, and then the site runs as somebody who may do nothing else.
CMD ["sh", "-c", "chown node:node /data && exec setpriv --reuid=node --regid=node --init-groups --no-new-privs node node_modules/next/dist/bin/next start -p $PORT"]
