#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

import os
import pytest
from xgbserver import XGBoostModelRepository

model_dir = os.path.join(os.path.dirname(__file__), "example_model")
invalid_model_dir = os.path.join(
    os.path.dirname(__file__), "model_not_exist", "bst_model"
)


@pytest.mark.asyncio
async def test_load():
    repo = XGBoostModelRepository(model_dir=model_dir, nthread=1)
    model_name = "bst_model"
    await repo.load(model_name)
    assert repo.get_model(model_name) is not None
    assert repo.is_model_ready(model_name)


@pytest.mark.asyncio
async def test_load_fail():
    with pytest.raises(Exception):
        repo = XGBoostModelRepository(model_dir=invalid_model_dir, nthread=1)
        model_name = "bst_model"
        assert repo.get_model(model_name) is None
        assert not repo.is_model_ready(model_name)
