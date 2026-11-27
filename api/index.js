// Vercel Function: the NestJS API served under /v1 on the same domain as the web app.
require('reflect-metadata');
const express = require('express');
const { NestFactory } = require('@nestjs/core');
const { ExpressAdapter } = require('@nestjs/platform-express');
const { AppModule } = require('../apps/api/dist/app.module');
const { configureApp } = require('../apps/api/dist/bootstrap');

// Serverless: few connections per instance; prefer the direct (unpooled) Neon URL.
if (process.env.DATABASE_URL_UNPOOLED) process.env.DATABASE_URL = process.env.DATABASE_URL_UNPOOLED;

let ready;
function getServer() {
  ready ??= (async () => {
    const server = express();
    const app = await NestFactory.create(AppModule, new ExpressAdapter(server), { logger: ['error', 'warn'] });
    configureApp(app);
    await app.init();
    return server;
  })();
  return ready;
}

module.exports = async (req, res) => {
  const server = await getServer();
  server(req, res);
};
