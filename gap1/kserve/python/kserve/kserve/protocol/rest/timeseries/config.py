#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

from fastapi import FastAPI

from ....model import Model
from ....model_repository import ModelRepository
from .dataplane import TimeSeriesDataPlane
from .endpoints import register_time_series_endpoints


def get_time_series_models(repository: ModelRepository) -> dict[str, Model]:
    """Retrieve all models in the repository that implement the Times Series interface"""

    return {
        name: model
        for name, model in repository.get_models().items()
        if getattr(model, "__class__", None).__name__ == "HuggingFaceTimeSeriesModel"
    }


def maybe_register_time_series_endpoints(app: FastAPI, model_registry: ModelRepository):
    ts_models = get_time_series_models(model_registry)

    if len(ts_models) == 0:
        return False

    # Create a model repository with just the Time Series models
    ts_model_registry = ModelRepository()
    for name, model in ts_models.items():
        ts_model_registry.update(model, name)

    # Add the Time Series endpoints.
    register_time_series_endpoints(app, TimeSeriesDataPlane(ts_model_registry))
    return True
