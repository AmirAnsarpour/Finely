# Built from apps/web. The NEXT_PUBLIC_ values are written into the pages, so changing one needs a new build.
FROM node:24-alpine AS build
WORKDIR /app
RUN npm install -g bun@1.4.4
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
ARG NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY NEXT_PUBLIC_VAPID_PUBLIC_KEY NEXT_PUBLIC_TURNSTILE_SITE_KEY NEXT_PUBLIC_CONTACT
ENV NEXT_TELEMETRY_DISABLED=1 STANDALONE=1
RUN node_modules/.bin/next build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
CMD ["node", "server.js"]
