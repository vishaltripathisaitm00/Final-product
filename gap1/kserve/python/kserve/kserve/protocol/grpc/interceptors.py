#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

from typing import Any, Awaitable, Callable

from grpc import HandlerCallDetails, RpcMethodHandler, ServicerContext, StatusCode
from grpc.aio import ServerInterceptor
from grpc_interceptor import AsyncExceptionToStatusInterceptor
from grpc_interceptor.exceptions import GrpcException

from ...errors import (
    InferenceError,
    InvalidInput,
    ModelNotFound,
    ModelNotReady,
    UnsupportedProtocol,
    ServerNotReady,
    ServerNotLive,
)
from ...logging import logger


class LoggingInterceptor(ServerInterceptor):
    async def intercept_service(
        self,
        continuation: Callable[[HandlerCallDetails], Awaitable[RpcMethodHandler]],
        handler_call_details: HandlerCallDetails,
    ) -> RpcMethodHandler:
        logger.info(f"grpc method: {handler_call_details.method}")
        return await continuation(handler_call_details)


class ExceptionToStatusInterceptor(AsyncExceptionToStatusInterceptor):
    async def handle_exception(
        self,
        ex: Exception,
        request_or_iterator: Any,
        context: ServicerContext,
        method_name: str,
    ):
        if isinstance(ex, (InferenceError, InvalidInput, UnsupportedProtocol)):
            logger.error(
                "Error processing inference request: %s, grpc_method: %s",
                ex,
                method_name,
                exc_info=True,
            )
            await context.abort(StatusCode.INVALID_ARGUMENT, ex.reason)
        elif isinstance(ex, (ServerNotReady, ServerNotLive)):
            logger.error(
                "Unable to process the request: %s, grpc_method: %s",
                ex,
                method_name,
                exc_info=True,
            )
            await context.abort(StatusCode.UNAVAILABLE, ex.reason)
        elif isinstance(ex, NotImplementedError):
            logger.error(
                "Method not implemented: %s, grpc_method: %s",
                ex,
                method_name,
                exc_info=True,
            )
            await context.abort(StatusCode.UNIMPLEMENTED, ex.reason)
        elif isinstance(ex, ModelNotFound):
            logger.error(
                "Model not found: %s, grpc_method: %s", ex, method_name, exc_info=True
            )
            await context.abort(StatusCode.NOT_FOUND, ex.reason)
        elif isinstance(ex, ModelNotReady):
            logger.error(
                "Model not ready: %s, grpc_method: %s", ex, method_name, exc_info=True
            )
            await context.abort(StatusCode.UNAVAILABLE, ex.reason)
        elif isinstance(ex, GrpcException):
            await super().handle_exception(
                ex, request_or_iterator, context, method_name
            )
        else:
            logger.error(
                "Internal server error: %s, grpc_method: %s",
                ex,
                method_name,
                exc_info=True,
            )
            await context.abort(StatusCode.INTERNAL, "Internal server error")
