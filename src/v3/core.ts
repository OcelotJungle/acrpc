import SuperJSON from "superjson";
import { z } from "zod";

export const methods = ["get", "post", "put", "patch", "delete"] as const;
export const methodSchema = z.enum(methods).default("get").catch("get");
export type Method = z.infer<typeof methodSchema>;

export type Transformer = {
  serialize: (data: unknown) => string;
  deserialize: (data: string) => unknown;
  contentType: string;
};

export const jsonTransformer = {
  serialize: JSON.stringify,
  deserialize: JSON.parse,
  contentType: "application/json",
} satisfies Transformer;

export const superjsonTransformer = {
  serialize: SuperJSON.stringify,
  deserialize: SuperJSON.parse,
  contentType: "application/json",
} satisfies Transformer;
