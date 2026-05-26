#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

import pytest

from kserve import ModelServer, ModelRepository
from kserve.protocol.rest.server import RESTServer
from kserve.constants.constants import FASTAPI_APP_IMPORT_STRING


@pytest.fixture(scope="session")
def server():
    server = ModelServer(registered_models=ModelRepository())
    rest_server = RESTServer(
        FASTAPI_APP_IMPORT_STRING,
        server.dataplane,
        server.model_repository_extension,
        http_port=8080,
    )
    rest_server.create_application()
    yield server
