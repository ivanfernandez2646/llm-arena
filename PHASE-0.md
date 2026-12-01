# LLM Arena — Phase 0: Project Harness

## Objective

Prepare the project context and documentation required to develop LLM Arena using the Codely Agent Harness.

This phase is exclusively for defining the project, establishing its working conventions and producing implementation-ready specifications.

The expected outcome is:

- A concise AGENTS.md.
- Project-specific skills.
- Functional and technical specifications.
- A minimal documentation structure.
- A repository prepared for future RPI plans.

Do not implement the application.

## Product context

LLM Arena is a lightweight web application to compare multiple LLMs.

Users enter a prompt, select models from a database-driven dropdown and execute the same question against several models concurrently.

The application compares:

- Time to first token (TTFT).
- Total response time.
- Tokens per second.
- Input and output tokens.
- Estimated or actual API cost.
- Provider errors and reliability.

Results are persisted and used to generate simple, useful analytics.

Cost and speed are the primary evaluation dimensions.

Models and providers must be configurable without changing application code.

## Mandatory stack

- Node.js 24 LTS.
- TypeScript.
- Astro frontend.
- Docker and Docker Compose.
- Vitest.
- Database migrations.
- Repeatable database seeds.

Research and recommend the database, backend framework and supporting libraries.

SQLite is the preferred initial database candidate.

No authentication or authorization for the initial version.

Do not replace mandatory technologies without explicit approval.

## Development context

OpenCode is the coding agent used during development, primarily with free models.

The project will use the Codely Agent Harness:

https://codely.com/en/agent-harness

The Codely harness owns the RPI workflow and its generic planning and implementation capabilities.

Do not recreate its commands, skills or workflows.

Project documentation and skills must complement the harness.

## Repository conventions

Use the following structure:

AGENTS.md

.agents/
  plans/
  skills/

docs/
  requirements.md
  architecture.md
  domain-model.md
  providers.md
  benchmarking.md
  pricing.md
  analytics.md
  persistence.md
  api.md
  frontend.md
  testing.md

Keep documentation pragmatic and concise.

Avoid redundant documents, excessive abstractions and duplicated instructions.

Use symbolic links only when necessary to provide compatibility with tools that expect alternative discovery paths. Never maintain duplicated copies of the same instructions.

## AGENTS.md

Create a concise root AGENTS.md.

It must explain:

- What the project is.
- Mandatory technical constraints.
- Important development conventions.
- Repository structure.
- Where detailed specifications live.
- Which project skills are available and when to use them.

Follow progressive disclosure.

AGENTS.md must not duplicate the contents of all specifications or skills.

## Project-specific skills

Create only useful, reusable project skills under .agents/skills/.

Initial candidates:

- provider-integration
- benchmark-metrics
- pricing
- database
- testing

Validate their usefulness before creating them.

Skills must contain actionable project-specific instructions.

Do not reproduce generic Codely harness capabilities.

Use the SKILL.md format compatible with OpenCode.

## Specifications

Produce the following Markdown specifications:

1. requirements.md
2. architecture.md
3. domain-model.md
4. providers.md
5. benchmarking.md
6. pricing.md
7. analytics.md
8. persistence.md
9. api.md
10. frontend.md
11. testing.md

Specifications must be sufficiently detailed to serve as the source of truth for subsequent RPI planning.

Document relevant decisions and unresolved questions.

Avoid speculative implementation details that have not been researched.

## Technical research

Research only what is needed to make sound project decisions:

- Astro and Node.js 24 integration.
- Backend architecture.
- Database and migration tooling.
- Provider integration and OpenAI-compatible endpoints.
- Streaming and concurrent requests.
- Latency and token measurement.
- Pricing and cost calculation.
- Docker setup.
- Vitest testing.

Prefer official documentation and primary sources.

Clearly distinguish verified facts from assumptions.

## Phase boundaries

This phase must NOT:

- Implement application features.
- Generate application source code.
- Install dependencies.
- Create actual database migrations.
- Create actual database schemas.
- Generate RPI implementation plans.
- Execute implementation workflows.

The .agents/plans directory may be created as a convention for future work, but must remain free of implementation plans during Phase 0.

## Completion criteria

Phase 0 is complete when:

- AGENTS.md is concise and follows progressive disclosure.
- Project skills are relevant and compatible with OpenCode.
- Specifications cover the functional and technical requirements.
- All documents are consistent.
- Important technical decisions are documented.
- Unresolved questions are explicitly identified.
- No application implementation has started.

At completion, provide a short report describing the created documents, decisions and outstanding questions.

Wait for explicit approval before starting subsequent work.

## Language and Communication Policy

- All communication with the user must be in **Spanish**, including questions, explanations, progress updates, technical discussions and final reports.
- This applies even when the repository documentation, specifications, skills, code identifiers or other project artifacts are written in English.
- All project artifacts must be written in **English**, including AGENTS.md, skills, specifications, architectural decisions and future RPI plans.
- Research and technical decisions must be explained and discussed with the user in Spanish.
- When researching technical topics, cross-check relevant claims against official documentation and primary sources whenever possible. Do not rely on a single source for important architectural or technical decisions.
- Clearly distinguish verified facts, recommendations, assumptions and unresolved questions.
- Preserve technical terminology in English whenever it improves precision, but explain it in Spanish when necessary.
- Do not translate project documentation into Spanish unless explicitly requested.

**In short: communicate in Spanish; produce and maintain all repository artifacts in English.**