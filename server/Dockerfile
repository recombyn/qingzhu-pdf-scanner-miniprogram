FROM node:22-alpine

WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY server.js pdf-service.js ./

ENV PORT=8791
EXPOSE 8791

CMD ["node", "server.js"]
