import type { z } from "zod";
import type { Method } from "./core";

export type Schema = {
  [x: string]: Schema | SchemaEndpoint;
};

export type SchemaEndpoint = {
  [isEndpointSymbol]: true;

  method?: Method | undefined;

  input: z.ZodType | null | undefined;
  output: z.ZodType | null | undefined;

  metadata: {
    parse: boolean;
    require: boolean;
  };
};

const isEndpointSymbol = Symbol("isEndpoint");
export function isEndpoint(
  schemaEntry: unknown,
): schemaEntry is SchemaEndpoint {
  return (
    schemaEntry != null &&
    typeof schemaEntry === "object" &&
    isEndpointSymbol in schemaEntry
  );
}

export function createEndpoint<
  TInput extends z.ZodType | null | undefined,
  TOutput extends z.ZodType | null | undefined,
  TMetadataParse extends boolean = true,
  TMetadataRequire extends boolean = true,
>(data: {
  input: TInput;
  output: TOutput;

  method?: Method;

  metadata?: {
    parse?: TMetadataParse;
    require?: TMetadataRequire;
  };
}) {
  return {
    [isEndpointSymbol]: true as const,

    method: data.method,

    input: data.input,
    output: data.output,

    metadata: {
      parse: (data.metadata?.parse ?? true) as TMetadataParse,
      require: (data.metadata?.require ?? true) as TMetadataRequire,
    },
  };
}

export function retrieveSchemaEntry(
  schema: Record<string, unknown>,
  names: readonly string[],
) {
  let currentSchemaEntry: unknown = schema;

  for (const name of names) {
    if (currentSchemaEntry == null) {
      throw new Error(`Schema entry not found for ${names.join(".")}.`);
    }

    if (typeof currentSchemaEntry !== "object") {
      throw new Error(`Schema entry for ${names.join(".")} is not an object.`);
    }

    currentSchemaEntry =
      name in currentSchemaEntry
        ? (currentSchemaEntry as Record<string, unknown>)[name]
        : null;
  }

  return currentSchemaEntry;
}
