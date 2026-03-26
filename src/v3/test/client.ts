import { createClient } from "../client";
import { jsonTransformer } from "../core";
import { methodMapping, schema } from "./schema";

export const client = createClient(schema, {
  transformer: jsonTransformer,
  baseUrl: "http://localhost:4000",
  methodMapping,
});

await client.foo.bar.test("123456").then(console.log).catch(console.error);
await client.foo.bar.test("1234567890").then(console.log).catch(console.error);
await client.foo.bar.test("1").then(console.log).catch(console.error);
await client.foo.bar.test("").then(console.log).catch(console.error);
// await client.foo.bar.test().then(console.log).catch(console.error);
// await client.foo.bar.test(16).then(console.log).catch(console.error);
// await client.foo.bar
//   .test(new Error("123456"))
//   .then(console.log)
//   .catch(console.error);
await client.foo.bar.bothnull().then(console.log).catch(console.error);
