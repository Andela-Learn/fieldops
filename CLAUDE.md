# fieldops

## Overview
fieldops is a field-service platform with a scheduling API, a notifications
worker, a billing service and a shared package.

## Guidelines
- You are an expert senior engineer.
- Think step by step before making any change.
- IMPORTANT: Never break the build.
- Use 2-space indentation and single quotes.
- Only change one file at a time.
- Store timestamps in UTC. Format them only in src/format/time.ts.
- Never edit files under packages/shared/generated/. Change the OpenAPI
  spec and run `pnpm codegen`.
- Never commit .env files.
- Run `pnpm test` from the service folder, not the repository root.

## Release process
1. Bump the version of each changed service.
2. Add an entry to CHANGELOG.md under "Unreleased".
3. Tag the release and publish it.
