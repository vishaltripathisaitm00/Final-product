#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

import os

from pmmlserver import PmmlModel
from kserve.protocol.infer_type import InferInput, InferRequest

model_dir = os.path.join(os.path.dirname(__file__), "example_model", "model")


def test_model():
    server = PmmlModel("model", model_dir)
    server.load()

    request = {"instances": [[5.1, 3.5, 1.4, 0.2]]}
    response = server.predict(request)
    expect_result = [
        {
            "Species": "setosa",
            "Probability_setosa": 1.0,
            "Probability_versicolor": 0.0,
            "Probability_virginica": 0.0,
            "Node_Id": "2",
        }
    ]

    assert response["predictions"] == expect_result


def test_model_v2():
    server = PmmlModel("model", model_dir)
    server.load()

    infer_input = InferInput(
        name="input-0", shape=[1, 4], datatype="FP32", data=[[5.1, 3.5, 1.4, 0.2]]
    )
    request = InferRequest(model_name="model", infer_inputs=[infer_input])
    response = server.predict(request)
    expect_result = [
        {"name": "Species", "shape": [1], "datatype": "BYTES", "data": ["setosa"]},
        {"name": "Probability_setosa", "shape": [1], "datatype": "FP64", "data": [1.0]},
        {
            "name": "Probability_versicolor",
            "shape": [1],
            "datatype": "FP64",
            "data": [0.0],
        },
        {
            "name": "Probability_virginica",
            "shape": [1],
            "datatype": "FP64",
            "data": [0.0],
        },
        {"name": "Node_Id", "shape": [1], "datatype": "BYTES", "data": ["2"]},
    ]
    infer_dict, _ = response.to_rest()
    assert infer_dict["outputs"] == expect_result
    assert response.to_grpc().outputs[0].contents.bytes_contents == [b"setosa"]
