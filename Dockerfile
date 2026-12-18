# Carlton CRM website: build the React app, then serve it with nginx.
# The Convex backend runs separately (your self-hosted Convex instance).

# ---- build ----
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# The browser talks to Convex directly, so its URL is baked in at build time.
ARG VITE_CONVEX_URL
RUN test -n "$VITE_CONVEX_URL" || (echo "VITE_CONVEX_URL build argument is required" && exit 1)
ENV VITE_CONVEX_URL=$VITE_CONVEX_URL
RUN npx tsc -p . && npx vite build

# ---- serve ----
FROM nginx:1.29-alpine
ARG VITE_CONVEX_URL
RUN rm /etc/nginx/conf.d/default.conf
COPY docker/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY docker/security-headers.inc /etc/nginx/security-headers.inc
# Let the browser talk to the Convex backend (https for calls, wss for live updates) and nothing else.
RUN origin=$(echo "$VITE_CONVEX_URL" | sed -E 's#^(https?://[^/]+).*#\1#') && \
    ws=$(echo "$origin" | sed 's#^http#ws#') && \
    sed -i "s#__CONVEX_ORIGINS__#$origin $ws#" /etc/nginx/security-headers.inc && \
    ! grep -q __CONVEX_ORIGINS__ /etc/nginx/security-headers.inc
COPY --from=build /app/dist /usr/share/nginx/html
# Defaults; docker-compose.yml sets these.
ENV WEB_PORT=3230 \
    CONVEX_SITE_UPSTREAM=http://127.0.0.1:3221
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- "http://127.0.0.1:${WEB_PORT}/healthz" || exit 1
