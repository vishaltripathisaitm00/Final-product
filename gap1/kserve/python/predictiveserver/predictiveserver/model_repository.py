#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

import os

from kserve.model_repository import MODEL_MOUNT_DIRS, ModelRepository

from .model import PredictiveServerModel


class PredictiveServerModelRepository(ModelRepository):
    """
    Model repository for multi-model serving with Predictive Server.

    Supports dynamic loading of models from different ML frameworks.
    """

    def __init__(
        self,
        model_dir: str = MODEL_MOUNT_DIRS,
        framework: str = "sklearn",
        nthread: int = 1,
    ):
        """
        Initialize the Predictive Server model repository.

        Args:
            model_dir: Base directory containing models
            framework: Default ML framework to use (sklearn, xgboost, lightgbm)
            nthread: Number of threads for XGBoost and LightGBM (default: 1)
        """
        super().__init__(model_dir)
        self.framework = framework
        self.nthread = nthread
        self.load_models()

    async def load(self, name: str) -> bool:
        """
        Load a model asynchronously.

        Args:
            name: Model name

        Returns:
            True if model loaded successfully
        """
        return self.load_model(name)

    def load_model(self, name: str) -> bool:
        """
        Load a model synchronously.

        Args:
            name: Model name

        Returns:
            True if model loaded successfully
        """
        model = PredictiveServerModel(
            name, os.path.join(self.models_dir, name), self.framework, self.nthread
        )
        if model.load():
            self.update(model)
        return model.ready
