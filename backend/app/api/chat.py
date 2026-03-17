from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List
from uuid import UUID
from datetime import datetime
from app.database import get_db
from app.models.user import User
from app.models.project import Project
from app.models.chat import ChatSession, Message
from app.core.deps import get_current_user
from app.core.llm import LLMProvider
from pydantic import BaseModel
import os
import json

router = APIRouter(prefix="/api/projects/{project_id}/chat", tags=["chat"])

llm = LLMProvider()


class MessageCreate(BaseModel):
    content: str
    session_id: UUID | None = None
    provider: str = "openai"
    model: str | None = None


class MessageResponse(BaseModel):
    id: UUID
    role: str
    content: str
    created_at: datetime

    class Config:
        from_attributes = True


class SessionResponse(BaseModel):
    id: UUID
    title: str
    created_at: datetime
    messages: List[MessageResponse]

    class Config:
        from_attributes = True


@router.get("/sessions", response_model=List[SessionResponse])
def list_sessions(
    project_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project = (
        db.query(Project)
        .filter(Project.id == project_id, Project.user_id == current_user.id)
        .first()
    )

    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    sessions = (
        db.query(ChatSession)
        .filter(ChatSession.project_id == project_id)
        .order_by(ChatSession.created_at.desc())
        .all()
    )

    result = []
    for session in sessions:
        messages = (
            db.query(Message)
            .filter(Message.session_id == session.id)
            .order_by(Message.created_at)
            .all()
        )
        result.append(
            {
                "id": session.id,
                "title": session.title,
                "created_at": session.created_at,
                "messages": messages,
            }
        )

    return result


@router.post("/message")
async def send_message_stream(
    project_id: UUID,
    msg: MessageCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from fastapi.responses import StreamingResponse

    project = (
        db.query(Project)
        .filter(Project.id == project_id, Project.user_id == current_user.id)
        .first()
    )

    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    # Get or create session
    if msg.session_id:
        session = (
            db.query(ChatSession)
            .filter(
                ChatSession.id == msg.session_id,
                ChatSession.project_id == project_id,
            )
            .first()
        )
        if not session:
            raise HTTPException(status_code=404, detail="Session not found")
    else:
        session = ChatSession(project_id=project_id, title=msg.content[:50])
        db.add(session)
        db.commit()
        db.refresh(session)

    # Save user message
    user_msg = Message(session_id=session.id, role="user", content=msg.content)
    db.add(user_msg)
    db.commit()

    # Get chat history
    messages = (
        db.query(Message)
        .filter(Message.session_id == session.id)
        .order_by(Message.created_at)
        .all()
    )

    async def generate():
        try:
            api_key = os.getenv(f"{msg.provider.upper()}_API_KEY", "")
            if not api_key:
                yield f'data: {{"content": "Please configure {msg.provider.upper()}_API_KEY", "done": false}}\n\n'
                yield f"data: {json.dumps({'done': True, 'session_id': str(session.id)})}\n\n"
                return

            chat_messages = [
                {
                    "role": "system",
                    "content": "You are a helpful coding assistant. Provide clear, concise code solutions.",
                },
                *[{"role": m.role, "content": m.content} for m in messages],
            ]

            full_content = ""
            async for content in llm.astream(
                msg.provider, chat_messages, msg.model
            ):
                full_content += content
                yield f"data: {json.dumps({'content': content, 'done': False})}\n\n"

            # Save AI response
            ai_msg = Message(
                session_id=session.id, role="assistant", content=full_content
            )
            db.add(ai_msg)
            db.commit()

            yield f"data: {json.dumps({'done': True, 'session_id': str(session.id)})}\n\n"
        except Exception as e:
            yield f"data: {json.dumps({'error': str(e)})}\n\n"

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.delete("/sessions/{session_id}")
def delete_session(
    project_id: UUID,
    session_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project = (
        db.query(Project)
        .filter(Project.id == project_id, Project.user_id == current_user.id)
        .first()
    )

    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    session = (
        db.query(ChatSession)
        .filter(
            ChatSession.id == session_id, ChatSession.project_id == project_id
        )
        .first()
    )

    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    # Delete messages first (DB FK may lack ON DELETE CASCADE)
    db.query(Message).filter(Message.session_id == session.id).delete()
    db.delete(session)
    db.commit()
    return {"message": "Session deleted"}
