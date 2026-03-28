import express from 'express';
import { errorHandler, correlationMiddleware } from '@bdp/shared';
import { namespacesRouter } from './routes/namespaces.js';

export function createAndesApp() {
  const app = express();
  app.use(express.json());
  app.use(correlationMiddleware());
  app.use('/api/v1/namespaces', namespacesRouter);
  app.use(errorHandler);
  return app;
}
