# syntax=docker/dockerfile:1
FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production

# Install dependencies first (cached unless package*.json changes)
COPY package*.json ./
RUN npm install --omit=dev --no-audit --no-fund

COPY . .

# Don't run as root
USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1

CMD ["node", "app.js"]
