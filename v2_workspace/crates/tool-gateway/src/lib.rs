//! Security gateway enforcing execution constraints and limit checks on agent tools
pub struct ToolGateway {
    pub allowed_namespaces: Vec<String>,
    pub max_replicas_limit: u32,
}

impl ToolGateway {
    pub fn check_limits(&self, namespace: &str, scale_replicas: u32) -> Result<(), String> {
        if !self.allowed_namespaces.contains(&namespace.to_string()) {
            return Err(format!("Security Violation: Namespace '{}' is outside tool permissions bounds.", namespace));
        }
        if scale_replicas > self.max_replicas_limit {
            return Err(format!("Resource Limit Exceeded: Scale request for {} replicas exceeds maximum bound of {}.", scale_replicas, self.max_replicas_limit));
        }
        Ok(())
    }
}
