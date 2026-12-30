FROM node:22-alpine
RUN apk add --no-cache tzdata
WORKDIR /app
COPY --chown=root:root *.js ./
COPY --chown=root:root public ./public
RUN mkdir /data /backups && chown node:node /data /backups
USER node
ENV DATA_DIR=/data BACKUP_DIR=/backups BIND=0.0.0.0 BEHIND_PROXY=1
VOLUME ["/data", "/backups"]
HEALTHCHECK CMD wget -qO- http://127.0.0.1:8080/health || exit 1
CMD ["node", "server.js"]
