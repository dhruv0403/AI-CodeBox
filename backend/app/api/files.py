from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List
from uuid import UUID
from datetime import datetime
import re
from app.database import get_db
from app.models.user import User
from app.models.project import Project
from app.models.file import File
from app.core.deps import get_current_user
from pydantic import BaseModel

router = APIRouter(prefix="/api/projects/{project_id}/files", tags=["files"])

def validate_file_path(path: str) -> str:
    """Sanitize and validate file paths to prevent directory traversal."""
    if not path or not path.strip():
        raise HTTPException(status_code=400, detail="File path cannot be empty")
    path = path.strip()
    if ".." in path or path.startswith("/") or "\x00" in path:
        raise HTTPException(status_code=400, detail="Invalid file path")
    if not re.match(r'^[\w\-./]+$', path):
        raise HTTPException(status_code=400, detail="File path contains invalid characters")
    return path

class FileCreate(BaseModel):
    path: str
    content: str = ""

class FileUpdate(BaseModel):
    content: str

class FileResponse(BaseModel):
    id: UUID
    path: str
    content: str
    size: int
    created_at: datetime
    
    class Config:
        from_attributes = True

@router.get("", response_model=List[FileResponse])
def list_files(
    project_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    project = db.query(Project).filter(
        Project.id == project_id,
        Project.user_id == current_user.id
    ).first()
    
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    files = db.query(File).filter(File.project_id == project_id).all()
    return files

@router.post("", response_model=FileResponse)
def create_file(
    project_id: UUID,
    file_data: FileCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    project = db.query(Project).filter(
        Project.id == project_id,
        Project.user_id == current_user.id
    ).first()
    
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    validated_path = validate_file_path(file_data.path)
    
    existing = db.query(File).filter(
        File.project_id == project_id,
        File.path == validated_path
    ).first()
    
    if existing:
        raise HTTPException(status_code=400, detail="File already exists")
    
    file = File(
        project_id=project_id,
        path=validated_path,
        content=file_data.content,
        size=len(file_data.content.encode('utf-8'))
    )
    db.add(file)
    db.commit()
    db.refresh(file)
    return file

@router.get("/{path:path}", response_model=FileResponse)
def get_file(
    project_id: UUID,
    path: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    validated_path = validate_file_path(path)
    project = db.query(Project).filter(
        Project.id == project_id,
        Project.user_id == current_user.id
    ).first()
    
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    file = db.query(File).filter(
        File.project_id == project_id,
        File.path == validated_path
    ).first()
    
    if not file:
        raise HTTPException(status_code=404, detail="File not found")
    
    return file

@router.put("/{path:path}", response_model=FileResponse)
def update_file(
    project_id: UUID,
    path: str,
    file_data: FileUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    validated_path = validate_file_path(path)
    project = db.query(Project).filter(
        Project.id == project_id,
        Project.user_id == current_user.id
    ).first()
    
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    file = db.query(File).filter(
        File.project_id == project_id,
        File.path == validated_path
    ).first()
    
    if not file:
        raise HTTPException(status_code=404, detail="File not found")
    
    file.content = file_data.content
    file.size = len(file_data.content.encode('utf-8'))
    db.commit()
    db.refresh(file)
    return file

@router.delete("/{path:path}")
def delete_file(
    project_id: UUID,
    path: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    validated_path = validate_file_path(path)
    project = db.query(Project).filter(
        Project.id == project_id,
        Project.user_id == current_user.id
    ).first()
    
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    file = db.query(File).filter(
        File.project_id == project_id,
        File.path == validated_path
    ).first()
    
    if not file:
        raise HTTPException(status_code=404, detail="File not found")
    
    db.delete(file)
    db.commit()
    return {"message": "File deleted"}
