// Optional Web Speech API microphone helper for mobile/desktop dictation

const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition || null;

export function isSpeechSupported() {
  return Boolean(SpeechRec);
}

export function startDictation({ onResult, onStateChange, onError }) {
  if (!SpeechRec) {
    onError?.('Voice input is not supported on this browser.');
    return null;
  }
  const rec = new SpeechRec();
  rec.lang = 'en-IN';
  rec.interimResults = false;
  rec.maxAlternatives = 1;

  rec.onstart = () => onStateChange?.(true);
  rec.onend = () => onStateChange?.(false);
  rec.onerror = () => {
    onStateChange?.(false);
    onError?.('Could not hear that clearly. Try typing instead.');
  };
  rec.onresult = (event) => {
    const transcript = event?.results?.[0]?.[0]?.transcript || '';
    if (transcript.trim()) onResult?.(transcript.trim());
  };

  try {
    rec.start();
    return rec;
  } catch {
    onStateChange?.(false);
    return null;
  }
}
