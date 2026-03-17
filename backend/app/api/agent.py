from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.user import User
from app.models.project import Project
from app.models.file import File
from app.core.deps import get_current_user
from app.core.llm import LLMProvider
from app.core.prompts import (
    SINGLE_FILE_PLAN_SYSTEM,
    SINGLE_FILE_APPLY_SYSTEM,
    SINGLE_FILE_PLAN_USER,
    SINGLE_FILE_APPLY_USER,
    MULTI_FILE_PLAN_SYSTEM,
    MULTI_FILE_PLAN_USER,
    MULTI_FILE_APPLY_SYSTEM,
    MULTI_FILE_APPLY_USER,
    CODE_REVIEW_SYSTEM,
    CODE_REVIEW_USER,
    BUILTIN_PROMPT_TEMPLATES,
    COMPLETION_SYSTEM,
    COMPLETION_USER,
)
from pydantic import BaseModel
import json
import re
import asyncio
from uuid import UUID
from typing import Literal, List, Optional

router = APIRouter(tags=["agent"])


class AgentRequest(BaseModel):
    instruction: str
    file_path: str
    file_content: str
    project_id: str
    provider: str = "openai"
    model: str = "gpt-4-turbo"
    stage: Literal["plan", "apply", "plan_apply"] = "plan_apply"
    approved_plan: str | None = None


class MultiFileAgentRequest(BaseModel):
    instruction: str
    project_id: str
    provider: str = "openai"
    model: str = "gpt-4-turbo"
    stage: Literal["plan", "apply", "plan_apply"] = "plan_apply"
    approved_plan: str | None = None


@router.post("/fix")
async def agent_fix(
    req: AgentRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """AI agent automatically fixes or implements code (single file)"""

    try:
        project_uuid = UUID(req.project_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid project_id")

    project = (
        db.query(Project)
        .filter(Project.id == project_uuid, Project.user_id == current_user.id)
        .first()
    )
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    file_record = (
        db.query(File)
        .filter(File.project_id == project_uuid, File.path == req.file_path)
        .first()
    )
    if not file_record:
        raise HTTPException(status_code=404, detail="File not found in project")

    plan_user_prompt = SINGLE_FILE_PLAN_USER.format(
        instruction=req.instruction,
        file_path=req.file_path,
        file_content=req.file_content,
    )

    async def generate():
        try:
            llm = LLMProvider()
            plan_text = (req.approved_plan or "").strip()

            if req.stage in ("plan", "plan_apply"):
                plan_text = ""
                async for chunk in llm.astream(
                    req.provider,
                    [
                        {"role": "system", "content": SINGLE_FILE_PLAN_SYSTEM},
                        {"role": "user", "content": plan_user_prompt},
                    ],
                    req.model,
                ):
                    plan_text += chunk
                    yield f"data: {json.dumps({'phase': 'plan', 'content': chunk})}\n\n"

            if req.stage == "plan":
                yield f"data: {json.dumps({'phase': 'done', 'plan': plan_text.strip(), 'done': True})}\n\n"
                return

            if not plan_text:
                yield f"data: {json.dumps({'phase': 'error', 'error': 'approved_plan is required for apply stage'})}\n\n"
                return

            code_content = ""
            formatted_apply_prompt = SINGLE_FILE_APPLY_USER.format(
                instruction=req.instruction,
                file_path=req.file_path,
                plan=plan_text.strip(),
                file_content=req.file_content,
            )
            async for chunk in llm.astream(
                req.provider,
                [
                    {"role": "system", "content": SINGLE_FILE_APPLY_SYSTEM},
                    {"role": "user", "content": formatted_apply_prompt},
                ],
                req.model,
            ):
                code_content += chunk
                yield f"data: {json.dumps({'phase': 'apply', 'content': chunk})}\n\n"

            yield f"data: {json.dumps({'phase': 'done', 'plan': plan_text.strip(), 'code': code_content, 'done': True})}\n\n"
        except Exception as e:
            yield f"data: {json.dumps({'phase': 'error', 'error': str(e)})}\n\n"

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/multi-fix")
async def agent_multi_fix(
    req: MultiFileAgentRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """AI agent that can create/edit/delete multiple files in one pass."""

    try:
        project_uuid = UUID(req.project_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid project_id")

    project = (
        db.query(Project)
        .filter(Project.id == project_uuid, Project.user_id == current_user.id)
        .first()
    )
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    # Gather all project files for context
    all_files = (
        db.query(File)
        .filter(File.project_id == project_uuid)
        .all()
    )

    # Build project context string
    file_listing = []
    for f in all_files:
        file_listing.append(f"===FILE: {f.path}===\n{f.content}\n===END===")
    project_context = "\n\n".join(file_listing) if file_listing else "(empty project — no files yet)"

    existing_paths = [f.path for f in all_files]

    plan_user = MULTI_FILE_PLAN_USER.format(
        instruction=req.instruction,
        existing_paths=json.dumps(existing_paths),
        project_context=project_context,
    )

    async def generate():
        try:
            llm = LLMProvider()
            plan_text = (req.approved_plan or "").strip()

            # ── Phase 1: Plan ──
            if req.stage in ("plan", "plan_apply"):
                plan_text = ""
                async for chunk in llm.astream(
                    req.provider,
                    [
                        {"role": "system", "content": MULTI_FILE_PLAN_SYSTEM},
                        {"role": "user", "content": plan_user},
                    ],
                    req.model,
                ):
                    plan_text += chunk
                    yield f"data: {json.dumps({'phase': 'plan', 'content': chunk})}\n\n"

            if req.stage == "plan":
                yield f"data: {json.dumps({'phase': 'done', 'plan': plan_text.strip(), 'done': True})}\n\n"
                return

            if not plan_text:
                yield f"data: {json.dumps({'phase': 'error', 'error': 'approved_plan is required for apply stage'})}\n\n"
                return

            # ── Phase 2: Apply (generate all files) ──
            yield f"data: {json.dumps({'phase': 'apply_start'})}\n\n"

            formatted_apply = MULTI_FILE_APPLY_USER.format(
                instruction=req.instruction,
                plan=plan_text.strip(),
                paths=json.dumps(existing_paths),
                context=project_context,
            )

            full_output = ""
            async for chunk in llm.astream(
                req.provider,
                [
                    {"role": "system", "content": MULTI_FILE_APPLY_SYSTEM},
                    {"role": "user", "content": formatted_apply},
                ],
                req.model,
            ):
                full_output += chunk
                yield f"data: {json.dumps({'phase': 'apply_stream', 'content': chunk})}\n\n"

            # ── Phase 3: Parse the structured output into file operations ──
            file_ops = parse_multi_file_output(full_output, existing_paths)

            yield f"data: {json.dumps({'phase': 'files', 'files': file_ops})}\n\n"
            yield f"data: {json.dumps({'phase': 'done', 'plan': plan_text.strip(), 'files': file_ops, 'done': True})}\n\n"

        except Exception as e:
            yield f"data: {json.dumps({'phase': 'error', 'error': str(e)})}\n\n"

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


def parse_multi_file_output(output: str, existing_paths: list[str]) -> list[dict]:
    """Parse the LLM's structured multi-file output into a list of file operations."""
    operations = []

    # Parse ===DELETE: path=== markers
    delete_pattern = r'===DELETE:\s*(.+?)\s*==='
    for match in re.finditer(delete_pattern, output):
        path = match.group(1).strip()
        operations.append({
            "path": path,
            "action": "delete",
            "content": "",
        })

    # Parse ===FILE: path===...===END=== blocks
    file_pattern = r'===FILE:\s*(.+?)\s*===\n(.*?)===END==='
    for match in re.finditer(file_pattern, output, re.DOTALL):
        path = match.group(1).strip()
        content = match.group(2)
        # Remove trailing newline that's part of the format, not the content
        if content.endswith('\n'):
            content = content[:-1]

        action = "edit" if path in existing_paths else "create"
        operations.append({
            "path": path,
            "action": action,
            "content": content,
        })

    return operations


class MultiFileApplyRequest(BaseModel):
    project_id: str
    operations: list[dict]


@router.post("/multi-apply")
async def agent_multi_apply(
    req: MultiFileApplyRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Apply multiple file operations (create/edit/delete) from the multi-file agent."""

    try:
        project_uuid = UUID(req.project_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid project_id")

    project = (
        db.query(Project)
        .filter(Project.id == project_uuid, Project.user_id == current_user.id)
        .first()
    )
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    results = []

    for op in req.operations:
        path = op.get("path", "").strip()
        action = op.get("action", "").strip()
        content = op.get("content", "")

        if not path:
            results.append({"path": path, "action": action, "status": "skipped", "reason": "empty path"})
            continue

        # Validate path
        if ".." in path or path.startswith("/") or "\x00" in path:
            results.append({"path": path, "action": action, "status": "skipped", "reason": "invalid path"})
            continue

        existing = (
            db.query(File)
            .filter(File.project_id == project_uuid, File.path == path)
            .first()
        )

        try:
            if action == "delete":
                if existing:
                    db.delete(existing)
                    results.append({"path": path, "action": "delete", "status": "ok"})
                else:
                    results.append({"path": path, "action": "delete", "status": "skipped", "reason": "not found"})

            elif action == "create":
                if existing:
                    # File already exists — treat as edit
                    existing.content = content
                    existing.size = len(content.encode("utf-8"))
                    results.append({"path": path, "action": "edit", "status": "ok"})
                else:
                    new_file = File(
                        project_id=project_uuid,
                        path=path,
                        content=content,
                        size=len(content.encode("utf-8")),
                    )
                    db.add(new_file)
                    results.append({"path": path, "action": "create", "status": "ok"})

            elif action == "edit":
                if existing:
                    existing.content = content
                    existing.size = len(content.encode("utf-8"))
                    results.append({"path": path, "action": "edit", "status": "ok"})
                else:
                    # File doesn't exist — treat as create
                    new_file = File(
                        project_id=project_uuid,
                        path=path,
                        content=content,
                        size=len(content.encode("utf-8")),
                    )
                    db.add(new_file)
                    results.append({"path": path, "action": "create", "status": "ok"})
            else:
                results.append({"path": path, "action": action, "status": "skipped", "reason": f"unknown action: {action}"})

        except Exception as e:
            results.append({"path": path, "action": action, "status": "error", "reason": str(e)})

    db.commit()
    return {"results": results}


# ─── AI Code Review ───────────────────────────────────────────


class CodeReviewRequest(BaseModel):
    file_path: str
    file_content: str
    project_id: str
    provider: str = "openai"
    model: str = "gpt-4-turbo"


@router.post("/review")
async def agent_review(
    req: CodeReviewRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """AI reviews code for bugs, security issues, performance, and style."""

    try:
        project_uuid = UUID(req.project_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid project_id")

    project = (
        db.query(Project)
        .filter(Project.id == project_uuid, Project.user_id == current_user.id)
        .first()
    )
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    user_prompt = CODE_REVIEW_USER.format(
        file_path=req.file_path,
        file_content=req.file_content,
    )

    async def generate():
        try:
            llm = LLMProvider()
            full_response = ""
            async for chunk in llm.astream(
                req.provider,
                [
                    {"role": "system", "content": CODE_REVIEW_SYSTEM},
                    {"role": "user", "content": user_prompt},
                ],
                req.model,
            ):
                full_response += chunk
                yield f"data: {json.dumps({'phase': 'reviewing', 'content': chunk})}\n\n"

            # Parse the JSON from the response
            issues = []
            json_match = re.search(r'```json\s*(.*?)\s*```', full_response, re.DOTALL)
            if json_match:
                try:
                    issues = json.loads(json_match.group(1))
                except json.JSONDecodeError:
                    pass

            yield f"data: {json.dumps({'phase': 'done', 'issues': issues, 'raw': full_response, 'done': True})}\n\n"
        except Exception as e:
            yield f"data: {json.dumps({'phase': 'error', 'error': str(e)})}\n\n"

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


# ─── Prompt Templates ─────────────────────────────────────────


@router.get("/templates")
async def list_templates(
    current_user: User = Depends(get_current_user),
):
    """Return built-in prompt templates."""
    return {"templates": BUILTIN_PROMPT_TEMPLATES}


# ─── Inline Code Completion ────────────────────────────────────


class CompletionRequest(BaseModel):
    project_id: str
    file_path: str
    language: str
    content_before: str
    content_after: str
    provider: str = "openai"
    model: str = "gpt-4-turbo"


@router.post("/complete")
async def agent_complete(
    req: CompletionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Stream inline code completion suggestions via SSE."""

    try:
        project_uuid = UUID(req.project_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid project_id")

    project = (
        db.query(Project)
        .filter(Project.id == project_uuid, Project.user_id == current_user.id)
        .first()
    )
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    user_prompt = COMPLETION_USER.format(
        language=req.language,
        file_path=req.file_path,
        content_before=req.content_before,
        content_after=req.content_after,
    )

    async def generate():
        try:
            llm = LLMProvider()
            full_suggestion = ""

            async def stream_with_timeout():
                nonlocal full_suggestion
                async for chunk in llm.astream(
                    req.provider,
                    [
                        {"role": "system", "content": COMPLETION_SYSTEM},
                        {"role": "user", "content": user_prompt},
                    ],
                    req.model,
                ):
                    full_suggestion += chunk
                    yield f"data: {json.dumps({'phase': 'completion', 'content': chunk})}\n\n"

                    # Truncate to 10 lines
                    if full_suggestion.count("\n") >= 10:
                        lines = full_suggestion.split("\n")[:10]
                        full_suggestion = "\n".join(lines)
                        break

            try:
                async for event in asyncio.wait_for(
                    _collect_async_gen(stream_with_timeout()), timeout=10.0
                ):
                    yield event
            except asyncio.TimeoutError:
                yield f"data: {json.dumps({'phase': 'error', 'error': 'Timeout: completion took longer than 10s'})}\n\n"
                return

            yield f"data: {json.dumps({'phase': 'done', 'suggestion': full_suggestion, 'done': True})}\n\n"

        except asyncio.CancelledError:
            return
        except Exception as e:
            yield f"data: {json.dumps({'phase': 'error', 'error': str(e)})}\n\n"

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


async def _collect_async_gen(agen):
    """Helper to make an async generator compatible with asyncio.wait_for."""
    async for item in agen:
        yield item
