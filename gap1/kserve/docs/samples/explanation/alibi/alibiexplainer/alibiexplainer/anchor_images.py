#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

import numpy as np
import alibi
from alibi.api.interfaces import Explanation
from alibi.utils.wrappers import ArgmaxTransformer
from alibiexplainer.explainer_wrapper import ExplainerWrapper
from typing import Callable, List, Optional, Dict

from kserve.logging import logger


class AnchorImages(ExplainerWrapper):
    def __init__(
        self,
        predict_fn: Callable,
        explainer: Optional[alibi.explainers.AnchorImage],
        **kwargs,
    ):
        if explainer is None:
            raise Exception("Anchor images requires a built explainer")
        self.predict_fn = predict_fn
        self.anchors_image = explainer
        self.kwargs = kwargs

    def explain(self, inputs: List, headers: Dict[str, str] = None) -> Explanation:
        arr = np.array(inputs)
        # check if predictor returns predicted class or prediction probabilities for each class
        # if needed adjust predictor so it returns the predicted class
        if np.argmax(self.predict_fn(arr).shape) == 0:
            self.anchors_image.predictor = self.predict_fn
        else:
            self.anchors_image.predictor = ArgmaxTransformer(self.predict_fn)
        logger.info("Calling explain on image of shape %s", (arr.shape,))
        logger.info("anchor image call with %s", self.kwargs)
        anchor_exp = self.anchors_image.explain(arr[0], **self.kwargs)
        return anchor_exp
