# SoleCost yedek sunucu imajı (Vercel kullanılamazsa Render vb. üzerinde çalışır). Kılavuz: docs/KURTARMA.md
# Derleme: docker build -t solecost .
# Çalıştırma: docker run -p 3000:3000 -e DATABASE_URL=... -e DIRECT_URL=... -e NEXTAUTH_SECRET=... -e NEXTAUTH_URL=... solecost

# Tam bookworm imajı: Prisma'nın ihtiyaç duyduğu OpenSSL ve sertifikalar hazır gelir (derlemede paket indirilmez)
FROM node:22-bookworm AS base
WORKDIR /app

# Bağımlılıklar
FROM base AS deps
COPY package.json package-lock.json .npmrc ./
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund

# Derleme (veritabanına bağlanmaz; NEXT_PUBLIC_* değerleri derleme anında gömülür)
FROM base AS build
ARG NEXT_PUBLIC_SUPPORT_EMAIL
ARG NEXT_PUBLIC_PLAY_STORE_URL
ARG NEXT_PUBLIC_APP_STORE_URL
ARG NEXT_PUBLIC_LEGAL_ENTITY
ARG NEXT_PUBLIC_LEGAL_ADDRESS
ENV NEXT_TELEMETRY_DISABLED=1 STANDALONE=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate && npx next build

# Çalışma imajı: yalnız bağımsız çıktı, root olmayan kullanıcı
FROM base AS run
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=6s --start-period=20s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
