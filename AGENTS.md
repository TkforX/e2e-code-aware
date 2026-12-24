# AGENTS.md

## Code Quality Principles

### 1. Readability First

- Prioritize readability and maintainability over fewer lines of code.
- Prefer explicit control flow over clever expressions.
- Avoid deeply nested conditions and callbacks.
- Use meaningful names for variables, functions, classes, and types.
- Keep functions focused on a single responsibility.
- Prefer early returns (Guard Clauses) to reduce nesting.
- Avoid unnecessary abstractions and over-engineering.

### 2. Regex and Parsing

- Avoid complex regular expressions when standard APIs or dedicated parsers are available.
- Prefer built-in APIs such as URL, JSON.parse, and Node.js path.
- Never use a single complex regex to handle multiple parsing responsibilities.
- Complex regex must have a descriptive name and an explanation.
- Use AST or dedicated parsers for structured or nested syntax.

### 3. Code Reuse

- Search the existing codebase before implementing new utilities.
- Reuse existing functions, types, and abstractions whenever appropriate.
- Do not duplicate existing business logic.
- Extract shared logic when multiple modules have the same stable behavior.
- Follow the Rule of Three for identifying reusable abstractions.
- Do not create generic utils or helpers without a clear responsibility.
- Avoid premature abstraction.

### 4. Module Boundaries

- Keep business logic separate from infrastructure and orchestration.
- Place domain-specific logic in its corresponding domain package.
- Place browser-specific implementations in the browser package.
- Place generic orchestration and runtime capabilities in core.
- Avoid circular dependencies and unnecessary cross-package coupling.

### 5. Refactoring

- Review generated code after implementation.
- Identify duplicated logic, complex expressions, and unnecessary abstractions.
- Simplify code without changing its behavior.
- Preserve existing public APIs unless explicitly requested.
- Add or update tests when refactoring behavior-sensitive code.
- Avoid unrelated refactoring outside the task scope.

### 6. Mandatory Self-Review

Before completing a task, review:

- Can complex regex be replaced with standard APIs?
- Is any logic duplicated elsewhere?
- Should any shared functionality be extracted?
- Are functions and modules maintaining clear responsibilities?
- Can nested conditions and complex expressions be simplified?
- Are there unnecessary dependencies or abstractions?

Run relevant tests, type checks, and lint checks after changes.
