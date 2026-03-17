# AI CodeBox

A full-stack, AI-powered coding workspace that runs entirely in Docker. Write, review, execute, and iterate on code with multi-LLM support, an integrated terminal, and intelligent code assistance — all from your browser.

![AI CodeBox](https://img.shields.io/badge/AI-CodeBox-blue?style=for-the-badge)
![Docker](https://img.shields.io/badge/Docker-Ready-2496ED?style=for-the-badge&logo=docker&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-green?style=for-the-badge)

## Showcase

### Screenshots

<table>
  <tr>
    <td><img src="docs/screenshot-3.png" alt="Code Execution" width="400"/></td>
    <td><img src="docs/screenshot-4.png" alt="AI Agent" width="400"/></td>
  </tr>
  <tr>
    <td><img src="docs/screenshot-7.png" alt="Editor & Workspace" width="100"/></td>
    <td><img src="docs/screenshot-2.png" alt="File Management" width="700"/></td>
  </tr>
  <tr>
    <td><img src="docs/screenshot-5.png" alt="AI Code Review" width="400"/></td>
    <td><img src="docs/screenshot-6.png" alt="AI Chat" width="400"/></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="docs/screenshot-1.png" alt="Prompt Templates" width="400"/></td>
  </tr>
</table>

### Demo Videos

- [Demo 1 — Code Execution & Editor](docs/demo-1.webm)
- [Demo 2 — AI Agent & Chat](docs/demo-2.webm)

> **Note:** If the videos don't render on GitHub, download them from the [`docs/`](docs/) folder.

## Features

### AI-Powered Development
- **Multi-LLM Support** — OpenAI, Anthropic (Claude), Google (Gemini), Groq, Mistral, DeepSeek, Ollama (local)
- **AI Agent** — Single-file and multi-file generation with plan/apply workflow
- **AI Code Review** — Streaming analysis with color-coded severity badges (critical, warning, info, suggestion)
- **AI Inline Auto-Complete** — Ghost text suggestions powered by your chosen LLM, with 300ms debounce
- **AI Chat** — Streaming conversations with session management and context awareness
- **Prompt Templates** — 12 built-in templates for common tasks (explain, refactor, debug, test, document, etc.)

### Editor & Workspace
- **Monaco Editor** — VS Code-grade editing with syntax highlighting, multi-tab support, and folder tree
- **Markdown Preview** — Side-by-side live preview with scroll sync and theme-aware rendering
- **File Search** — Fuzzy file finder with `Ctrl+P` / `Cmd+P` shortcut and keyboard navigation
- **XTerm.js Terminal** — Full terminal emulator with ANSI color support and resizable panel
- **Code Execution** — Run code in sandboxed Docker containers with streaming output
- **Dark / Light Theme** — System-aware with manual toggle, applied across all panels

### Project Management
- **Project CRUD** — Create, open, rename, delete projects
- **File Management** — Create, rename, delete files and folders with drag-and-drop tree
- **ZIP Download** — Export any project as a ZIP archive
- **JWT Authentication** — Secure register/login with token-based sessions

## Tech Stack

| Layer | Technologies |
|-------|-------------|
| Frontend | React 18, TypeScript, Vite, TailwindCSS, Zustand, Monaco Editor, XTerm.js |
| Backend | FastAPI, Python 3.11+, SQLAlchemy, Alembic |
| Database | PostgreSQL 15, Redis 7 |
| Infra | Docker, Docker Compose, Nginx |

## Quick Start

### Prerequisites

- [Docker](https://docs.docker.com/get-docker/) & [Docker Compose](https://docs.docker.com/compose/install/)
- At least one LLM API key (OpenAI, Anthropic, Google, or Groq)

### 1. Clone & Configure

```bash
git clone https://github.com/your-username/ai-codebox.git
cd ai-codebox

# Create environment files
cp .env.example .env
cp backend/.env.example backend/.env
```

Edit `.env` and add your API key(s):

```env
OPENAI_API_KEY=sk-...
# or
ANTHROPIC_API_KEY=sk-ant-...
# or
GOOGLE_API_KEY=AI...
# or
GROQ_API_KEY=gsk_...
```

### 2. Start

```bash
# Option A: Use the start script
chmod +x start.sh
./start.sh

# Option B: Docker Compose directly
docker-compose up -d
```

### 3. Open

| Service | URL |
|---------|-----|
| Frontend | [http://localhost:3000](http://localhost:3000) |
| Backend API | [http://localhost:8000](http://localhost:8000) |
| API Docs (Swagger) | [http://localhost:8000/docs](http://localhost:8000/docs) |

Register an account and start coding.

## Environment Variables

### Root `.env`

| Variable | Description | Default |
|----------|-------------|---------|
| `POSTGRES_USER` | Database user | `codebox` |
| `POSTGRES_PASSWORD` | Database password | `codebox` |
| `POSTGRES_DB` | Database name | `codebox` |
| `SECRET_KEY` | JWT signing key | `your-secret-key-change-in-production` |
| `OPENAI_API_KEY` | OpenAI API key | — |
| `ANTHROPIC_API_KEY` | Anthropic API key | — |
| `GOOGLE_API_KEY` | Google AI API key | — |
| `GROQ_API_KEY` | Groq API key | — |

### `backend/.env`

Additional backend-specific config including `MISTRAL_API_KEY`, `DEEPSEEK_API_KEY`, `OLLAMA_BASE_URL`, `CONTAINER_TIMEOUT`, `MAX_FILE_SIZE`, and `CORS_ORIGINS`. See [`backend/.env.example`](backend/.env.example) for all options.

## API Endpoints

### Authentication
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/auth/register` | Register a new user |
| POST | `/api/auth/login` | Login and receive JWT |
| GET | `/api/auth/me` | Get current user profile |

### Projects
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/projects` | List user projects |
| POST | `/api/projects` | Create a project |
| GET | `/api/projects/{id}` | Get project details |
| PUT | `/api/projects/{id}` | Update project |
| DELETE | `/api/projects/{id}` | Delete project |
| GET | `/api/projects/{id}/download` | Download project as ZIP |

### Files
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/files/{project_id}` | List project files |
| POST | `/api/files/{project_id}` | Create / update a file |
| DELETE | `/api/files/{file_id}` | Delete a file |

### AI Agent
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/agent/generate` | AI code generation (SSE stream) |
| POST | `/api/agent/review` | AI code review (SSE stream) |
| POST | `/api/agent/complete` | Inline completion (SSE stream) |
| GET | `/api/agent/templates` | List prompt templates |

### Chat
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/chat` | Send chat message (SSE stream) |
| GET | `/api/chat/sessions` | List chat sessions |

### Execution
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/execution/run` | Execute code in sandbox |

## Project Structure

```
ai-codebox/
├── backend/
│   ├── app/
│   │   ├── api/            # Route handlers (agent, auth, chat, execution, files, projects)
│   │   ├── core/           # LLM client, prompts, security, dependencies
│   │   ├── models/         # SQLAlchemy models (user, project, file, chat)
│   │   ├── schemas/        # Pydantic request/response schemas
│   │   ├── services/       # Business logic (executor, LLM)
│   │   └── utils/          # Helpers
│   ├── alembic/            # Database migrations
│   ├── requirements.txt
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── components/     # React components (editor, chat, terminal, layout, ui)
│   │   ├── hooks/          # Custom hooks (useInlineCompletion)
│   │   ├── services/       # API service clients
│   │   ├── stores/         # Zustand state stores
│   │   └── utils/          # Editor helpers, fuzzy matching
│   ├── package.json
│   └── Dockerfile
├── docker-compose.yml
├── start.sh
└── .env.example
```

## Development

### Local Backend

```bash
cd backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Start Postgres & Redis via Docker
docker-compose up postgres redis -d
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### Local Frontend

```bash
cd frontend
npm install
npm run dev
```

### Useful Commands

```bash
# View logs
docker-compose logs -f

# Rebuild after code changes
docker-compose up -d --build

# Stop everything
docker-compose down

# Reset database (wipes data)
docker-compose down -v
docker-compose up -d
```

## Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## Author

Made by **Dhruv Agrawal** with his AI Agents.
