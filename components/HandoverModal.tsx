import React, { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { db } from '../firebase';
import { useAuth } from '../contexts/AuthContext';
import type { Task } from '../types';

interface HandoverModalProps {
  task: Task;
  onClose: () => void;
  onVerified?: () => void;
}

/**
 * Hand-over / completion proof.
 *
 * The requester shows a QR code unique to the task. The marshal scans it (or
 * types the 6-character code) at the hand-over, which proves both people were
 * together at the same place and time. Only the two task participants can read
 * the code (it lives in tasks/{id}/private/handover, locked down by rules).
 */
const HandoverModal: React.FC<HandoverModalProps> = ({ task, onClose, onVerified }) => {
  const { user } = useAuth();
  const isRequester = user?.id === task.requesterId;

  const [code, setCode] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const handoverRef = useCallback(
    () => db.collection('tasks').doc(task.id).collection('private').doc('handover'),
    [task.id]
  );

  const stopCamera = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setScanning(false);
  }, []);

  const verifyCode = useCallback(
    async (scanned: string) => {
      const expected = (await handoverRef().get()).data()?.code;
      if (!expected) throw new Error('The requester has not opened the hand-over code yet. Ask them to show their QR.');
      if (String(scanned).trim().toUpperCase() !== String(expected).toUpperCase()) {
        throw new Error('That code does not belong to this task.');
      }
      await db.collection('tasks').doc(task.id).update({
        handoverVerified: true,
        handoverAt: Date.now(),
      });
      onVerified?.();
      onClose();
    },
    [handoverRef, task.id, onVerified, onClose]
  );

  // Requester: create (once) and render the task's hand-over code.
  useEffect(() => {
    if (!isRequester) return;
    let cancelled = false;

    (async () => {
      const ref = handoverRef();
      const existing = await ref.get();
      let value = existing.exists ? String(existing.data()?.code || '') : '';

      if (!value) {
        value = Math.random().toString(36).slice(2, 8).toUpperCase();
        await ref.set({ code: value, createdAt: Date.now() }, { merge: true });
      }

      if (cancelled) return;
      setCode(value);
      const url = await QRCode.toDataURL(
        JSON.stringify({ type: 'qm-handover', taskId: task.id, code: value }),
        { width: 320, margin: 1, color: { dark: '#000000', light: '#FFFFFF' } }
      );
      if (!cancelled) setQrDataUrl(url);
    })().catch((err) => {
      console.error(err);
      if (!cancelled) setError('Could not create the hand-over code for this task.');
    });

    return () => {
      cancelled = true;
    };
  }, [isRequester, task.id, handoverRef]);

  // Clean up the camera when the modal closes.
  useEffect(() => stopCamera, [stopCamera]);

  const startScan = async () => {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setScanning(true);

      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play();

      const canvas = canvasRef.current;
      const context = canvas?.getContext('2d');

      const tick = () => {
        if (!streamRef.current || !video || !canvas || !context) return;
        if (video.readyState === video.HAVE_ENOUGH_DATA) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          const image = context.getImageData(0, 0, canvas.width, canvas.height);
          const result = jsQR(image.data, image.width, image.height);

          if (result?.data) {
            try {
              const parsed = JSON.parse(result.data);
              if (parsed.taskId === task.id && parsed.code) {
                stopCamera();
                setBusy(true);
                verifyCode(parsed.code)
                  .catch((err) => setError(err.message))
                  .finally(() => setBusy(false));
                return;
              }
              setError('That QR code belongs to a different task.');
            } catch {
              setError('That QR code is not a Queue Marshal hand-over code.');
            }
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    } catch (err: any) {
      stopCamera();
      setError(
        err?.name === 'NotAllowedError'
          ? 'Camera permission was denied. You can type the 6-character code instead.'
          : 'Could not open the camera. Type the 6-character code instead.'
      );
    }
  };

  const submitManual = async () => {
    if (!manualCode.trim()) {
      setError('Enter the 6-character code shown on the requester’s phone.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await verifyCode(manualCode);
    } catch (err: any) {
      setError(err.message || 'Could not verify that code.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-sm rounded-2xl bg-dark-800 border border-dark-600 p-5">
        <div className="flex items-start justify-between mb-4">
          <div>
            <h3 className="text-lg font-bold text-white">{isRequester ? 'Hand-over code' : 'Confirm hand-over'}</h3>
            <p className="text-xs text-dark-300 mt-1">
              {isRequester
                ? 'Show this to your marshal when you meet. They scan it to confirm the hand-over.'
                : 'Scan the requester’s QR code, or type their 6-character code.'}
            </p>
          </div>
          <button onClick={() => { stopCamera(); onClose(); }} className="text-dark-300 hover:text-white" aria-label="Close">
            ✕
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded-xl bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-red-300">{error}</div>
        )}

        {isRequester ? (
          <div className="text-center">
            {qrDataUrl ? (
              <img src={qrDataUrl} alt="Hand-over QR code" className="mx-auto rounded-xl bg-white p-2" width={260} height={260} />
            ) : (
              <div className="mx-auto h-[260px] w-[260px] rounded-xl bg-dark-700 animate-pulse" />
            )}
            <p className="mt-3 text-xs text-dark-300">Or give the code</p>
            <p className="text-2xl font-black tracking-[0.35em] text-primary">{code || '······'}</p>
            <p className="mt-2 text-[11px] text-dark-400">
              Task {task.id.slice(0, 6)} · {task.title}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl overflow-hidden bg-black aspect-square relative">
              <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
              <canvas ref={canvasRef} className="hidden" />
              {!scanning && (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-4">
                  <p className="text-sm text-dark-200 mb-3">Point the camera at the requester’s QR code</p>
                  <button onClick={startScan} className="px-4 py-2 rounded-lg bg-primary text-dark-900 font-semibold text-sm">
                    Start camera
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <label className="block text-xs text-dark-300">Or type the code</label>
              <div className="flex gap-2">
                <input
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value.toUpperCase())}
                  maxLength={6}
                  placeholder="A1B2C3"
                  className="flex-1 px-3 py-2.5 rounded-xl bg-dark-700 border border-dark-500 text-white text-center tracking-[0.3em] font-bold uppercase"
                />
                <button
                  onClick={submitManual}
                  disabled={busy}
                  className="px-4 py-2.5 rounded-xl bg-primary text-dark-900 font-semibold text-sm disabled:opacity-50"
                >
                  {busy ? 'Checking…' : 'Verify'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default HandoverModal;
