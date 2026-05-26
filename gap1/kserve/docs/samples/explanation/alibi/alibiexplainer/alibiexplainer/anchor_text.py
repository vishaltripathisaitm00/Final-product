#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

import numpy as np
import spacy
import alibi
from alibi.api.interfaces import Explanation
from alibi.utils.download import spacy_model
from alibi.utils.wrappers import ArgmaxTransformer
from alibiexplainer.explainer_wrapper import ExplainerWrapper
from typing import Callable, List, Optional, Dict

from kserve.logging import logger


class AnchorText(ExplainerWrapper):
    def __init__(
        self,
        predict_fn: Callable,
        explainer: Optional[alibi.explainers.AnchorText],
        spacy_language_model: str = "en_core_web_md",
        **kwargs,
    ):
        self.predict_fn = predict_fn
        self.kwargs = kwargs
        logger.info("Anchor Text args %s", self.kwargs)
        if explainer is None:
            logger.info("Loading Spacy Language model for %s", spacy_language_model)
            spacy_model(model=spacy_language_model)
            self.nlp = spacy.load(spacy_language_model)
            logger.info("Language model loaded")
        self.anchors_text = explainer

    def explain(self, inputs: List, headers: Dict[str, str] = None) -> Explanation:
        if self.anchors_text is None:
            self.anchors_text = alibi.explainers.AnchorText(
                predictor=self.predict_fn, sampling_strategy="unknown", nlp=self.nlp
            )

        # We assume the input has batch dimension but Alibi explainers presently assume no batch
        input_words = inputs[0]

        # check if predictor returns predicted class or prediction probabilities for each class
        # if needed adjust predictor so it returns the predicted class
        if np.argmax(self.predict_fn([input_words]).shape) == 0:
            self.anchors_text.predictor = self.predict_fn
        else:
            self.anchors_text.predictor = ArgmaxTransformer(self.predict_fn)

        anchor_exp = self.anchors_text.explain(input_words, **self.kwargs)
        return anchor_exp
