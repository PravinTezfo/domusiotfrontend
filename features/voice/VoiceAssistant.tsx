import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useHome, PowerResult, visibleRooms } from '../../context/HomeContext';
import { parseVoiceCommand } from './voiceCommands';
import { useSpeechRecognition } from './useSpeechRecognition';

type Phase = 'idle' | 'working' | 'done' | 'error';

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
// "Tube light is", "Everything in Hall is", "All lights are", "3 devices are"
const subject = (summary: string, count: number) =>
  `${capitalize(summary)} ${summary.startsWith('everything') || count === 1 ? 'is' : 'are'}`;

function describeResult(result: PowerResult, on: boolean, summary: string): { phase: Phase; text: string } {
  const state = on ? 'on' : 'off';
  const parts: string[] = [];
  const nothingSent = result.changed === 0 && result.failed === 0;

  if (result.changed > 0) parts.push(`Turned ${state} ${summary}.`);
  if (result.failed > 0) {
    parts.push(`${result.failed === 1 ? '1 device' : `${result.failed} devices`} didn't respond. Check the controller is online and try again.`);
  }
  if (nothingSent && result.alreadyInState === 0 && result.offline > 0) {
    parts.push(`${subject(summary, result.offline)} offline right now.`);
  } else if (result.offline > 0) {
    parts.push(`${result.offline === 1 ? '1 device is' : `${result.offline} devices are`} offline, so ${result.offline === 1 ? 'it was' : 'they were'} skipped.`);
  }
  if (nothingSent && result.alreadyInState > 0) {
    parts.push(`${subject(summary, result.alreadyInState)} already ${state}.`);
  }
  const ok = result.changed > 0 || (result.failed === 0 && result.alreadyInState > 0);
  return { phase: ok && result.failed === 0 ? 'done' : 'error', text: parts.join(' ') };
}

export const VoiceAssistant: React.FC = () => {
  const { state, setDevicesPower } = useHome();
  // voice can only reach ports the admin lets this user see
  const rooms = React.useMemo(() => visibleRooms(state.rooms), [state.rooms]);
  const location = useLocation();
  const currentRoomId = location.pathname.match(/\/room\/([^/]+)/)?.[1] ?? null;
  const currentRoom = rooms.find((r) => r.id === currentRoomId) || null;

  const [isOpen, setIsOpen] = useState(false);
  const [heard, setHeard] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [message, setMessage] = useState('');
  const [typed, setTyped] = useState('');
  const busyRef = useRef(false);

  const runCommand = async (alternatives: string[]) => {
    if (busyRef.current || alternatives.length === 0) return;
    setHeard(alternatives[0]);

    // Use the first recognised alternative that makes sense as a command
    const parsed = alternatives.map((a) => parseVoiceCommand(a, rooms, currentRoomId));
    const command = parsed.find((p) => p.ok) ?? parsed[0];
    if (!command.ok) {
      setPhase('error');
      setMessage(command.reason);
      return;
    }

    busyRef.current = true;
    setPhase('working');
    setMessage(`Turning ${command.on ? 'on' : 'off'} ${command.summary}…`);
    try {
      const result = await setDevicesPower(command.deviceIds, command.on);
      const { phase: nextPhase, text } = describeResult(result, command.on, command.summary);
      setPhase(nextPhase);
      setMessage(text);
    } catch (e) {
      setPhase('error');
      setMessage("Couldn't reach the server. Check your connection and try again.");
    } finally {
      busyRef.current = false;
    }
  };

  const speech = useSpeechRecognition({ onResult: runCommand });

  const open = () => {
    setIsOpen(true);
    setPhase('idle');
    setHeard('');
    setMessage('');
    if (speech.supported) setTimeout(speech.start, 250);
  };
  const close = () => {
    speech.cancel();
    setIsOpen(false);
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const submitTyped = (e: React.FormEvent) => {
    e.preventDefault();
    const text = typed.trim();
    if (!text) return;
    setTyped('');
    runCommand([text]);
  };

  // Examples that work under the voice rules: exact device names, no bulk ON
  const scopeDevices = (currentRoom ? [currentRoom] : rooms).flatMap((r) => r.devices || []);
  const firstDevice = scopeDevices[0]?.name;
  const quickCommands = [
    ...(firstDevice ? [`Turn on ${firstDevice}`] : []),
    ...(currentRoom ? [`Turn off ${currentRoom.name}`] : ['Turn off all lights']),
    'Turn off everything',
  ];

  if (!state.isLoggedIn || !rooms.some((r) => r.devices.length > 0)) return null;
  // Energy pages are read-and-edit screens; the floating mic would cover their numbers and the Save bar
  if (location.pathname.startsWith('/energy')) return null;

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-label="Voice control"
        className="absolute bottom-24 right-4 z-40 w-14 h-14 rounded-full bg-indigo-500 hover:bg-indigo-600 text-white shadow-lg shadow-indigo-500/30 active:scale-95 transition-transform flex items-center justify-center"
      >
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v1a7 7 0 0 1-14 0v-1"/><line x1="12" x2="12" y1="19" y2="22"/></svg>
      </button>

      {isOpen && (
        <div className="absolute inset-0 z-[110] flex items-end justify-center bg-black/60" onClick={close}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Voice control"
            onClick={(e) => e.stopPropagation()}
            className="w-full bg-slate-900 border-t border-slate-700/60 rounded-t-3xl p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] flex flex-col gap-5"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-white">Voice control</h2>
                {currentRoom && <p className="text-xs text-slate-400 mt-0.5">Only {currentRoom.name} devices</p>}
              </div>
              <button type="button" onClick={close} aria-label="Close" className="p-1.5 rounded-full text-slate-400 hover:text-white hover:bg-slate-800">
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
              </button>
            </div>

            {speech.supported ? (
              <div className="flex flex-col items-center gap-3">
                <div className="relative flex items-center justify-center h-24 w-24">
                  {speech.listening && <span className="absolute inset-0 rounded-full bg-red-500/20 animate-ping" />}
                  <button
                    type="button"
                    onClick={speech.listening ? speech.stop : speech.start}
                    disabled={phase === 'working'}
                    aria-label={speech.listening ? 'Stop listening' : 'Start listening'}
                    className={`relative w-20 h-20 rounded-full flex items-center justify-center text-white transition-colors disabled:opacity-50 ${
                      speech.listening ? 'bg-red-500 hover:bg-red-600' : 'bg-indigo-500 hover:bg-indigo-600'
                    }`}
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v1a7 7 0 0 1-14 0v-1"/><line x1="12" x2="12" y1="19" y2="22"/></svg>
                  </button>
                </div>
                <p className="text-sm text-slate-400">
                  {speech.listening ? 'Listening… say the full device name' : phase === 'working' ? 'Working…' : 'Tap the mic and speak'}
                </p>
              </div>
            ) : (
              <p className="text-sm text-slate-300 bg-slate-800/60 rounded-2xl p-4">
                Voice input isn't available in this browser (for example Firefox). Type a command below, or open Domus in Chrome to use your voice.
              </p>
            )}

            <div className="min-h-[72px] rounded-2xl bg-slate-950/50 border border-slate-800 p-4 text-center flex flex-col justify-center gap-1.5" aria-live="polite">
              {(speech.interim || heard) && (
                <p className="text-sm text-white italic">"{speech.interim || heard}"</p>
              )}
              {speech.error && !speech.listening ? (
                <p className="text-sm text-red-300">{speech.error}</p>
              ) : message ? (
                <p className={`text-sm ${phase === 'error' ? 'text-red-300' : phase === 'done' ? 'text-emerald-400' : 'text-slate-300'}`}>{message}</p>
              ) : (
                !speech.interim && !heard && (
                  <p className="text-sm text-slate-400">
                    Say the device name exactly, like "turn on {(firstDevice || 'tube light').toLowerCase()}".
                  </p>
                )
              )}
            </div>

            <form onSubmit={submitTyped} className="flex gap-2">
              <input
                type="text"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder="Type a command"
                aria-label="Type a command"
                className="flex-1 min-w-0 bg-slate-800 text-white text-base px-4 py-3 rounded-xl border border-transparent focus:border-indigo-500 outline-none placeholder:text-slate-500"
              />
              <button
                type="submit"
                disabled={!typed.trim() || phase === 'working'}
                className="bg-indigo-500 hover:bg-indigo-600 disabled:opacity-40 text-white px-4 rounded-xl font-semibold"
              >
                Send
              </button>
            </form>

            <div className="flex flex-wrap gap-2">
              {quickCommands.map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  disabled={phase === 'working'}
                  onClick={() => runCommand([cmd])}
                  className="px-3 py-2 rounded-xl bg-slate-800/70 border border-slate-700/50 text-sm text-slate-300 hover:text-white hover:border-indigo-500/50 disabled:opacity-40"
                >
                  {cmd}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
