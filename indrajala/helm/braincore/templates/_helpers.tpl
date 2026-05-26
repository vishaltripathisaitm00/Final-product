{{- define "braincore.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "braincore.fullname" -}}
{{- printf "%s-%s" .Release.Name (include "braincore.name" .) | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "braincore.labels" -}}
app.kubernetes.io/name: {{ include "braincore.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
app.kubernetes.io/component: braincore
app.kubernetes.io/part-of: indrajala
{{- end -}}
