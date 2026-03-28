import express from 'express';
import { errorHandler, correlationMiddleware } from '@bdp/shared';
import { schedulesRouter } from './routes/schedules.js';

export function createDJSApp() {
  const app = express();
  app.use(express.json());
  app.use(correlationMiddleware());
  app.use('/api/v1/schedules', schedulesRouter);
  app.use(errorHandler);
  return app;
}
