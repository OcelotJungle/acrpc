/** biome-ignore-all assist/source/organizeImports: they're sorted */
import type { Method } from "../core";
import type { ServerPlatformAdapter } from "../server";

import express, { Router } from "express";
import { jsonTransformer } from "../core";
import {
  AcrpcServerError,
  AcrpcServerInputError,
  AcrpcServerMetadataError,
  AcrpcServerOutputError,
  createServer,
} from "../server";
import { schema, methodMapping } from "./schema";

type ExpressServerPlatformAdapterContext = {
  req: express.Request;
  res: express.Response;
};

class ExpressServerPlatformAdapter
  implements ServerPlatformAdapter<ExpressServerPlatformAdapterContext>
{
  readonly router = Router();

  on(
    method: Method,
    path: string,
    handler: (
      data: string | null,
      ctx: ExpressServerPlatformAdapterContext,
    ) => Promise<
      { success: true; data: string | null } | { success: false; error: Error }
    >,
  ) {
    console.log("on", method, path);

    this.router[method](`/${path}`, async (req, res) => {
      const rawData = method === "get" ? req.query.__data : req.body;
      const data = rawData ? String(rawData) : null;

      const result = await handler(data, {
        req,
        res,
      });

      if (result.success) {
        res.send(result.data);

        return;
      }

      if (result.error instanceof AcrpcServerError) {
        console.error(result.error);

        if (result.error instanceof AcrpcServerInputError) {
          res.status(400).send({
            message: result.error.message,
            info: result.error.info,
            issues: result.error.issues,
          });
        } else if (result.error instanceof AcrpcServerMetadataError) {
          res.status(400).send({
            message: result.error.message,
            info: result.error.info,
          });
        } else if (result.error instanceof AcrpcServerOutputError) {
          res.status(500).send({
            message: result.error.message,
            info: result.error.info,
            issues: result.error.issues,
          });
        } else {
          res.status(500).send({
            message: result.error.message,
            info: result.error.info,
          });
        }
      }
    });
  }
}

const platformAdapter = new ExpressServerPlatformAdapter();

const server = createServer<
  typeof schema,
  { foo: number },
  ExpressServerPlatformAdapterContext
>(schema, platformAdapter, {
  transformer: jsonTransformer,
  methodMapping,
  getMetadata: async () => {
    return {
      success: true,
      data: {
        foo: 42,
      },
    };
  },
});

server.register({
  foo: {
    bar: {
      test: async (input) => {
        return input.length;
      },

      bothnull: async () => {},
    },
  },
});

express()
  .use(platformAdapter.router)
  .listen(4000, (error) => {
    if (error) {
      console.error(error);

      process.exit(1);
    }

    console.log("Listening on port 4000");
  });
