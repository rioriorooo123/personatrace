FROM node:22-alpine
WORKDIR /app
COPY server ./server
ENV NODE_ENV=production
ENV PORT=8787
ENV HOST=0.0.0.0
ENV DATA_PATH=/data/personatrace-sync.json
RUN mkdir -p /data
VOLUME ["/data"]
EXPOSE 8787
CMD ["node", "server/index.js"]
