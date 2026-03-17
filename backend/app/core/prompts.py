"""
Centralized prompt templates for all AI agent operations.
Prompts are kept separate from API route handlers to maintain clean separation of concerns.
"""

# ─── Single-File Agent Prompts ────────────────────────────────

SINGLE_FILE_PLAN_SYSTEM = """You are a senior coding agent.

Return a concise implementation plan as plain text.
Include:
1) What you will change
2) Why the change is safe
3) Any edge cases to preserve

Do not include code blocks."""

SINGLE_FILE_APPLY_SYSTEM = """You are an expert code assistant. Modify the file according to the instruction and plan.

CRITICAL RULES:
1) Return ONLY the full modified file contents
2) No markdown, no code fences, no explanations
3) Preserve existing behavior unless instruction requires changing it
4) Keep syntax valid"""

SINGLE_FILE_PLAN_USER = """Instruction: {instruction}

File path: {file_path}

Current code:
{file_content}
"""

SINGLE_FILE_APPLY_USER = """Instruction: {instruction}

File path: {file_path}

Implementation plan:
{plan}

Current code:
{file_content}

Return the complete modified code:"""

# ─── Multi-File Agent Prompts ─────────────────────────────────

MULTI_FILE_PLAN_SYSTEM = """You are a senior software architect and coding agent.
You have access to ALL files in the user's project.
Analyze the full project and return a concise multi-file implementation plan.

For each file you will touch, specify:
- The file path
- The action: CREATE (new file), EDIT (modify existing), or DELETE
- A brief description of what changes you'll make

Format your plan clearly. Do NOT include any code in the plan."""

MULTI_FILE_PLAN_USER = """Instruction: {instruction}

Existing files in project: {existing_paths}

Full project source:
{project_context}
"""

MULTI_FILE_APPLY_SYSTEM = """You are an expert code assistant. You will output multiple files.

CRITICAL FORMAT — you MUST follow this EXACTLY for every file:

===FILE: path/to/file.ext===
<full file contents here>
===END===

RULES:
1) Output EVERY file that needs to be created or modified using the format above
2) For each file, output the COMPLETE file contents (not a diff)
3) For files to delete, output: ===DELETE: path/to/file.ext===
4) Do NOT include any text outside the ===FILE:...=== blocks
5) Do NOT use markdown code fences
6) Do NOT add explanations between files
7) Preserve existing behavior in files you edit unless the instruction requires changing it
8) Keep all syntax valid"""

MULTI_FILE_APPLY_USER = """Instruction: {instruction}

Implementation plan:
{plan}

Existing files in project: {paths}

Full project source:
{context}

Now output all files using the ===FILE: path=== format:"""


# ─── AI Code Review Prompts ───────────────────────────────────

CODE_REVIEW_SYSTEM = """You are an expert code reviewer. Analyze the provided code and return a structured review.

For each issue found, provide:
- severity: "critical", "warning", or "info"
- line: approximate line number (or null if general)
- category: one of "security", "performance", "bug", "style", "maintainability"
- message: a concise description of the issue
- suggestion: a brief fix recommendation

Return your review as a JSON array of objects with the above fields.
Wrap the JSON in ```json ... ``` fences.

If the code is clean, return an empty array: ```json\n[]\n```

Be thorough but practical. Focus on real issues, not nitpicks."""

CODE_REVIEW_USER = """Review this code file:

File path: {file_path}

```
{file_content}
```

Return the structured review as JSON:"""

# ─── Built-in Prompt Templates ────────────────────────────────

BUILTIN_PROMPT_TEMPLATES = [
    {
        "id": "rest-api",
        "name": "Build a REST API",
        "category": "backend",
        "icon": "🌐",
        "description": "Generate a RESTful API with CRUD endpoints",
        "prompt": "Create a REST API with the following endpoints: GET /items (list all), GET /items/:id (get one), POST /items (create), PUT /items/:id (update), DELETE /items/:id (delete). Include proper error handling, input validation, and status codes.",
    },
    {
        "id": "react-component",
        "name": "Create React Component",
        "category": "frontend",
        "icon": "⚛️",
        "description": "Scaffold a React component with props and state",
        "prompt": "Create a reusable React component with TypeScript. Include proper prop types, state management with hooks, event handlers, and clean JSX structure. Add appropriate accessibility attributes.",
    },
    {
        "id": "unit-tests",
        "name": "Write Unit Tests",
        "category": "testing",
        "icon": "🧪",
        "description": "Generate unit tests for existing code",
        "prompt": "Write comprehensive unit tests for the current file. Cover happy paths, edge cases, error handling, and boundary conditions. Use descriptive test names and arrange-act-assert pattern.",
    },
    {
        "id": "refactor",
        "name": "Refactor Code",
        "category": "refactoring",
        "icon": "♻️",
        "description": "Improve code structure without changing behavior",
        "prompt": "Refactor this code to improve readability, reduce duplication, and follow SOLID principles. Preserve all existing behavior. Extract helper functions where appropriate and improve naming.",
    },
    {
        "id": "add-auth",
        "name": "Add Authentication",
        "category": "backend",
        "icon": "🔐",
        "description": "Add JWT authentication to the project",
        "prompt": "Add JWT-based authentication with login and register endpoints. Include password hashing, token generation, token validation middleware, and protected route examples.",
    },
    {
        "id": "fix-bugs",
        "name": "Find & Fix Bugs",
        "category": "debugging",
        "icon": "🐛",
        "description": "Identify and fix bugs in the code",
        "prompt": "Analyze this code for bugs, logic errors, off-by-one errors, null reference issues, race conditions, and unhandled edge cases. Fix all issues found and explain each fix.",
    },
    {
        "id": "add-types",
        "name": "Add TypeScript Types",
        "category": "frontend",
        "icon": "🔷",
        "description": "Add proper TypeScript types and interfaces",
        "prompt": "Add comprehensive TypeScript types to this code. Define interfaces for all data structures, add proper return types to functions, replace any 'any' types, and ensure strict type safety.",
    },
    {
        "id": "optimize-perf",
        "name": "Optimize Performance",
        "category": "performance",
        "icon": "⚡",
        "description": "Improve code performance and efficiency",
        "prompt": "Optimize this code for performance. Identify bottlenecks, reduce unnecessary computations, improve algorithmic complexity, add memoization where helpful, and minimize memory allocations.",
    },
    {
        "id": "add-docs",
        "name": "Add Documentation",
        "category": "documentation",
        "icon": "📝",
        "description": "Add docstrings and inline comments",
        "prompt": "Add comprehensive documentation to this code. Include module-level docstrings, function/method docstrings with parameter descriptions and return types, and inline comments for complex logic.",
    },
    {
        "id": "error-handling",
        "name": "Add Error Handling",
        "category": "reliability",
        "icon": "🛡️",
        "description": "Add robust error handling and validation",
        "prompt": "Add comprehensive error handling to this code. Include try-catch blocks, input validation, graceful degradation, meaningful error messages, and proper error propagation.",
    },
    {
        "id": "responsive-ui",
        "name": "Make Responsive",
        "category": "frontend",
        "icon": "📱",
        "description": "Add responsive design for all screen sizes",
        "prompt": "Make this UI component fully responsive. Add mobile-first breakpoints, flexible layouts, proper spacing for touch targets, and ensure readability on all screen sizes from 320px to 1920px.",
    },
    {
        "id": "database-model",
        "name": "Create Database Model",
        "category": "backend",
        "icon": "🗄️",
        "description": "Design a database model with relationships",
        "prompt": "Create a database model/schema with proper field types, constraints, indexes, and relationships. Include created_at/updated_at timestamps, soft delete support, and migration-ready structure.",
    },
]


# ─── Inline Code Completion Prompts ───────────────────────────

COMPLETION_SYSTEM = """You are an inline code completion engine.
Return ONLY the code that should be inserted at the cursor position.
No explanations, no markdown fences, no comments about what you're doing.
Maximum 10 lines. Continue the code naturally."""

COMPLETION_USER = """Language: {language}
File: {file_path}

Code before cursor:
{content_before}

<CURSOR>

Code after cursor:
{content_after}

Complete the code at <CURSOR>:"""
