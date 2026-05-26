#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

from enum import Enum, auto as auto_value
from .encoder_model import HuggingfaceEncoderModel
from .generative_model import HuggingfaceGenerativeModel
from .time_series_model import HuggingFaceTimeSeriesModel


class Backend(str, Enum):
    """
    Backend defines the framework used to load a model
    """

    auto = auto_value()
    huggingface = auto_value()
    vllm = auto_value()


__all__ = [
    "HuggingfaceGenerativeModel",
    "HuggingfaceEncoderModel",
    "HuggingFaceTimeSeriesModel",
]
