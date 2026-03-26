/** biome-ignore-all lint/style/noNonNullAssertion: no way */

// biome-ignore assist/source/organizeImports: types first
import type { Result } from "./lib";
import type { Method, Transformer } from "./core";
import type { Schema, SchemaEndpoint } from "./schema";

import { z } from "zod";
import { trycatch } from "./lib";
import { jsonTransformer, methodSchema } from "./core";
import { isEndpoint, retrieveSchemaEntry } from "./schema";

export abstract class AcrpcServerError extends Error {
  readonly info: string;

  constructor(message: string, info: string, options?: ErrorOptions) {
    super(message, options);

    this.info = info;
  }
}

export class AcrpcServerInputError extends AcrpcServerError {
  readonly issues: readonly z.core.$ZodIssue[];

  constructor(
    info: string,
    issues: readonly z.core.$ZodIssue[],
    options?: ErrorOptions,
  ) {
    super("Input validation error", info, options);

    this.issues = issues;
  }
}

export class AcrpcServerMetadataError extends AcrpcServerError {
  constructor(info: string, options?: ErrorOptions) {
    super("Metadata validation error", info, options);
  }
}

export class AcrpcServerOutputError extends AcrpcServerError {
  readonly issues: readonly z.core.$ZodIssue[];

  constructor(
    info: string,
    issues: readonly z.core.$ZodIssue[],
    options?: ErrorOptions,
  ) {
    super("Output validation error", info, options);

    this.issues = issues;
  }
}

export class AcrpcServerInternalError extends AcrpcServerError {
  constructor(info: string, options?: ErrorOptions) {
    super("Internal error", info, options);
  }
}

type ServerEndpointHandlerInput<T extends SchemaEndpoint> =
  T["input"] extends z.ZodType
    ? z.infer<T["input"]>
    : T["input"] extends null
      ? never
      : unknown;

type ServerEndpointHandlerOutput<T extends SchemaEndpoint> =
  T["output"] extends z.ZodType
    ? z.infer<T["output"]>
    : T["output"] extends null
      ? // biome-ignore lint/suspicious/noConfusingVoidType: required here
        void
      : unknown;

type ServerEndpointHandlerMetadata<
  TEndpoint extends SchemaEndpoint,
  TMetadata = never,
> = TEndpoint["metadata"]["parse"] extends false
  ? never
  : TEndpoint["metadata"]["require"] extends false
    ? null
    : TMetadata;

export type ServerEndpointHandler<
  TEndpoint extends SchemaEndpoint,
  TMetadata = never,
> = (
  input: ServerEndpointHandlerInput<TEndpoint>,
  metadata: ServerEndpointHandlerMetadata<TEndpoint, TMetadata>,
) => Promise<ServerEndpointHandlerOutput<TEndpoint>>;

export type RegisterableSchema<T extends Schema> = {
  [K in keyof T]?: T[K] extends SchemaEndpoint
    ? ServerEndpointHandler<T[K]>
    : T[K] extends Schema
      ? RegisterableSchema<T[K]>
      : never;
};

export type ServerPlatformAdapter<T> = {
  on(
    method: Method,
    path: string,
    handler: (
      data: string | null,
      ctx: T,
    ) => Promise<
      { success: true; data: string | null } | { success: false; error: Error }
    >,
  ): void;
};

function parseInput(
  schemaEntry: SchemaEndpoint,
  transformer: Transformer,
  rawInput: unknown,
): Result<unknown> {
  if (schemaEntry.input === null) {
    return {
      success: true,
      data: null,
    };
  }

  if (typeof rawInput !== "string" || !rawInput) {
    return {
      success: false,
      error: new Error("No input provided"),
    };
  }

  const deserializedInput = transformer.deserialize(rawInput);

  if (!schemaEntry.input) {
    return {
      success: true,
      data: deserializedInput,
    };
  }

  const parsedInput = schemaEntry.input.safeParse(deserializedInput);

  if (parsedInput.success) {
    return {
      success: true,
      data: parsedInput.data,
    };
  }

  return {
    success: false,
    error: new AcrpcServerInputError(
      parsedInput.error.message,
      parsedInput.error.issues,
    ),
  };
}

function serializeOutput(
  schemaEntry: SchemaEndpoint,
  transformer: Transformer,
  rawOutput: unknown,
) {
  if (schemaEntry.output === null) {
    return null;
  }

  if (!schemaEntry.output) {
    return transformer.serialize(rawOutput);
  }

  const parsedOutput = schemaEntry.output.safeParse(rawOutput);

  if (parsedOutput.success) {
    return transformer.serialize(parsedOutput.data);
  }

  throw new Error(parsedOutput.error.message);
}

export function createServer<
  TSchema extends Schema,
  TMetadata = never,
  TPlatformAdapterContext = unknown,
>(
  schema: TSchema,
  platformAdapter: ServerPlatformAdapter<TPlatformAdapterContext>,
  options?: {
    transformer?: Transformer;
    methodMapping?: Readonly<Record<string, Method>>;
    getMetadata?: (
      ctx: TPlatformAdapterContext,
      isRequired: boolean,
    ) => Promise<Result<TMetadata | null>>;
  },
) {
  const transformer = options?.transformer ?? jsonTransformer;
  const methodMapping = options?.methodMapping ?? null;
  const getMetadata = options?.getMetadata ?? null;

  return {
    register: (handlers: RegisterableSchema<TSchema>) => {
      function registerEntries(
        names: readonly string[],
        entry:
          | RegisterableSchema<TSchema>
          | ((input: unknown, metadata: unknown) => Promise<unknown>),
      ) {
        if (typeof entry === "function") {
          const schemaEntry = retrieveSchemaEntry(schema, names);

          if (!isEndpoint(schemaEntry)) {
            throw new Error(
              `Schema entry for ${names.join(".")} is not an endpoint.`,
            );
          }

          const method = methodSchema.parse(
            schemaEntry.method ??
              methodMapping?.[names.at(-1)!] ??
              names.at(-1)!,
          );

          platformAdapter.on(method, names.join("/"), async (data, ctx) => {
            try {
              const input = parseInput(schemaEntry, transformer, data);

              // console.log("input =", input);

              if (!input.success) {
                const issues =
                  input.error instanceof z.ZodError ? input.error.issues : [];

                return {
                  success: false,
                  error: new AcrpcServerInputError(
                    input.error instanceof AcrpcServerError
                      ? input.error.info
                      : input.error.message,
                    issues,
                    {
                      cause: input.error,
                    },
                  ),
                };
              }

              const metadata = schemaEntry.metadata.parse
                ? ((await getMetadata?.(ctx, schemaEntry.metadata.require)) ??
                  null)
                : null;

              // console.log("metadata =", metadata);

              if (schemaEntry.metadata.require && metadata === null) {
                return {
                  success: false,
                  error: new AcrpcServerMetadataError(
                    "Metadata is required but could not be parsed",
                  ),
                };
              }

              const rawOutput = await entry(input.data, metadata).then(
                (data) => ({ success: true as const, data }),
                (error) => ({
                  success: false as const,
                  error:
                    error instanceof Error ? error : new Error(String(error)),
                }),
              );

              // console.log("rawOutput =", rawOutput);

              if (!rawOutput.success) {
                return {
                  success: false,
                  error: new AcrpcServerInternalError(rawOutput.error.message, {
                    cause: rawOutput.error,
                  }),
                };
              }

              const output = trycatch(() =>
                serializeOutput(schemaEntry, transformer, rawOutput.data),
              );

              // console.log("output =", output);

              if (!output.success) {
                const issues =
                  output.error instanceof z.ZodError ? output.error.issues : [];

                return {
                  success: false,
                  error: new AcrpcServerOutputError(
                    output.error.message,
                    issues,
                    {
                      cause: output.error,
                    },
                  ),
                };
              }

              return { success: true, data: output.data };
            } catch (error) {
              return {
                success: false,
                error:
                  error instanceof Error
                    ? new AcrpcServerInternalError(error.message, {
                        cause: error,
                      })
                    : new AcrpcServerInternalError(String(error)),
              };
            }
          });
        }

        for (const [name, childEntry] of Object.entries(entry)) {
          registerEntries([...names, name], childEntry);
        }
      }

      registerEntries([], handlers);
    },
  };
}
