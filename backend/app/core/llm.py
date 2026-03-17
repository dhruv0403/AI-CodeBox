from openai import OpenAI
from anthropic import Anthropic
import google.generativeai as genai
import os
import asyncio
from typing import AsyncGenerator


class LLMProvider:
    def __init__(self):
        self.openai_client = OpenAI(api_key=os.getenv("OPENAI_API_KEY", ""))
        self.anthropic_client = Anthropic(api_key=os.getenv("ANTHROPIC_API_KEY", ""))
        genai.configure(api_key=os.getenv("GOOGLE_API_KEY", ""))
        self.groq_client = OpenAI(
            api_key=os.getenv("GROQ_API_KEY", ""),
            base_url="https://api.groq.com/openai/v1"
        )

    def stream_openai(self, messages, model="gpt-3.5-turbo"):
        stream = self.openai_client.chat.completions.create(
            model=model,
            messages=messages,
            stream=True
        )
        for chunk in stream:
            if chunk.choices[0].delta.content:
                yield chunk.choices[0].delta.content

    def stream_anthropic(self, messages, model="claude-3-5-sonnet-20241022"):
        system = next((m["content"] for m in messages if m["role"] == "system"), "")
        user_messages = [m for m in messages if m["role"] != "system"]

        with self.anthropic_client.messages.stream(
            model=model,
            max_tokens=4096,
            system=system,
            messages=user_messages
        ) as stream:
            for text in stream.text_stream:
                yield text

    def stream_google(self, messages, model="gemini-1.5-flash"):
        model_obj = genai.GenerativeModel(model)
        prompt = "\n".join([f"{m['role']}: {m['content']}" for m in messages])

        response = model_obj.generate_content(prompt, stream=True)
        for chunk in response:
            if chunk.text:
                yield chunk.text

    def stream_groq(self, messages, model="llama-3.3-70b-versatile"):
        stream = self.groq_client.chat.completions.create(
            model=model,
            messages=messages,
            stream=True
        )
        for chunk in stream:
            if chunk.choices[0].delta.content:
                yield chunk.choices[0].delta.content

    def stream(self, provider, messages, model=None):
        if provider == "openai":
            return self.stream_openai(messages, model or "gpt-3.5-turbo")
        elif provider == "anthropic":
            return self.stream_anthropic(messages, model or "claude-3-5-sonnet-20241022")
        elif provider == "google":
            return self.stream_google(messages, model or "gemini-1.5-flash")
        elif provider == "groq":
            return self.stream_groq(messages, model or "llama-3.3-70b-versatile")
        else:
            raise ValueError(f"Unknown provider: {provider}")

    async def astream(self, provider, messages, model=None) -> AsyncGenerator[str, None]:
        """Async wrapper that runs the sync generator in a thread to avoid blocking the event loop."""
        loop = asyncio.get_event_loop()
        queue: asyncio.Queue[str | None] = asyncio.Queue()

        def _run_sync():
            try:
                for chunk in self.stream(provider, messages, model):
                    loop.call_soon_threadsafe(queue.put_nowait, chunk)
            finally:
                loop.call_soon_threadsafe(queue.put_nowait, None)

        task = loop.run_in_executor(None, _run_sync)

        while True:
            item = await queue.get()
            if item is None:
                break
            yield item

        await task
