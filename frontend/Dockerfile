# syntax=docker/dockerfile:1

# ---- Etapa 1: build de la dApp con Node ----
FROM node:22-alpine AS build
WORKDIR /app

# Instalación reproducible a partir del lockfile.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# ---- Etapa 2: servir dist/ con nginx ----
FROM nginx:1.27-alpine AS runtime

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
