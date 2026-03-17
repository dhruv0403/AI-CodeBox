from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.config import settings
from app.database import engine, Base
from app.api import auth, projects, files, chat, execution, agent

Base.metadata.create_all(bind=engine)

app = FastAPI(title="AI CodeBox API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(projects.router)
app.include_router(files.router)
app.include_router(chat.router)
app.include_router(execution.router, prefix="/api/execution")
app.include_router(agent.router, prefix="/api/agent")

@app.get("/")
def root():
    return {"message": "AI CodeBox API"}

@app.get("/health")
def health():
    return {"status": "ok"}
