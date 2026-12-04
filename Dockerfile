FROM node:24-slim

WORKDIR /stonk-bot

# Permissive umask
RUN umask 0022

# Copy src files
COPY package.json ./
COPY pnpm-lock.yaml ./
COPY eslint.config.mjs ./
COPY src ./src

# Copy environment for Production
COPY .env.prod ./.env

# Copy entrypoint to root
COPY docker_entrypoint.sh /

# Build
RUN corepack enable && pnpm install

## Install OpenCode sidecar
RUN npm install -g @opencode/cli@2.4.4

# run
ENTRYPOINT [ "/bin/sh" ]
CMD [ "/docker_entrypoint.sh" ]
