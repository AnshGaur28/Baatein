import { useCallback, useEffect, useRef, useState } from 'react';

const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
// Browsers do not let the chat bubble on other websites use the microphone.
export const canDictate = Boolean(Recognition) && window.parent === window;

const ERRORS = {
  'not-allowed': 'Allow the microphone in your browser to dictate',
  'audio-capture': 'No microphone was found',
  network: 'Dictation needs an internet connection',
};

export function useDictation({ onText, onError }) {
  const recognition = useRef(null);
  const [listening, setListening] = useState(false);

  const stop = useCallback(() => recognition.current?.stop(), []);
  useEffect(() => stop, [stop]);

  const start = () => {
    const current = new Recognition();
    current.lang = navigator.language;
    current.continuous = true;
    current.onresult = (event) => {
      const heard = [...event.results].slice(event.resultIndex).filter((result) => result.isFinal);
      if (heard.length) onText(heard.map((result) => result[0].transcript.trim()).join(' '));
    };
    current.onerror = (event) => ERRORS[event.error] && onError(new Error(ERRORS[event.error]));
    current.onend = () => setListening(false);
    recognition.current = current;
    current.start();
    setListening(true);
  };

  return { listening, toggle: listening ? stop : start, stop };
}
