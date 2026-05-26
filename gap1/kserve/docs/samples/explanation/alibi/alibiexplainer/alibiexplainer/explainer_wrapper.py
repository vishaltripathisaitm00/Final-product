#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

from alibi.api.interfaces import Explanation
from typing import List, Optional, Dict


class ExplainerWrapper:
    def validate(self, training_data_url: Optional[str]):
        pass

    def explain(self, inputs: List, headers: Dict[str, str] = None) -> Explanation:
        pass
