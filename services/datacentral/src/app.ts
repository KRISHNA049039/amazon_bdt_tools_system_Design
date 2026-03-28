import express from 'express';
import { errorHandler, correlationMiddleware } from '@bdp/shared';
import { datasetsRouter } from './routes/datasets.js';

export function createDataCentralApp() {
  const app = express();
  app.use(express.json());
  app.use(correlationMiddleware());
  app.use('/api/v1/datasets', datasetsRouter);
  app.use(errorHandler);
  return app;
}
