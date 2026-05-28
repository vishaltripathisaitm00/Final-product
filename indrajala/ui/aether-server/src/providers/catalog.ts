/**
 * AI Provider Catalog
 * 
 * Comprehensive catalog of AI providers with models, capabilities, and configuration.
 * Supports fallback chains, streaming, and multi-provider setup.
 */

export type ProviderId = 
  | 'openai' 
  | 'anthropic' 
  | 'google' 
  | 'groq' 
  | 'cerebras' 
  | 'sambanova' 
  | 'local' 
  | 'openrouter'
  | 'cohere'
  | 'mistral'
  | 'perplexity';

export type ModelPhase = 'see' | 'predict' | 'heal' | 'chat' | 'reasoning';

export interface ModelInfo {
  id: string;
  name: string;
  displayName: string;
  version?: string;
  contextWindow: number;
  maxTokens: number;
  costPer1kInputTokens: number;
  costPer1kOutputTokens: number;
  supportsVision: boolean;
  supportsToolUse: boolean;
  supportsStreaming: boolean;
  supportsReasons: boolean;
  capabilities: string[];
  recommendedFor: ModelPhase[];
  releaseDate?: string;
  deprecated?: boolean;
}

export interface ProviderDefinition {
  id: ProviderId;
  name: string;
  displayName: string;
  icon?: string;
  baseUrl: string;
  apiKeyEnvVar: string;
  supportsStreaming: boolean;
  supportsVision: boolean;
  supportsToolUse: boolean;
  supportsReasons: boolean;
  documentationUrl: string;
  models: ModelInfo[];
  defaultModels: Partial<Record<ModelPhase, string>>;
  modelsByPhase: Partial<Record<ModelPhase, string[]>>;
  rateLimit?: {
    requestsPerMinute?: number;
    tokensPerMinute?: number;
  };
  authentication: {
    type: 'bearer' | 'api-key' | 'custom';
    headerName?: string;
    prefixToken?: string;
  };
  features: {
    streaming: boolean;
    vision: boolean;
    toolUse: boolean;
    reasoning: boolean;
    functionCalling: boolean;
    batchProcessing: boolean;
    finetuning: boolean;
  };
  healthCheckEndpoint?: string;
}
