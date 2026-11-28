FROM node:22-slim

WORKDIR /app

ENV NODE_OPTIONS="--max-old-space-size=384"

COPY package.json package-lock.json* ./
RUN npm install --no-audit --no-fund && npm cache clean --force

COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["node", "server.ts"]
