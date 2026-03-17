from pydantic_settings import BaseSettings
from typing import List
import json

class Settings(BaseSettings):
    DATABASE_URL: str = "postgresql://codebox:codebox@postgres:5432/codebox"
    REDIS_URL: str = "redis://redis:6379/0"
    
    SECRET_KEY: str = "your-secret-key-change-in-production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    
    OPENAI_API_KEY: str = ""
    ANTHROPIC_API_KEY: str = ""
    GOOGLE_API_KEY: str = ""
    GROQ_API_KEY: str = ""
    MISTRAL_API_KEY: str = ""
    DEEPSEEK_API_KEY: str = ""
    OLLAMA_BASE_URL: str = "http://host.docker.internal:11434"
    
    DOCKER_HOST: str = "unix:///var/run/docker.sock"
    CONTAINER_TIMEOUT: int = 300
    
    UPLOAD_DIR: str = "/app/uploads"
    MAX_FILE_SIZE: int = 10485760
    
    CORS_ORIGINS: str = "http://localhost:3000,http://localhost:80"
    
    @property
    def cors_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",")]
    
    class Config:
        env_file = ".env"

settings = Settings()
