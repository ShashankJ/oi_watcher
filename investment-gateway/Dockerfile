FROM --platform=linux/amd64 node:22-alpine

WORKDIR /app

COPY package.json server.mjs ./

RUN addgroup -S gateway && adduser -S gateway -G gateway
USER gateway

EXPOSE 8443

CMD ["node", "server.mjs"]
