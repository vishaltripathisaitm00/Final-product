#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

from unittest.mock import patch

from kubernetes import client

from kserve import V1beta1PredictorSpec
from kserve import V1beta1TFServingSpec
from kserve import V1beta1InferenceServiceSpec
from kserve import V1beta1InferenceService
from kserve import KServeClient

kserve_client = KServeClient()

mocked_unit_result = """
{
    "api_version": "serving.kserve.io/v1beta1",
    "kind": "InferenceService",
    "metadata": {
        "name": "flower-sample",
        "namespace": "kubeflow"
    },
    "spec": {
        "predictor": {
            "tensorflow": {
                "storage_uri": "gs://kfserving-samples/models/tensorflow/flowers"
            }
        }
    }
}
 """


def generate_inferenceservice():
    tf_spec = V1beta1TFServingSpec(
        storage_uri="gs://kfserving-samples/models/tensorflow/flowers"
    )
    predictor_spec = V1beta1PredictorSpec(tensorflow=tf_spec)

    isvc = V1beta1InferenceService(
        api_version="serving.kserve.io/v1beta1",
        kind="InferenceService",
        metadata=client.V1ObjectMeta(name="flower-sample"),
        spec=V1beta1InferenceServiceSpec(predictor=predictor_spec),
    )
    return isvc


def test_inferenceservice_client_creat():
    """Unit test for kserve create api"""
    with patch(
        "kserve.api.kserve_client.KServeClient.create", return_value=mocked_unit_result
    ):
        isvc = generate_inferenceservice()
        assert mocked_unit_result == kserve_client.create(isvc, namespace="kubeflow")


def test_inferenceservice_client_get():
    """Unit test for kserve get api"""
    with patch(
        "kserve.api.kserve_client.KServeClient.get", return_value=mocked_unit_result
    ):
        assert mocked_unit_result == kserve_client.get(
            "flower-sample", namespace="kubeflow"
        )


def test_inferenceservice_client_watch():
    """Unit test for kserve get api"""
    with patch(
        "kserve.api.kserve_client.KServeClient.get", return_value=mocked_unit_result
    ):
        assert mocked_unit_result == kserve_client.get(
            "flower-sample", namespace="kubeflow", watch=True, timeout_seconds=120
        )


def test_inferenceservice_client_patch():
    """Unit test for kserve patch api"""
    with patch(
        "kserve.api.kserve_client.KServeClient.patch", return_value=mocked_unit_result
    ):
        isvc = generate_inferenceservice()
        assert mocked_unit_result == kserve_client.patch(
            "flower-sample", isvc, namespace="kubeflow"
        )


def test_inferenceservice_client_rollout_canary():
    """Unit test for kserve promote api"""
    with patch(
        "kserve.api.kserve_client.KServeClient.rollout_canary",
        return_value=mocked_unit_result,
    ):
        assert mocked_unit_result == kserve_client.rollout_canary(
            "flower-sample", namespace="kubeflow"
        )


def test_inferenceservice_client_replace():
    """Unit test for kserve replace api"""
    with patch(
        "kserve.api.kserve_client.KServeClient.replace", return_value=mocked_unit_result
    ):
        isvc = generate_inferenceservice()
        assert mocked_unit_result == kserve_client.replace(
            "flower-sample", isvc, namespace="kubeflow"
        )


def test_inferenceservice_client_delete():
    """Unit test for kserve delete api"""
    with patch(
        "kserve.api.kserve_client.KServeClient.delete", return_value=mocked_unit_result
    ):
        assert mocked_unit_result == kserve_client.delete(
            "flower-sample", namespace="kubeflow"
        )
