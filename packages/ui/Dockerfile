FROM node:26.15.1-alpine AS base
LABEL org.label-schema.name="ocelot.social:ui"
LABEL org.label-schema.description="UI Component Library for ocelot.social"
LABEL org.label-schema.usage="https://github.com/Ocelot-Social-Community/Ocelot-Social/blob/master/packages/ui/README.md"
LABEL org.label-schema.url="https://ocelot.social"
LABEL org.label-schema.vcs-url="https://github.com/Ocelot-Social-Community/Ocelot-Social/tree/master/packages/ui"
LABEL org.label-schema.vendor="ocelot.social Community"
LABEL org.label-schema.schema-version="1.0"
LABEL maintainer="devops@ocelot.social"
RUN mkdir -p /app
WORKDIR /app

FROM base AS development
ENV NODE_ENV="development"
EXPOSE 6006
# Storybook 10.6.2+ listens on 127.0.0.1 by default: inside a container that is the container's own
# loopback, which the published port 6006 does not reach. Listen on all interfaces instead.
# `--host 0.0.0.0` switches Storybook's host check off unless core.allowedHosts is set (see
# .storybook/main.ts), and docker-compose.override.yml publishes the port on the host's loopback only.
CMD ["/bin/sh", "-c", "npm install && npm run dev -- --host 0.0.0.0"]

FROM base AS build
COPY package*.json ./
RUN npm ci
COPY . .
# Storybook's ocelot.social scheme reads the webapp's tokens and fonts as ../../webapp, which from /app
# is /webapp. They come from a build context of their own, named `webapp`:
#   docker build --build-context webapp=../../webapp --target production .
COPY --from=webapp assets/css /webapp/assets/css
COPY --from=webapp static/fonts /webapp/static/fonts
RUN npm run storybook:build

FROM nginx:alpine AS production
LABEL org.label-schema.name="ocelot.social:ui-storybook"
LABEL org.label-schema.description="UI Component Library Storybook for ocelot.social"
COPY --from=build /app/storybook-static /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
