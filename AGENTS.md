# AGENTS.md

Keep TypeScript on 6.x until Vue tooling supports TypeScript 7.

## Verifying bugs

- Write a failing test (not temporary)
- Ensure the bug is realistic: a bug real users/devs will encounter
- Fix it, keep bundle size impact minimal
- Refactor if possible to reduce complexity and bundle size

## Writing tests

- Write at the right layer
- Make them readable
- No redundancy

## Docs

- Natural language and sections that follow each other
- Ensure no information is duplicated across docs
- Cross reference other docs when needed
