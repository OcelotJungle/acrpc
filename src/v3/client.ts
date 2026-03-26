/** biome-ignore-all lint/style/noNonNullAssertion: no way */

// biome-ignore-all assist/source/organizeImports: types first
import type { z } from "zod";
import type { Method, Transformer } from "./core";
import type { Schema, SchemaEndpoint } from "./schema";

import { jsonTransformer, methodSchema } from "./core";
import { isEndpoint, retrieveSchemaEntry } from "./schema";

type ClientSchemaEndpointInput<T extends SchemaEndpoint> =
  T["input"] extends z.ZodType
    ? z.input<T["input"]>
    : T["input"] extends null
      ? never
      : unknown;

type ClientSchemaEndpointOutput<T extends SchemaEndpoint> =
  T["output"] extends z.ZodType
    ? z.output<T["output"]>
    : T["output"] extends null
      ? // biome-ignore lint/suspicious/noConfusingVoidType: required here
        void
      : unknown;

export type ClientSchemaEndpointMethod<T extends SchemaEndpoint> =
  ClientSchemaEndpointInput<T> extends never
    ? () => Promise<ClientSchemaEndpointOutput<T>>
    : (
        input: ClientSchemaEndpointInput<T>,
      ) => Promise<ClientSchemaEndpointOutput<T>>;

export type Client<TSchema extends Schema> = {
  [K in keyof TSchema]: TSchema[K] extends SchemaEndpoint
    ? ClientSchemaEndpointMethod<TSchema[K]>
    : Client<TSchema[K] & Schema>;
};

// type RetrievedSchemaEntry<
//   TSchemaEntry extends Schema,
//   TNames extends readonly string[],
// > = TNames extends [infer First extends string, ...infer Rest extends string[]]
//   ? First extends keyof TSchemaEntry
//     ? TSchemaEntry[First] extends Schema
//       ? RetrievedSchemaEntry<TSchemaEntry[First], Rest>
//       : TSchemaEntry[First] extends SchemaEndpoint
//         ? TSchemaEntry[First]
//         : never
//     : never
//   : TSchemaEntry;

// function retrieveSchemaEntry<
//   TSchema extends Schema,
//   TNames extends readonly string[],
// >(schema: TSchema, names: TNames): RetrievedSchemaEntry<TSchema, TNames>;

export type ClientOptions = {
  transformer?: Transformer;
  fetch?: typeof fetch;
  baseUrl?: string;
  methodMapping?: Readonly<Record<string, Method>>;
};

function onApplyFactoryFactory(schema: Schema, options?: ClientOptions) {
  const transformer = options?.transformer ?? jsonTransformer;
  const fetch = options?.fetch ?? globalThis.fetch;
  const baseUrl = options?.baseUrl ?? "https://127.0.0.1/";
  const methodMapping = options?.methodMapping ?? null;

  return function onApplyFactory(names: readonly string[]) {
    const schemaEntry = retrieveSchemaEntry(schema, names);

    if (!isEndpoint(schemaEntry)) {
      throw new Error(
        `Schema entry for ${names.join(".")} is not an endpoint.`,
      );
    }

    const method = methodSchema.parse(
      schemaEntry.method ?? methodMapping?.[names.at(-1)!] ?? names.at(-1)!,
    );

    const url = new URL(names.join("/"), baseUrl);

    return async function onApply(args: readonly unknown[]) {
      console.log("apply", names, args);

      let body: string | null = null;

      if (schemaEntry.input !== null) {
        const serializedInput = transformer.serialize(args[0]);

        if (method === "get") {
          url.searchParams.set("__data", serializedInput);
        } else {
          body = serializedInput;
        }
      }

      console.log(body, url.toString());

      const response = await fetch(
        url.toString(),
        Object.assign(
          {
            method,
          },
          body
            ? {
                headers: {
                  "Content-Type": transformer.contentType,
                },
                body,
              }
            : null,
        ),
      );

      const text = await response.text();

      console.log(response.status, text);

      if (!response.ok) {
        throw new Error(
          `Request failed with status ${response.status}: ${text}`,
        );
      }

      if (schemaEntry.output !== null) {
        return transformer.deserialize(text);
      }

      return;
    };
  };
}

function createProxyFactory(
  schema: Schema,
  onApplyFactory: (
    names: readonly string[],
  ) => (args: readonly unknown[]) => Promise<unknown>,
) {
  return function createProxy(names: readonly string[]) {
    const schemaEntry = retrieveSchemaEntry(schema, names);

    if (isEndpoint(schemaEntry)) {
      const onApply = onApplyFactory(names);

      return new Proxy(new Function() as unknown as Schema, {
        apply: (_: unknown, __: unknown, args: readonly unknown[]) => {
          return onApply(args);
        },
      });
    } else {
      return new Proxy({} as Schema, {
        get: (target: Schema, prop: string) => {
          if (Reflect.has(target, prop)) {
            return Reflect.get(target, prop);
          }

          const proxy = createProxy([...names, prop]);

          Reflect.defineProperty(target, prop, {
            get: () => proxy,
          });

          return proxy;
        },
      });
    }
  };
}

export function createClient<TSchema extends Schema>(
  schema: TSchema,
  options?: ClientOptions,
): Client<TSchema> {
  const createProxy = createProxyFactory(
    schema,
    onApplyFactoryFactory(schema, options),
  );

  return createProxy([]) as Client<TSchema>;

  // return new Proxy<Client<TSchema>>({} as Client<TSchema>, {
  //   get: (target: Record<string, unknown>, prop: string) => {
  //     if (prop in target) {
  //       return target[prop];
  //     }

  //     const proxy = createProxy([prop]);
  //     target[prop] = proxy;

  //     return proxy;
  //   },
  // });
}
