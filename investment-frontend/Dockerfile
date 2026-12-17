# Stage 1: Build private React SPA (without source maps or embedded tokens)
FROM --platform=linux/amd64 node:22-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY public ./public
COPY src ./src

ENV GENERATE_SOURCEMAP=false
RUN npm run build && find /app/build -name '*.map' -delete

# Stage 2: Serve static bundle privately via Nginx (API & auth handled by investment-gateway)
FROM --platform=linux/amd64 nginx:alpine

COPY --from=build /app/build /usr/share/nginx/html
COPY nginx/default.conf.template /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
