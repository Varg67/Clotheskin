# Code standards

## Language and structure

- Use JavaScript ESM and English names that describe the role in the domain. Use `observation` for facts confirmed by the current answer, `reading` for the displayed state and `settings` for user choices. Preserve persisted field names and Workshop contract names.
- Give each function one observable responsibility. Use guard clauses for distinct outcomes. Extract logic when it expresses its own rule or can serve callers with the same contract. Treat ESLint's limits on function length, parameters and complexity as prompts to review responsibilities.
- Write technical comments and JSDoc in English. Document side effects, failure behavior, limits, compatibility or intent when the code cannot express them alone. Use labels such as `INVARIANT`, `PRIVACY` and `WORKSHOP CONTRACT` when they help readers find a rule.
- Use JSDoc at I/O and structured data boundaries. Distinct types can represent missing, invalid and confirmed data. In CSS and HTML, document layout and accessibility constraints when they are easy to overlook.

## Contracts and effects

- Validate inputs at the boundary and retain support for compatible legacy files. When a status read fails, stop dependent writes and return a public error that omits scene content.
- Keep scheduling, normalization, parsing and projection rules pure. Inject the clock and adapter in tests. The scene time drives domain transitions, and the execution clock drives process deadlines.
- Apply consent at the outbound boundary. Use stable failure categories and keep raw process output, arguments and Kin content out of diagnostics.
- Render panel data as text. Include the screen's referenced assets in its installation files. Preserve the language, feedback, focus and announcements of affected flows.

## Verification

See [AGENTS.md](../../AGENTS.md) for the project checks. Regression tests should exercise the path receiving the input and assert effects such as a file, result, note or DOM change. For removals, inspect manifests, event registrations, selectors, generated assets and persisted formats. For performance measurements, record the scope, tools, workload and environment. For Workshop evidence, identify the use of a local harness, the official CLI in mock mode or an authenticated live run.
