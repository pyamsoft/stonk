export interface LLMProvider {
  close: () => Promise<void>;

  prompt: (
    prompt: string,
    callbacks?: {
      onText?: (fullText: string, delta: string) => void;
    },
  ) => Promise<string>;
}
