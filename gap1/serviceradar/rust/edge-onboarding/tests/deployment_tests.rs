/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

//! Tests for deployment type detection.

use edge_onboarding::DeploymentType;

#[test]
fn test_deployment_type_as_str() {
    assert_eq!(DeploymentType::Docker.as_str(), "docker");
    assert_eq!(DeploymentType::Kubernetes.as_str(), "kubernetes");
    assert_eq!(DeploymentType::BareMetal.as_str(), "bare-metal");
}

// Note: Actual detection tests would require mocking the environment
// or running in actual Docker/K8s environments.
