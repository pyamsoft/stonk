export interface LLMProvider {
  close: () => Promise<void>;

  prompt: (prompt: string, onText?: (text: string) => void) => Promise<string>;
}
