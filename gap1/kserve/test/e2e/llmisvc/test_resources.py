#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

import os

from .fixtures import KSERVE_TEST_NAMESPACE

# GatewayClass name - can be overridden via GATEWAY_CLASS_NAME env var (e.g., "istio")
GATEWAY_CLASS_NAME = os.environ.get("GATEWAY_CLASS_NAME", "envoy")

ROUTER_GATEWAYS = [
    {
        "apiVersion": "gateway.networking.k8s.io/v1",
        "kind": "Gateway",
        "metadata": {
            "name": "router-gateway-1",
            "namespace": KSERVE_TEST_NAMESPACE,
        },
        "spec": {
            "gatewayClassName": GATEWAY_CLASS_NAME,
            "listeners": [
                {
                    "name": "http",
                    "port": 80,
                    "protocol": "HTTP",
                    "allowedRoutes": {
                        "namespaces": {
                            "from": "All",
                        },
                    },
                },
            ],
        },
    },
    {
        "apiVersion": "gateway.networking.k8s.io/v1",
        "kind": "Gateway",
        "metadata": {
            "name": "router-gateway-2",
            "namespace": KSERVE_TEST_NAMESPACE,
        },
        "spec": {
            "gatewayClassName": GATEWAY_CLASS_NAME,
            "listeners": [
                {
                    "name": "http",
                    "port": 80,
                    "protocol": "HTTP",
                    "allowedRoutes": {
                        "namespaces": {
                            "from": "All",
                        },
                    },
                },
            ],
        },
    },
]

ROUTER_ROUTES = [
    {
        "apiVersion": "gateway.networking.k8s.io/v1",
        "kind": "HTTPRoute",
        "metadata": {
            "name": "router-route-1",
            "namespace": KSERVE_TEST_NAMESPACE,
        },
        "spec": {
            "parentRefs": [
                {
                    "name": "router-gateway-1",
                    "namespace": KSERVE_TEST_NAMESPACE,
                }
            ],
            "rules": [
                {
                    "matches": [
                        {
                            "path": {
                                "type": "PathPrefix",
                                "value": "/kserve-ci-e2e-test/router-with-refs-test/v1/completions",
                            },
                        },
                    ],
                    "filters": [
                        {
                            "type": "URLRewrite",
                            "urlRewrite": {
                                "path": {
                                    "replacePrefixMatch": "/v1/completions",
                                    "type": "ReplacePrefixMatch",
                                },
                            },
                        },
                    ],
                    "backendRefs": [
                        {
                            "group": "inference.networking.k8s.io",
                            "kind": "InferencePool",
                            "name": "router-with-refs-test-inference-pool",
                            "namespace": KSERVE_TEST_NAMESPACE,
                            "port": 8000,
                        }
                    ],
                },
                {
                    "matches": [
                        {
                            "path": {
                                "type": "PathPrefix",
                                "value": "/kserve-ci-e2e-test/router-with-refs-test/v1/chat/completions",
                            },
                        },
                    ],
                    "filters": [
                        {
                            "type": "URLRewrite",
                            "urlRewrite": {
                                "path": {
                                    "replacePrefixMatch": "/v1/chat/completions",
                                    "type": "ReplacePrefixMatch",
                                },
                            },
                        },
                    ],
                    "backendRefs": [
                        {
                            "group": "inference.networking.k8s.io",
                            "kind": "InferencePool",
                            "name": "router-with-refs-test-inference-pool",
                            "namespace": KSERVE_TEST_NAMESPACE,
                            "port": 8000,
                        }
                    ],
                },
                {
                    "matches": [
                        {
                            "path": {
                                "type": "PathPrefix",
                                "value": "/kserve-ci-e2e-test/router-with-refs-test",
                            },
                        },
                    ],
                    "filters": [
                        {
                            "type": "URLRewrite",
                            "urlRewrite": {
                                "path": {
                                    "replacePrefixMatch": "/",
                                    "type": "ReplacePrefixMatch",
                                },
                            },
                        },
                    ],
                    "backendRefs": [
                        {
                            "group": "",
                            "kind": "Service",
                            "name": "router-with-refs-test-kserve-workload-svc",
                            "namespace": KSERVE_TEST_NAMESPACE,
                            "port": 8000,
                        }
                    ],
                },
            ],
        },
    },
    {
        "apiVersion": "gateway.networking.k8s.io/v1",
        "kind": "HTTPRoute",
        "metadata": {
            "name": "router-route-2",
            "namespace": KSERVE_TEST_NAMESPACE,
        },
        "spec": {
            "parentRefs": [
                {
                    "name": "router-gateway-1",
                    "namespace": KSERVE_TEST_NAMESPACE,
                }
            ],
            "rules": [
                {
                    "matches": [
                        {
                            "path": {
                                "type": "PathPrefix",
                                "value": "/kserve-ci-e2e-test/router-with-refs-test/health",
                            },
                        },
                    ],
                    "filters": [
                        {
                            "type": "URLRewrite",
                            "urlRewrite": {
                                "path": {
                                    "replacePrefixMatch": "/health",
                                    "type": "ReplacePrefixMatch",
                                },
                            },
                        },
                    ],
                    "backendRefs": [
                        {
                            "group": "",
                            "kind": "Service",
                            "name": "router-with-refs-test-kserve-workload-svc",
                            "namespace": KSERVE_TEST_NAMESPACE,
                            "port": 8000,
                        }
                    ],
                },
            ],
        },
    },
    {
        "apiVersion": "gateway.networking.k8s.io/v1",
        "kind": "HTTPRoute",
        "metadata": {
            "name": "router-route-3",
            "namespace": KSERVE_TEST_NAMESPACE,
        },
        "spec": {
            "parentRefs": [
                {
                    "name": "router-gateway-2",
                    "namespace": KSERVE_TEST_NAMESPACE,
                }
            ],
            "rules": [
                {
                    "matches": [
                        {
                            "path": {
                                "type": "PathPrefix",
                                "value": "/kserve-ci-e2e-test/router-with-refs-pd-test/v1/completions",
                            },
                        },
                    ],
                    "filters": [
                        {
                            "type": "URLRewrite",
                            "urlRewrite": {
                                "path": {
                                    "replacePrefixMatch": "/v1/completions",
                                    "type": "ReplacePrefixMatch",
                                },
                            },
                        },
                    ],
                    "backendRefs": [
                        {
                            "group": "inference.networking.k8s.io",
                            "kind": "InferencePool",
                            "name": "router-with-refs-pd-test-inference-pool",
                            "namespace": KSERVE_TEST_NAMESPACE,
                            "port": 8000,
                        }
                    ],
                },
                {
                    "matches": [
                        {
                            "path": {
                                "type": "PathPrefix",
                                "value": "/kserve-ci-e2e-test/router-with-refs-pd-test/v1/chat/completions",
                            },
                        },
                    ],
                    "filters": [
                        {
                            "type": "URLRewrite",
                            "urlRewrite": {
                                "path": {
                                    "replacePrefixMatch": "/v1/chat/completions",
                                    "type": "ReplacePrefixMatch",
                                },
                            },
                        },
                    ],
                    "backendRefs": [
                        {
                            "group": "inference.networking.k8s.io",
                            "kind": "InferencePool",
                            "name": "router-with-refs-pd-test-inference-pool",
                            "namespace": KSERVE_TEST_NAMESPACE,
                            "port": 8000,
                        }
                    ],
                },
                {
                    "matches": [
                        {
                            "path": {
                                "type": "PathPrefix",
                                "value": "/kserve-ci-e2e-test/router-with-refs-pd-test",
                            },
                        },
                    ],
                    "filters": [
                        {
                            "type": "URLRewrite",
                            "urlRewrite": {
                                "path": {
                                    "replacePrefixMatch": "/",
                                    "type": "ReplacePrefixMatch",
                                },
                            },
                        },
                    ],
                    "backendRefs": [
                        {
                            "group": "",
                            "kind": "Service",
                            "name": "router-with-refs-pd-test-kserve-workload-svc",
                            "namespace": KSERVE_TEST_NAMESPACE,
                            "port": 8000,
                        }
                    ],
                },
            ],
        },
    },
    {
        "apiVersion": "gateway.networking.k8s.io/v1",
        "kind": "HTTPRoute",
        "metadata": {
            "name": "router-route-4",
            "namespace": KSERVE_TEST_NAMESPACE,
        },
        "spec": {
            "parentRefs": [
                {
                    "name": "router-gateway-2",
                    "namespace": KSERVE_TEST_NAMESPACE,
                }
            ],
            "rules": [
                {
                    "matches": [
                        {
                            "path": {
                                "type": "PathPrefix",
                                "value": "/kserve-ci-e2e-test/router-with-refs-pd-test/health",
                            },
                        },
                    ],
                    "filters": [
                        {
                            "type": "URLRewrite",
                            "urlRewrite": {
                                "path": {
                                    "replacePrefixMatch": "/health",
                                    "type": "ReplacePrefixMatch",
                                },
                            },
                        },
                    ],
                    "backendRefs": [
                        {
                            "group": "",
                            "kind": "Service",
                            "name": "router-with-refs-pd-test-kserve-workload-svc",
                            "namespace": KSERVE_TEST_NAMESPACE,
                            "port": 8000,
                        }
                    ],
                },
            ],
        },
    },
]
