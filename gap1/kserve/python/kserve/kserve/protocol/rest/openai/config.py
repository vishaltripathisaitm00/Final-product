#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

from fastapi import FastAPI

from ....model import Model
from ....model_repository import ModelRepository


def get_open_ai_models(repository: ModelRepository) -> dict[str, Model]:
    """Retrieve all models in the repository that implement the OpenAI interface"""
    from .openai_model import OpenAIModel

    return {
        name: model
        for name, model in repository.get_models().items()
        if isinstance(model, OpenAIModel)
    }


def maybe_register_openai_endpoints(app: FastAPI, model_registry: ModelRepository):
    open_ai_models = get_open_ai_models(model_registry)
    # If no OpenAI models then no need to add the endpoints
    if len(open_ai_models) == 0:
        return
    from .dataplane import OpenAIDataPlane
    from .endpoints import register_openai_endpoints

    # Create a model repository with just the OpenAI models
    openai_model_registry = ModelRepository()
    for name, model in open_ai_models.items():
        openai_model_registry.update(model, name)

    # Add the OpenAI completion and chat completion endpoints.
    register_openai_endpoints(app, OpenAIDataPlane(openai_model_registry))
