FROM node:22
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npx prisma generate && npm run build
ENV NODE_ENV=production DATA_DIR=/data DATABASE_URL=file:/data/dev.db
CMD ["sh", "start.sh"]
