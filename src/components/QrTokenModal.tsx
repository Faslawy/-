import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { QrCode, RefreshCw, X } from 'lucide-react';

interface QrTokenModalProps {
  studentName: string;
  tokenValue: string | null;
  onRegenerate?: () => Promise<void>;
  onClose: () => void;
}

export function QrTokenModal({
  studentName,
  tokenValue,
  onRegenerate,
  onClose,
}: QrTokenModalProps) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    if (!tokenValue) {
      setDataUrl('');
      return;
    }
    QRCode.toDataURL(tokenValue, {
      width: 240,
      margin: 2,
      color: { dark: '#042922', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [tokenValue]);

  const handleGenerate = async () => {
    if (!onRegenerate) return;
    setBusy(true);
    try {
      await onRegenerate();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-title"
    >
      <div className="glass-panel rounded-3xl max-w-sm w-full p-6 space-y-4 bg-white">
        <div className="flex items-center justify-between border-b border-emerald-900/10 pb-3">
          <div className="flex items-center gap-2">
            <QrCode className="w-5 h-5 text-emerald-700" />
            <h2 id="qr-modal-title" className="text-base font-bold text-[#042922]">
              رمز الحضور الرقمي داخل التطبيق
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق رمز الحضور"
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-slate-600 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="text-sm text-slate-700">
          الطالب: <span className="font-bold text-[#042922]">{studentName}</span>
        </div>

        <div className="flex flex-col items-center justify-center p-5 rounded-2xl border border-emerald-900/15 bg-emerald-50/40 min-h-[240px]">
          {dataUrl ? (
            <img
              src={dataUrl}
              alt={`رمز حضور ${studentName}`}
              className="w-52 h-52 rounded-xl bg-white p-2 shadow-sm"
            />
          ) : (
            <p className="text-sm text-slate-600 text-center">
              لا يوجد رمز حضور نشط لهذا الطالب بعد.
            </p>
          )}
          {tokenValue && (
            <div className="mt-3 text-xs font-mono-num text-slate-700 break-all text-center">
              {tokenValue}
            </div>
          )}
        </div>

        <p className="text-xs text-slate-500 leading-relaxed">
          هذا الرمز مخصص لتسجيل الحضور داخل التطبيق فقط ومنفصل عن بطاقة الطالب المطبوعة.
        </p>

        <div className="flex items-center justify-end gap-2">
          {onRegenerate && (
            <button
              type="button"
              disabled={busy}
              onClick={handleGenerate}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-bold inline-flex items-center gap-2"
            >
              <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
              <span>{tokenValue ? 'تحديث الرمز' : 'إنشاء رمز حضور'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
}
