import {useEffect, useRef, useState} from 'react';
import {Capacitor} from '@capacitor/core';
import {auth} from './auth';

type Status = 'idle' | 'starting' | 'listening' | 'finishing';
type Session = {
  controller: AbortController;
  audio?: AudioContext;
  stream?: MediaStream;
  socket?: WebSocket;
  source?: MediaStreamAudioSourceNode;
  processor?: AudioWorkletNode;
  timer?: number;
  finishTimer?: number;
  stopping: boolean;
  awaitingCommit: boolean;
};

const sampleRate = 16000;
const limitMs = 120_000;

function release(session: Session) {
  window.clearTimeout(session.timer);
  window.clearTimeout(session.finishTimer);
  session.controller.abort();
  session.stream?.getTracks().forEach(track => track.stop());
  session.source?.disconnect();
  if (session.processor) {
    session.processor.port.onmessage = null;
    session.processor.port.close();
    session.processor.disconnect();
  }
  if (session.audio && session.audio.state !== 'closed') void session.audio.close().catch(() => {});
  if (session.socket) {
    session.socket.onmessage = null;
    session.socket.onerror = null;
    session.socket.onclose = null;
    if (session.socket.readyState < WebSocket.CLOSING) session.socket.close();
  }
}

function sendAudio(socket: WebSocket, buffer: ArrayBuffer, commit = false) {
  let binary = '';
  for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte);
  socket.send(JSON.stringify({
    message_type: 'input_audio_chunk',
    audio_base_64: btoa(binary),
    sample_rate: sampleRate,
    commit,
  }));
}

export function useLiveDictation() {
  const current = useRef<Session | null>(null);
  const [status, setStatus] = useState<Status>('idle');
  const [partial, setPartial] = useState('');
  const [error, setError] = useState('');

  function finish(session: Session, message = '') {
    if (current.current !== session) return;
    current.current = null;
    release(session);
    setPartial('');
    setError(message);
    setStatus('idle');
  }

  function stop() {
    const session = current.current;
    if (!session || session.stopping) return;
    if (!session.processor || session.socket?.readyState !== WebSocket.OPEN) {
      finish(session);
      return;
    }
    session.stopping = true;
    window.clearTimeout(session.timer);
    setStatus('finishing');
    session.stream?.getTracks().forEach(track => track.stop());
    session.processor.port.postMessage('flush');
    session.finishTimer = window.setTimeout(() => finish(session), 4500);
  }

  useEffect(() => {
    function onVisibilityChange() {
      if (document.hidden) stop();
    }
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      const session = current.current;
      current.current = null;
      if (session) release(session);
    };
  }, []);

  async function start(onTranscript: (text: string) => void) {
    if (current.current) return;
    setError('');
    setPartial('');
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext || !window.AudioWorkletNode) {
      setError('Este navegador no admite dictado con micrófono.');
      return;
    }

    const session: Session = {controller: new AbortController(), stopping: false, awaitingCommit: false};
    current.current = session;
    setStatus('starting');
    session.timer = window.setTimeout(() => finish(session, 'No se pudo iniciar el dictado a tiempo.'), 25_000);
    try {
      const audio = new AudioContext({sampleRate});
      session.audio = audio;
      await audio.resume();
      if (current.current !== session) return;
      if (audio.sampleRate !== sampleRate || !audio.audioWorklet) {
        throw new Error('Este dispositivo no admite el formato de audio del dictado.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {channelCount: 1, echoCancellation: true, noiseSuppression: true}
      });
      if (current.current !== session) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      session.stream = stream;
      await audio.audioWorklet.addModule('/konnect-dictation-pcm.js');
      const {token: accessToken} = await auth.ensureActiveSession();
      if (current.current !== session) return;
      const endpoint = (Capacitor.isNativePlatform() ? 'https://app.kubbonet.com' : '') + '/api/dictation/token';
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {Authorization: 'Bearer ' + accessToken},
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        signal: session.controller.signal,
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || typeof payload?.token !== 'string' || !payload.token) {
        throw new Error(payload?.error || 'El servidor de Konnect no pudo iniciar el dictado.');
      }
      if (current.current !== session) return;

      const url = new URL('wss://api.elevenlabs.io/v1/speech-to-text/realtime');
      url.search = new URLSearchParams({
        token: payload.token,
        model_id: 'scribe_v3_live',
        audio_format: 'pcm_16000',
        commit_strategy: 'vad',
        language_code: 'es',
      }).toString();
      const socket = new WebSocket(url);
      session.socket = socket;
      socket.onerror = () => finish(session, 'Se perdió la conexión con el dictado.');
      socket.onclose = () => finish(session, session.stopping ? '' : 'El dictado se desconectó.');
      socket.onmessage = event => {
        if (current.current !== session || typeof event.data !== 'string') return;
        try {
          const message = JSON.parse(event.data);
          const transcript = typeof message.text === 'string' ? message.text : '';
          switch (message.message_type) {
            case 'session_started': {
              if (session.processor || session.stopping) break;
              const source = audio.createMediaStreamSource(stream);
              const processor = new AudioWorkletNode(audio, 'konnect-dictation-pcm');
              session.source = source;
              session.processor = processor;
              processor.port.onmessage = event => {
                if (current.current !== session || socket.readyState !== WebSocket.OPEN) return;
                if (socket.bufferedAmount > 256_000) {
                  finish(session, 'La conexión es demasiado lenta para continuar el dictado.');
                  return;
                }
                try {
                  if (event.data instanceof ArrayBuffer) sendAudio(socket, event.data);
                  else if (session.stopping && event.data === null) {
                    session.awaitingCommit = true;
                    sendAudio(socket, new ArrayBuffer(3200), true);
                  }
                } catch {
                  finish(session, 'No se pudo enviar el audio del dictado.');
                }
              };
              source.connect(processor).connect(audio.destination);
              window.clearTimeout(session.timer);
              session.timer = window.setTimeout(stop, limitMs);
              setStatus('listening');
              break;
            }
            case 'partial_transcript':
              setPartial(transcript);
              break;
            case 'committed_transcript':
              if (transcript.trim()) onTranscript(transcript.trim());
              setPartial('');
              if (session.awaitingCommit) {
                window.clearTimeout(session.finishTimer);
                session.finishTimer = window.setTimeout(() => finish(session), 1000);
              }
              break;
            default:
              if (typeof message.message_type === 'string' &&
                  /error|quota|limit|throttled|resource_exhausted/i.test(message.message_type)) {
                finish(session, 'ElevenLabs interrumpió el dictado. Revisa la conexión o el saldo.');
              }
          }
        } catch {
          finish(session, 'No se pudo procesar la transcripción.');
        }
      };
    } catch (cause) {
      const message = cause instanceof Error && cause.name === 'NotAllowedError'
        ? 'Da permiso al micrófono para dictar.'
        : cause instanceof Error ? cause.message : 'No se pudo activar el micrófono.';
      finish(session, message);
    }
  }

  return {status, partial, error, start, stop};
}
