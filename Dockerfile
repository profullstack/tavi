FROM node:24-bookworm-slim
WORKDIR /srv/tavi
COPY --chown=node:node server.mjs package.json ./
COPY --chown=node:node src/ src/
COPY --chown=node:node cookbook/Tavi-Cookbook.* cookbook/
COPY --chown=node:node out/site/ out/site/
RUN mkdir /data && chown node:node /data
USER node
ENV HOST=0.0.0.0 PORT=8080 DATA_DIR=/data COOKBOOK=/srv/tavi/cookbook/Tavi-Cookbook.pdf
EXPOSE 8080
CMD ["node","server.mjs"]
