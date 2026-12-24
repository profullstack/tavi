# The API target as a container: Node and the files tavi sync wrote, nothing else.
FROM node:24-alpine
WORKDIR /app
# The program is app.wasm, or program.mjs for a full-language one.
COPY server.mjs app.json openapi.json app.wasm* program.mjs* ./
# Server features and the packages they use. Both folders are empty for a program without any.
COPY features ./features
COPY vendor ./vendor
ENV HOST=0.0.0.0 PORT=8080
EXPOSE 8080
USER node
CMD ["node", "server.mjs"]
