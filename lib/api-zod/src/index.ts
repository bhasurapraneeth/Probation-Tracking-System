// Export Zod schemas generated from OpenAPI spec
export * from "./generated/api";
export * from './generated/types';

// `./generated/api` (zod schemas) and `./generated/types` (TS types) both emit
// `LoginResponse` and `UpdateSettingsBody`. Explicitly re-export them from the
// schema module to resolve the `export *` ambiguity (TS2308).
export { LoginResponse, UpdateSettingsBody } from "./generated/api";
