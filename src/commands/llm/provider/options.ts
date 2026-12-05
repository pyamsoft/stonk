export interface LLMProviderOptions {
  scheme: "http" | "https";
  hostname: string;
  port: number;
  password: string;
}
