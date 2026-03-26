import type { Schema } from "../schema";
import { z } from "zod";
import { createEndpoint as e } from "../schema";

export const methodMapping = {
  get: "get",
  create: "post",
  upsert: "put",
  update: "patch",
  delete: "delete",
} as const;

export const schema = {
  foo: {
    bar: {
      test: e({
        input: z.string(),
        output: z.number(),
      }),

      inputnull: e({
        input: null,
        output: z.number(),
      }),

      outputnull: e({
        input: z.string(),
        output: null,
      }),

      bothnull: e({
        input: null,
        output: null,
      }),

      inputundefined: e({
        input: undefined,
        output: z.number(),
      }),

      outputundefined: e({
        input: z.string(),
        output: undefined,
      }),

      bothundefined: e({
        input: undefined,
        output: undefined,
      }),

      inputnulloutputundefined: e({
        input: null,
        output: undefined,
      }),

      inputundefinedoutputnull: e({
        input: undefined,
        output: null,
      }),
    },
  },
} satisfies Schema;
