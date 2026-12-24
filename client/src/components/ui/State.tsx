type Tone = 'ok' | 'bad' | 'warn' | 'info' | 'quiet';

const RUN: Record<string, [Tone, string]> = {
  completed: ['ok', 'Completed'],
  success: ['ok', 'Completed'],
  failed: ['bad', '! Failed'],
  error: ['bad', '! Failed'],
  running: ['info', 'Running'],
  pending: ['warn', 'Waiting'],
};

/** A state as one small tinted pill. */
export function State({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return <span className={`app-state app-state--${tone}`}>{children}</span>;
}

/** A run's status. The server stores the word in more than one case. */
export function RunState({ status }: { status?: string }) {
  const [tone, label] = RUN[(status || '').toLowerCase()] ?? ['quiet', status || 'Unknown'];
  return <State tone={tone}>{label}</State>;
}

export const isActive = (status?: string) => (status || '').toLowerCase() === 'active';
