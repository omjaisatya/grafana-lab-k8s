FROM node:20.18.1-alpine3.20

WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev && npm cache clean --force

COPY src ./src
RUN chown -R node:node /app
USER node

EXPOSE 4000
CMD ["node", "src/server.js"]
