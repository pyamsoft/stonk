export interface LLMProvider {
  close: () => Promise<void>;

  prompt: (prompt: string) => Promise<string>;
}
