#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

from vllm.entrypoints.openai.chat_completion.protocol import (
    ChatCompletionResponseChoice as ChatCompletionChoice,
    ChatCompletionLogProb,
    ChatCompletionLogProbs,
    ChatCompletionStreamResponse as ChatCompletionChunk,
    ChatCompletionResponseStreamChoice as ChunkChoice,
    ChatMessage,
    ChatCompletionLogProbsContent,
    ChatCompletionRequest,
    ChatCompletionResponse as ChatCompletion,
)
from vllm.entrypoints.openai.completion.protocol import (
    CompletionResponseChoice as CompletionChoice,
    CompletionStreamResponse as CompletionChunk,
    CompletionResponseStreamChoice as CompletionChunkChoice,
    CompletionLogProbs,
    CompletionRequest,
    CompletionResponse as Completion,
)
from vllm.entrypoints.openai.engine.protocol import (
    DeltaMessage as ChoiceDelta,
    UsageInfo,
    ModelCard as Model,
    ModelList,
)
from vllm.entrypoints.pooling.embed.protocol import (
    EmbeddingRequest,
    EmbeddingResponse as Embedding,
    EmbeddingResponseData,
    EmbeddingCompletionRequest,
)
from vllm.entrypoints.pooling.scoring.protocol import (
    RerankRequest,
    RerankResponse as Rerank,
)
from vllm.entrypoints.chat_utils import (
    ChatCompletionContentPartParam,
    CustomChatCompletionMessageParam,
    ChatCompletionMessageParam,
    ChatCompletionToolMessageParam,
    ChatCompletionContentPartTextParam,
    ChatCompletionAssistantMessageParam,
    ConversationMessage,
)

from typing import Optional
from pydantic import BaseModel, Field


class Error(BaseModel):
    code: Optional[str] = Field(...)
    message: str
    param: Optional[str] = Field(...)
    type: str


class ErrorResponse(BaseModel):
    error: Error


__all__ = [
    "ChatCompletion",
    "ChatCompletionChoice",
    "ChatCompletionChunk",
    "CompletionChunk",
    "CompletionChunkChoice",
    "ChatMessage",
    "ChatCompletionLogProb",
    "ChatCompletionLogProbs",
    "ChoiceDelta",
    "ChunkChoice",
    "Completion",
    "CompletionChoice",
    "ChatCompletionRequest",
    "CompletionRequest",
    "ChatCompletionContentPartParam",
    "CustomChatCompletionMessageParam",
    "ChatCompletionMessageParam",
    "ChatCompletionToolMessageParam",
    "ChatCompletionContentPartTextParam",
    "ChatCompletionAssistantMessageParam",
    "ConversationMessage",
    "Error",
    "ErrorResponse",
    "CompletionLogProbs",
    "UsageInfo",
    "ChatCompletionLogProbsContent",
    "Embedding",
    "EmbeddingCompletionRequest",
    "EmbeddingRequest",
    "EmbeddingResponseData",
    "Model",
    "ModelList",
    "RerankRequest",
    "Rerank",
]
