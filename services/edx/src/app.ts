import express from 'express';
import { errorHandler, correlationMiddleware } from '@bdp/shared';
import { policiesRouter } from './routes/policies.js';
import { transfersRouter } from './routes/transfers.js';

export function createEDXApp() {
  const app = express();
  app.use(express.json());
  app.use(correlationMiddleware());
  app.use('/api/v1/policies', policiesRouter);
  app.use('/api/v1/transfers', transfersRouter);
  app.use(errorHandler);
  return app;
}
