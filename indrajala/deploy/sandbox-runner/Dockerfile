FROM ubuntu:24.04

ARG TARGETARCH
ARG TERRAFORM_VERSION=1.8.5
ARG KUBECTL_VERSION=v1.30.3
ARG HELM_VERSION=v3.15.3
ARG TFLINT_VERSION=v0.52.0
ARG CONFTEST_VERSION=0.53.0
ARG TFSEC_VERSION=1.28.14
ARG TRIVY_VERSION=0.53.0
ARG KYVERNO_VERSION=v1.12.5

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONUNBUFFERED=1 \
    RUNNER_PORT=8080 \
    RUNNER_WORKDIR=/runner/work \
    RUNNER_MAX_SECONDS=300

RUN apt-get update && apt-get install -y --no-install-recommends \
    ansible \
    ca-certificates \
    curl \
    git \
    gnupg \
    jq \
    openssh-client \
    python3 \
    python3-pip \
    shellcheck \
    unzip \
    wget \
    xz-utils \
  && rm -rf /var/lib/apt/lists/*

RUN case "${TARGETARCH:-amd64}" in \
      amd64) ARCH=amd64; TFSEC_ARCH=amd64; TRIVY_ARCH=64bit; KYVERNO_ARCH=x86_64; OC_ARCH=linux ;; \
      arm64) ARCH=arm64; TFSEC_ARCH=arm64; TRIVY_ARCH=ARM64; KYVERNO_ARCH=arm64; OC_ARCH=linux-arm64 ;; \
      *) ARCH=amd64; TFSEC_ARCH=amd64; TRIVY_ARCH=64bit; KYVERNO_ARCH=x86_64; OC_ARCH=linux ;; \
    esac \
  && curl -fsSLo /tmp/terraform.zip "https://releases.hashicorp.com/terraform/${TERRAFORM_VERSION}/terraform_${TERRAFORM_VERSION}_linux_${ARCH}.zip" \
  && unzip /tmp/terraform.zip -d /usr/local/bin \
  && curl -fsSLo /usr/local/bin/kubectl "https://dl.k8s.io/release/${KUBECTL_VERSION}/bin/linux/${ARCH}/kubectl" \
  && chmod +x /usr/local/bin/kubectl \
  && curl -fsSLo /tmp/helm.tgz "https://get.helm.sh/helm-${HELM_VERSION}-linux-${ARCH}.tar.gz" \
  && tar -xzf /tmp/helm.tgz -C /tmp \
  && mv "/tmp/linux-${ARCH}/helm" /usr/local/bin/helm \
  && curl -fsSLo /tmp/tflint.zip "https://github.com/terraform-linters/tflint/releases/download/${TFLINT_VERSION}/tflint_linux_${ARCH}.zip" \
  && unzip /tmp/tflint.zip -d /usr/local/bin \
  && curl -fsSLo /usr/local/bin/conftest "https://github.com/open-policy-agent/conftest/releases/download/v${CONFTEST_VERSION}/conftest_${CONFTEST_VERSION}_Linux_${ARCH}" \
  && chmod +x /usr/local/bin/conftest \
  && curl -fsSLo /usr/local/bin/tfsec "https://github.com/aquasecurity/tfsec/releases/download/v${TFSEC_VERSION}/tfsec-linux-${TFSEC_ARCH}" \
  && chmod +x /usr/local/bin/tfsec \
  && curl -fsSLo /tmp/trivy.tgz "https://github.com/aquasecurity/trivy/releases/download/v${TRIVY_VERSION}/trivy_${TRIVY_VERSION}_Linux-${TRIVY_ARCH}.tar.gz" \
  && tar -xzf /tmp/trivy.tgz -C /tmp trivy \
  && mv /tmp/trivy /usr/local/bin/trivy \
  && curl -fsSLo /tmp/kyverno.tgz "https://github.com/kyverno/kyverno/releases/download/${KYVERNO_VERSION}/kyverno-cli_${KYVERNO_VERSION}_linux_${KYVERNO_ARCH}.tar.gz" \
  && tar -xzf /tmp/kyverno.tgz -C /tmp kyverno \
  && mv /tmp/kyverno /usr/local/bin/kyverno \
  && curl -fsSLo /tmp/oc.tgz "https://mirror.openshift.com/pub/openshift-v4/clients/ocp/stable/openshift-client-${OC_ARCH}.tar.gz" \
  && tar -xzf /tmp/oc.tgz -C /tmp oc \
  && mv /tmp/oc /usr/local/bin/oc \
  && rm -rf /tmp/*

RUN pip3 install --break-system-packages --no-cache-dir ansible-lint ansible-rulebook checkov

RUN groupadd -g 10001 runner && useradd -r -u 10001 -g runner -d /runner runner \
  && mkdir -p /runner/work /runner/bin \
  && chown -R runner:runner /runner

COPY runner.py /runner/runner.py
COPY entrypoint.sh /runner/entrypoint.sh
RUN chmod +x /runner/entrypoint.sh /runner/runner.py

USER runner
WORKDIR /runner
EXPOSE 8080
ENTRYPOINT ["/runner/entrypoint.sh"]
