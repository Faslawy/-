import { Printer, X } from 'lucide-react';
import { buildPrintableCardPayload } from '../lib/faslawyRules';
import { BrandMark } from './BrandMark';

interface PrintableStudentCardProps {
  studentName: string;
  studentCode: string;
  teacherDisplayName: string;
  onClose: () => void;
}

/**
 * Strictly renders ONLY 3 fields on the printable card:
 * 1. Student Name
 * 2. Student Code
 * 3. Teacher Display Name (no center name, no photo, no QR, no job/role).
 */
export function PrintableStudentCard({
  studentName,
  studentCode,
  teacherDisplayName,
  onClose,
}: PrintableStudentCardProps) {
  const card = buildPrintableCardPayload({
    studentName,
    studentCode,
    teacherDisplayName,
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="card-modal-title"
    >
      <div className="glass-panel rounded-3xl max-w-md w-full p-6 space-y-5 bg-white">
        <div className="flex items-center justify-between border-b border-emerald-900/10 pb-3">
          <h2 id="card-modal-title" className="text-lg font-bold text-[#042922]">
            معاينة بطاقة الطالب للطباعة
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق المعاينة"
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-slate-600 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Printable ID card surface: STRICTLY 3 fields only */}
        <div
          id="printable-student-card"
          className="rounded-2xl p-6 text-white bg-gradient-to-br from-[#042922] via-[#064E3B] to-[#0252C7] shadow-xl border border-amber-400/30 space-y-5"
        >
          <div className="flex items-center justify-between">
            <BrandMark size="sm" showText={false} />
            <span className="text-xs font-bold tracking-wide text-amber-300">
              فصلاوي · بطاقة طالب
            </span>
          </div>

          <div className="space-y-3 pt-1">
            <div>
              <div className="text-[11px] text-emerald-100/80">اسم الطالب</div>
              <div className="text-lg font-extrabold text-white mt-0.5">{card.studentName}</div>
            </div>

            <div className="grid grid-cols-2 gap-4 pt-2 border-t border-white/15">
              <div>
                <div className="text-[11px] text-emerald-100/80">كود الطالب</div>
                <div className="text-sm font-bold font-mono-num text-amber-300 mt-0.5">
                  {card.studentCode}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-emerald-100/80">اسم المدرس</div>
                <div className="text-sm font-bold text-white mt-0.5">{card.teacherName}</div>
              </div>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">
          تلتزم البطاقة المطبوعة بعرض الحقول الثلاثة المعتمدة فقط (اسم الطالب، كود الطالب، واسم المدرس) دون صورة شخصية أو رمز QR.
        </p>

        <div className="flex items-center justify-end gap-3 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
          >
            إغلاق
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold inline-flex items-center gap-2 transition-colors"
          >
            <Printer className="w-4 h-4" />
            <span>طباعة البطاقة</span>
          </button>
        </div>
      </div>
    </div>
  );
}
