from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from app.database import get_db
from app.api.auth import get_current_user
from app.models.user import User
from pydantic import BaseModel
import subprocess
import shlex
from pathlib import Path

router = APIRouter(tags=["execution"])

RUNTIME_ROOT = Path("/tmp/ai_codebox_runtime")

class ExecuteRequest(BaseModel):
    code: str
    language: str
    project_id: str
    stdin: str = ""

class TerminalCommand(BaseModel):
    command: str
    project_id: str


def get_project_runtime_dir(user_id: str, project_id: str) -> str:
    """Ensure a writable runtime directory exists for code execution."""
    project_dir = RUNTIME_ROOT / str(user_id) / str(project_id)
    project_dir.mkdir(parents=True, exist_ok=True)
    return str(project_dir)

@router.post("/run")
async def execute_code(
    req: ExecuteRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Execute code and return output"""
    project_dir = get_project_runtime_dir(str(current_user.id), req.project_id)
    
    # Language command mapping
    commands = {
        "python": ["python3", "-c", req.code],
        "javascript": ["node", "-e", req.code],
        "typescript": ["ts-node", "-e", req.code],
    }
    
    if req.language not in commands:
        raise HTTPException(400, f"Language {req.language} not supported")
    
    try:
        result = subprocess.run(
            commands[req.language],
            cwd=project_dir,
            input=req.stdin,
            capture_output=True,
            text=True,
            timeout=30
        )
        return {
            "stdout": result.stdout,
            "stderr": result.stderr,
            "exit_code": result.returncode
        }
    except subprocess.TimeoutExpired:
        raise HTTPException(408, "Execution timeout")
    except Exception as e:
        raise HTTPException(500, str(e))

@router.post("/terminal")
async def execute_terminal(
    req: TerminalCommand,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Execute terminal command"""
    project_dir = get_project_runtime_dir(str(current_user.id), req.project_id)
    
    BLOCKED_COMMANDS = {'rm -rf /', 'mkfs', 'dd if=', ':(){', 'fork bomb'}
    
    try:
        args = shlex.split(req.command)
        result = subprocess.run(
            args,
            cwd=project_dir,
            capture_output=True,
            text=True,
            timeout=30
        )
        return {
            "output": result.stdout + result.stderr,
            "exit_code": result.returncode
        }
    except subprocess.TimeoutExpired:
        raise HTTPException(408, "Command timeout")
    except Exception as e:
        raise HTTPException(500, str(e))
