"""Optional provider boundary. The simulation has no network-capable implementation."""

from typing import Any, Protocol

from pydantic import BaseModel


class Usage(BaseModel):
    input_tokens: int
    output_tokens: int


class Request(BaseModel):
    model: str
    messages: list[dict]
    tools: list[dict]
    timeout_seconds: float = 20
    retries: int = 2


class ProviderError(Exception):
    def __init__(self, message: str, retry_after: float | None = None):
        super().__init__(message)
        self.retry_after = retry_after


class AIProvider(Protocol):
    async def generate_response(self, request: Request) -> str: ...
    async def generate_structured_response(
        self, request: Request, schema: type[BaseModel]
    ) -> BaseModel: ...
    async def execute_tool_call(self, request: Request) -> dict[str, Any]: ...
    async def check_connection(self) -> bool: ...
    def get_usage(self) -> Usage: ...
