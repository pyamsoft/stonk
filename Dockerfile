FROM node:24-slim

WORKDIR /stonk-bot

# Permissive umask
RUN umask 0022

# Copy src files
COPY package.json ./
COPY pnpm-lock.yaml ./
COPY eslint.config.mjs ./

# Build
RUN corepack enable && pnpm install

## Install OpenCode sidecar
RUN npm install -g @opencode/cli@2.4.4

# Copy entrypoint to root
COPY docker_entrypoint.sh /

# Copy environment for Production
COPY .env.prod ./.env

# Now copy project source to avoid rebuilding all layers
COPY src ./src

# run
CMD [ "/bin/sh", "/docker_entrypoint.sh" ]
