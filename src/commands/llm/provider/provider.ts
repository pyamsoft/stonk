export interface LLMProvider {
  close: () => Promise<void>;

  prompt: (
    prompt: string,
    callbacks?: {
      onText?: (text: string) => void;
    },
  ) => Promise<string>;
}
