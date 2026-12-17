// Fastify static server for the HTTP comparison. Copied next to its installed packages before it runs.
//   node fastify.mjs PORT ABSOLUTE_ROOT
import Fastify from 'fastify'
import fastifyStatic from '@fastify/static'
const [port, root] = process.argv.slice(2)
const app = Fastify({logger: false})
await app.register(fastifyStatic, {root})
await app.listen({port: Number(port), host: '127.0.0.1'})
