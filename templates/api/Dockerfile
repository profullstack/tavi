# The API target as a container: Node and the files tavi sync wrote, nothing else.
FROM node:24-alpine
WORKDIR /app
COPY server.mjs app.wasm app.json openapi.json ./
# Server features and the packages they use. Both folders are empty for a program without any.
COPY features ./features
COPY vendor ./vendor
ENV HOST=0.0.0.0 PORT=8080
EXPOSE 8080
USER node
CMD ["node", "server.mjs"]
