#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

import argparse

from kserve import logging
from sklearnserver import SKLearnModel, SKLearnModelRepository

import kserve
from kserve.errors import ModelMissingError
from kserve.logging import logger

parser = argparse.ArgumentParser(parents=[kserve.model_server.parser])
parser.add_argument(
    "--model_dir", required=True, help="A local path to the model binary"
)
args, _ = parser.parse_known_args()

if __name__ == "__main__":
    if args.configure_logging:
        logging.configure_logging(args.log_config_file)
    model = SKLearnModel(args.model_name, args.model_dir)
    try:
        model.load()
        kserve.ModelServer().start([model])

    except ModelMissingError:
        logger.error(
            f"failed to locate model file for model {args.model_name} under dir {args.model_dir},"
            f"trying loading from model repository."
        )
        # Case 1: Model will be loaded from model repository automatically, if present
        # Case 2: In the event that the model repository is empty, it's possible that this is a scenario for
        # multi-model serving. In such a case, models are loaded dynamically using the TrainedModel.
        # Therefore, we start the server without any preloaded models
        kserve.ModelServer(
            registered_models=SKLearnModelRepository(args.model_dir)
        ).start([])
